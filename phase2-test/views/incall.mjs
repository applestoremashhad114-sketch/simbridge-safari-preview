import { avatarEl, clearNode, formatDuration, h, simPickerEl } from "../dom.mjs";
import { icon } from "../icons.mjs";
import { normalizeDigits, PhoneNumber } from "../store.mjs";

const DIAL_KEYS = [
  ["1", ""], ["2", "ABC"], ["3", "DEF"],
  ["4", "GHI"], ["5", "JKL"], ["6", "MNO"],
  ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"],
  ["*", ""], ["0", "+"], ["#", ""],
];

export function callStatusText(store, call, endingCid, tr) {
  if (!call) return "";
  if (endingCid === call.cid) return tr("ending");
  if (call.hold) return tr("onHold");
  switch (call.state) {
    case "ringing": return tr("incomingCall");
    case "dialing":
    case "connecting": return tr("calling");
    case "holding": return tr("onHold");
    case "active": {
      const start = store.callConnectedAt.get(call.cid);
      return start ? formatDuration((Date.now() - start) / 1000) : tr("calling");
    }
    default: return tr("callEnded");
  }
}

export function renderCallBanners(container, { store, state, tr, onReturnToCall, onMoveHere }) {
  clearNode(container);
  const allCalls = [...store.activeCalls.values()];
  const localCall = allCalls.find(c => !c.elsewhere);
  const remoteCalls = allCalls.filter(c => c.elsewhere);

  if (localCall && !state.inCallOpen) {
    const name = localCall.name || store.displayName(localCall.num, tr("unknown"));
    const status = callStatusText(store, localCall, state.endingCid, tr);
    container.appendChild(h("button", {
      type: "button",
      class: "call-banner active",
      onclick: onReturnToCall,
    },
      h("span", { class: "banner-lead" },
        icon("phoneFill", 15),
        h("span", { class: "banner-title" }, name),
      ),
      h("span", { class: "banner-meta" },
        h("span", { class: "banner-hint" }, tr("returnToCall")),
        h("span", { class: "banner-time", dir: "ltr", dataset: { callBannerTimer: localCall.cid } }, status),
      ),
    ));
  }

  for (const rc of remoteCalls) {
    const name = rc.name || store.displayName(rc.num, tr("unknown"));
    const where = rc.at || tr("anotherDevice");
    container.appendChild(h("div", { class: "call-banner remote" },
      h("div", { class: "banner-lead" },
        icon("phone", 15),
        h("div", { class: "banner-col" },
          h("strong", null, name),
          h("span", null, tr("onOtherDevice", where)),
        ),
      ),
      h("button", {
        type: "button",
        class: "glass-btn compact",
        disabled: !state.linkReady,
        onclick: () => onMoveHere(rc),
      }, tr("moveHere")),
    ));
  }
}

export function renderKeypad(container, {
  store,
  state,
  tr,
  onSetNumber,
  onCall,
  onSelectSim,
  onAddContact,
}) {
  clearNode(container);
  const raw = state.keypadNumber || "";
  const formatted = raw ? store.formatted(raw) : "";
  const matchedName = raw.length >= 3 ? store.nameFor(raw) : null;
  const digitsCount = PhoneNumber.digits(raw).replace(/\+/g, "").length;
  const canDial = state.linkReady && digitsCount >= 1 && !state.dialPending && store.activeCalls.size === 0;

  let bsTimer = null;
  let zeroTimer = null;
  let zeroLong = false;

  const display = h("div", { class: "keypad-display" },
    h("div", { class: "keypad-number-row" },
      h("input", {
        type: "tel",
        class: "keypad-input",
        dir: "ltr",
        value: formatted || raw,
        placeholder: tr("dialPrompt"),
        "aria-label": tr("dialPrompt"),
        autocomplete: "off",
        spellcheck: false,
        oninput: e => onSetNumber(normalizeDigits(e.target.value).replace(/[^0-9+*#]/g, "").slice(0, 32)),
      }),
      raw
        ? h("button", {
            type: "button",
            class: "icon-btn ghost",
            "aria-label": tr("delete"),
            onclick: () => onSetNumber(raw.slice(0, -1)),
            onpointerdown: () => { bsTimer = setTimeout(() => onSetNumber(""), 550); },
            onpointerup: () => clearTimeout(bsTimer),
            onpointercancel: () => clearTimeout(bsTimer),
          }, icon("backspace", 20))
        : h("button", {
            type: "button",
            class: "icon-btn ghost",
            "aria-label": tr("paste"),
            onclick: async () => {
              try {
                const clip = await navigator.clipboard.readText();
                const cleaned = normalizeDigits(clip).replace(/[^0-9+*#]/g, "").slice(0, 32);
                if (cleaned) onSetNumber(cleaned);
              } catch { /* clipboard permission denied */ }
            },
          }, icon("paste", 18)),
    ),
    matchedName
      ? h("div", { class: "keypad-match" }, matchedName)
      : (digitsCount >= 3
          ? h("button", {
              type: "button",
              class: "text-btn compact",
              onclick: () => onAddContact(raw),
            }, tr("newContact"))
          : h("div", { class: "keypad-match placeholder" }, "\u00A0")),
  );

  const simRow = simPickerEl(store, state.dialSimSub ?? store.status?.defaultSub ?? store.sims[0]?.sub, onSelectSim, tr);

  const grid = h("div", { class: "keypad-grid", dir: "ltr" },
    ...DIAL_KEYS.map(([digit, sub]) => h("button", {
      type: "button",
      class: "keypad-key",
      onpointerdown: () => {
        if (digit === "0") {
          zeroLong = false;
          zeroTimer = setTimeout(() => {
            zeroLong = true;
            onSetNumber((raw + "+").slice(0, 32));
          }, 480);
        }
      },
      onpointerup: () => clearTimeout(zeroTimer),
      onpointercancel: () => clearTimeout(zeroTimer),
      onclick: () => {
        if (digit === "0" && zeroLong) { zeroLong = false; return; }
        onSetNumber((raw + digit).slice(0, 32));
      },
    },
      h("span", { class: "key-digit" }, digit),
      sub ? h("span", { class: "key-sub" }, sub) : h("span", { class: "key-sub empty" }, "\u00A0"),
    )),
  );

  const callBtn = h("button", {
    type: "button",
    class: "call-circle-btn accept",
    "aria-label": tr("call"),
    disabled: !canDial,
    onclick: () => onCall(raw),
  }, icon("phoneFill", 26));

  container.appendChild(h("div", { class: "keypad-view" },
    display,
    state.callNotice ? h("div", { class: "inline-error-box compact" }, icon("warning", 15), h("span", null, tr(state.callNotice))) : null,
    simRow ? h("div", { class: "keypad-sim-row" }, simRow) : null,
    grid,
    h("div", { class: "keypad-call-row" }, callBtn),
  ));
}

export function renderInCall(container, {
  store,
  state,
  audio,
  tr,
  onHide,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleHold,
  onToggleKeypad,
  onOpenContacts,
  onDtmf,
  onEnableAudio,
  onSelectOutput,
}) {
  clearNode(container);
  const allCalls = [...store.activeCalls.values()];
  const call = allCalls.find(c => !c.elsewhere) ?? allCalls[0];
  if (!call) return;

  const ringing = call.state === "ringing";
  const finishing = state.endingCid === call.cid;
  const muted = Boolean(store.callMuted.get(call.cid));
  const contactName = call.name || store.nameFor(call.num);
  const title = contactName || store.displayName(call.num, tr("unknown"));
  const formatted = call.num ? store.formatted(call.num) : "";
  const simLabel = store.simName(call.sub, tr);
  const status = callStatusText(store, call, state.endingCid, tr);
  const photo = store.photoFor(call.num);

  const topBar = h("div", { class: "incall-topbar" },
    h("button", {
      type: "button",
      class: "text-btn incall-hide-btn",
      onclick: onHide,
    }, icon("chevronDown", 18), h("span", null, tr("hide"))),
    simLabel ? h("span", { class: "sim-chip" }, icon("simcard", 13), h("span", null, simLabel)) : h("span"),
  );

  const hero = h("div", { class: "incall-hero" },
    avatarEl(contactName, photo, 84),
    h("h2", { class: "incall-name" }, title),
    contactName && formatted ? h("p", { class: "incall-number", dir: "ltr" }, formatted) : null,
    h("p", { class: "incall-status", dir: call.state === "active" ? "ltr" : undefined, dataset: { incallTimer: call.cid } }, status),
  );

  const warnings = [];
  if (state.callNotice) {
    warnings.push(h("div", { class: "inline-error-box compact" }, icon("warning", 15), h("span", null, tr(state.callNotice))));
  }
  if (!ringing && !call.elsewhere && audio.status === "ready" && state.micSilentWarn) {
    warnings.push(h("div", { class: "inline-warn-box compact" }, icon("warning", 15), h("span", null, tr("micSilentWarn"))));
  }

  let centerEl = null;
  if (state.inCallKeypadOpen && !ringing) {
    centerEl = h("div", { class: "incall-dtmf-grid", dir: "ltr" },
      ...DIAL_KEYS.map(([d, sub]) => h("button", {
        type: "button",
        class: "keypad-key small",
        disabled: !state.linkReady || finishing,
        onclick: () => onDtmf(call.cid, d),
      }, h("span", { class: "key-digit" }, d), sub ? h("span", { class: "key-sub" }, sub) : null)),
    );
  } else if (!ringing) {
    const controls = [
      {
        ico: muted ? "micOff" : "mic",
        label: tr("mute"),
        active: muted,
        disabled: !state.linkReady || finishing,
        onclick: () => onToggleMute(call.cid, !muted),
      },
      {
        ico: "keypad",
        label: tr("keypad"),
        active: state.inCallKeypadOpen,
        disabled: !state.linkReady || finishing,
        onclick: onToggleKeypad,
      },
      {
        ico: "pause",
        label: tr("hold"),
        active: call.hold,
        disabled: !state.linkReady || finishing,
        onclick: () => onToggleHold(call.cid, !call.hold),
      },
      {
        ico: "contacts",
        label: tr("contacts"),
        active: false,
        disabled: false,
        onclick: onOpenContacts,
      },
    ];
    if (audio.canSelectOutput && audio.status === "ready" && !call.elsewhere) {
      controls.push({
        ico: "speaker",
        label: tr("speaker"),
        active: false,
        disabled: !state.linkReady || finishing,
        onclick: onSelectOutput,
      });
    }
    centerEl = h("div", { class: "incall-controls" },
      ...controls.map(c => h("button", {
        type: "button",
        class: c.active ? "incall-ctrl active" : "incall-ctrl",
        disabled: c.disabled,
        onclick: c.onclick,
      },
        h("span", { class: "incall-ctrl-circle" }, icon(c.ico, 22)),
        h("span", { class: "incall-ctrl-label" }, c.label),
      )),
    );
  }

  const fallbackAudioBtn = !ringing && !call.elsewhere && audio.status !== "ready"
    ? h("button", {
        type: "button",
        class: "glass-btn compact",
        disabled: !state.linkReady || finishing || state.mediaPending,
        onclick: onEnableAudio,
      }, icon("mic", 16), h("span", null, tr("enableCallAudio")))
    : null;

  const bottomActions = ringing
    ? h("div", { class: "incall-ring-actions" },
        h("button", {
          type: "button",
          class: "incall-action-wrap",
          disabled: !state.linkReady || finishing,
          onclick: () => onDecline(call.cid),
        },
          h("span", { class: "call-circle-btn decline" }, icon("phoneDown", 26)),
          h("span", null, tr("decline")),
        ),
        h("button", {
          type: "button",
          class: "incall-action-wrap",
          disabled: !state.linkReady || finishing || state.mediaPending,
          onclick: () => onAccept(call.cid),
        },
          h("span", { class: "call-circle-btn accept" }, icon("phoneFill", 26)),
          h("span", null, tr("accept")),
        ),
      )
    : h("div", { class: "incall-end-row" },
        h("button", {
          type: "button",
          class: "call-circle-btn decline",
          "aria-label": tr("callEnded"),
          disabled: !state.linkReady || finishing,
          onclick: () => onEnd(call.cid),
        }, icon("phoneDown", 26)),
      );

  container.appendChild(h("div", { class: "incall-sheet" },
    topBar,
    hero,
    ...warnings,
    fallbackAudioBtn,
    centerEl,
    bottomActions,
  ));
}
