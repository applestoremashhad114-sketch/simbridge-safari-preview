import { PLAYBACK_ROUTES } from "../audio.mjs";
import { clearNode, h, shortTime } from "../dom.mjs";
import { createEmblem, icon, signalBars } from "../icons.mjs";
import { UssdCode } from "../store.mjs";

function kvRow(label, value, dirValue = null, diagKey = null) {
  return h("div", { class: "kv-row" },
    h("span", { class: "kv-label" }, label),
    h("span", { class: "kv-val", dir: dirValue ?? undefined, dataset: diagKey ? { diag: diagKey } : undefined }, value),
  );
}

export function diagValues(state, audio, tr) {
  const diag = audio.diagnostics;
  const f = state.frames;
  const micBase = tr(diag.status === "idle" ? "notStarted" : diag.status === "ready" ? "micReady" : diag.status);
  const micText = diag.sampleRate > 0
    ? `${micBase} · ${diag.sampleRate}Hz · ${diag.contextState} · ${diag.trackState}${diag.trackMuted ? " (muted)" : ""}`
    : micBase;
  const routeText = state.hostHelperRoute
    ? `${tr(state.hostRoute)} · ${state.hostHelperRoute}`
    : tr(state.hostRoute);
  return {
    ice: state.linkState.ice || "—",
    control: tr(state.linkState.verified && state.linkState.control ? "verified" : state.linkState.control ? "open" : "closed"),
    channel: tr(state.linkState.audio ? "open" : "closed"),
    session: `${diag.audioSessionType} / ${diag.playbackSink}`,
    mic: micText,
    route: routeText,
    worklet: `${diag.generatedFrames} / ${diag.nonZeroFrames}`,
    up: `${f.up} / ${f.upDrops}`,
    pwa: f.pwaRx === null ? "—" : `${f.pwaRx} / ${f.pwaDrops ?? 0}`,
    hub: f.hubRx === null ? "—" : `${f.hubRx} / ${f.hubEarly ?? 0} / ${f.hubSent ?? 0}`,
    helper: String(f.helper ?? "—"),
    inject: String(f.inject ?? "—"),
    down: String(f.down),
    play: String(f.play),
  };
}

function toggleRow({ label, checked, disabled, busy, onToggle }) {
  return h("div", { class: "kv-row" },
    h("span", { class: "kv-label" }, label),
    h("button", {
      type: "button",
      role: "switch",
      "aria-checked": String(Boolean(checked)),
      class: checked ? "toggle on" : "toggle",
      disabled: Boolean(disabled || busy),
      onclick: () => onToggle(!checked),
    },
      h("span", { class: "toggle-thumb" }),
    ),
  );
}

function navRow(label, detail, trDir, onclick) {
  return h("button", { type: "button", class: "nav-row", onclick },
    h("span", { class: "nav-row-label" }, label),
    h("span", { class: "nav-row-right" },
      detail ? h("span", { class: "nav-row-detail" }, detail) : null,
      icon(trDir === "rtl" ? "chevronLeft" : "chevronRight", 16, "chevron-muted"),
    ),
  );
}

export function renderSettings(container, {
  store,
  state,
  audio,
  tr,
  onNavigate,
  onChangeLanguage,
  onOpenScanner,
  onConfirmUnpair,
  onRefreshNet,
  onNetSet,
  onConfirmRadioNetSet,
  onSendUssd,
  onToggleFindPhone,
  onSetRinger,
  onSetMicMode,
  onSetPlaybackRoute,
  onRunSelftest,
  onResyncAll,
  onUnblock,
  onCopy,
  onCheckUpdate,
  onApplyUpdate,
}) {
  clearNode(container);

  if (state.settingsSubpage === "blocked") {
    renderBlockedSubpage(container, { store, state, tr, onBack: () => onNavigate(null), onUnblock });
    return;
  }
  if (state.settingsSubpage === "support") {
    renderSupportSubpage(container, {
      store, state, audio, tr,
      onBack: () => onNavigate(null),
      onRunSelftest,
      onResyncAll,
      onOpenLinkLog: () => onNavigate("linkLog"),
      onCheckUpdate,
      onApplyUpdate,
    });
    return;
  }
  if (state.settingsSubpage === "linkLog") {
    renderLinkLogSubpage(container, { store, state, tr, onBack: () => onNavigate("support"), onCopy });
    return;
  }
  if (state.settingsSubpage === "about") {
    renderAboutSubpage(container, { state, tr, onBack: () => onNavigate(null) });
    return;
  }

  const header = h("div", { class: "page-header" },
    h("div", { class: "page-header-row" },
      h("h2", { class: "page-title" }, tr("settings")),
      h("span", { class: "build-pill", dir: "ltr" }, state.buildId),
    ),
  );

  const body = h("div", { class: "page-scroll padded" });

  // 1. Peer / Brand card
  const peerName = store.status?.device || tr("webrtcWifi");
  const statusTone = state.linkReady ? "ok" : (state.linkState.phase === "connecting" || state.linkState.phase === "authenticating" ? "busy" : "idle");
  const statusLabel = state.linkReady
    ? tr("connectedOver", tr("webrtcWifi"))
    : tr(state.linkState.reason || state.linkState.phase || "disconnected");

  const peerCard = h("section", { class: "mashhad-card highlighted peer-card" },
    h("div", { class: "peer-row" },
      createEmblem(46),
      h("div", { class: "peer-info" },
        h("strong", null, peerName),
        h("div", { class: `peer-status ${statusTone}` },
          h("span", { class: "status-dot" }),
          h("span", null, statusLabel),
        ),
      ),
    ),
    !state.linkReady
      ? h("button", {
          type: "button",
          class: "glass-btn primary full",
          disabled: !state.supported,
          onclick: onOpenScanner,
        }, icon("qr", 17), h("span", null, tr("reconnectAction")))
      : null,
  );
  body.appendChild(peerCard);

  // 2. Language
  body.appendChild(h("section", { class: "mashhad-card" },
    h("div", { class: "card-kicker" }, tr("languageTitle")),
    h("div", { class: "segmented" },
      ...[["system", "langSystem"], ["en", "langEn"], ["fa", "langFa"]].map(([val, key]) =>
        h("button", {
          type: "button",
          class: state.langChoice === val ? "seg-btn active" : "seg-btn",
          onclick: () => onChangeLanguage(val),
        }, tr(key)),
      ),
    ),
    h("p", { class: "section-footer tight" }, tr("langHint")),
  ));

  // 3. Phone (battery, SIMs, dialer, wireless debugging)
  const st = store.status;
  if (st) {
    const phoneCard = h("section", { class: "mashhad-card grouped" },
      h("div", { class: "card-kicker" }, tr("phoneSection")),
      kvRow(tr("battery"), `${st.battery ?? 0}%${st.charging ? " ⚡" : ""}`, "ltr"),
      ...store.sims.map(sim => {
        const title = sim.name?.trim() || tr("simN", (sim.slot ?? 0) + 1);
        const carrier = sim.carrier?.trim() || tr("noService");
        const netTag = sim.net ? ` · ${sim.net}` : "";
        return h("div", { class: "kv-row" },
          h("div", { class: "sim-row-left" },
            h("span", { class: "kv-label" }, title),
            h("span", { class: "sim-sub-line" }, `${carrier}${netTag}`),
          ),
          h("div", { class: "sim-row-right" },
            sim.number ? h("span", { class: "sim-num", dir: "ltr" }, store.formatted(sim.number)) : null,
            signalBars(sim.signal ?? 0, tr("signalOf4", sim.signal ?? 0)),
          ),
        );
      }),
      kvRow(tr("defaultPhoneApp"), st.dialer ? tr("appName") : tr("notSet")),
      kvRow(tr("wirelessDebugging"), st.adbWifi ? tr("on") : tr("off")),
    );
    body.appendChild(phoneCard);
  }

  // 4. Internet
  const net = store.net;
  const helperRunning = st?.helper?.state === "running" || Boolean(st?.helper?.running);
  if (net || helperRunning) {
    const netSection = h("section", { class: "mashhad-card grouped" },
      h("div", { class: "section-row-head" },
        h("span", { class: "card-kicker" }, tr("internetSection")),
        h("button", {
          type: "button",
          class: "text-btn compact",
          disabled: !state.linkReady || state.netRefreshing,
          onclick: onRefreshNet,
        }, tr("refresh")),
      ),
    );
    if (net?.err) {
      netSection.appendChild(h("div", { class: "inline-error-box compact" }, icon("warning", 15), h("span", null, net.err)));
    }
    if (net && net.data != null) {
      netSection.appendChild(toggleRow({
        label: tr("mobileData"),
        checked: Boolean(net.data),
        disabled: !state.linkReady,
        busy: store.netPending === "data",
        onToggle: on => onNetSet("data", { on }),
      }));
      if (store.sims.length > 1) {
        const activeSub = net.dataSub ?? store.sims[0]?.sub;
        netSection.appendChild(h("div", { class: "kv-row" },
          h("span", { class: "kv-label" }, tr("dataSim")),
          h("select", {
            disabled: !state.linkReady || store.netPending === "dataSub",
            onchange: e => onNetSet("dataSub", { sub: Number(e.target.value) }),
          }, ...store.sims.map(s => h("option", { value: String(s.sub), selected: s.sub === activeSub }, s.name || tr("simN", s.slot + 1)))),
        ));
      }
      netSection.appendChild(toggleRow({
        label: tr("wifiHotspot"),
        checked: Boolean(net.hotspot),
        disabled: !state.linkReady,
        busy: store.netPending === "hotspot",
        onToggle: on => onConfirmRadioNetSet("hotspot", { on }, "radioWarningHotspot"),
      }));
      netSection.appendChild(toggleRow({
        label: tr("btTethering"),
        checked: Boolean(net.bt),
        disabled: !state.linkReady,
        busy: store.netPending === "bt",
        onToggle: on => onConfirmRadioNetSet("bt", { on }, "radioWarningAirplane"),
      }));
      netSection.appendChild(toggleRow({
        label: tr("airplaneMode"),
        checked: Boolean(net.airplane),
        disabled: !state.linkReady,
        busy: store.netPending === "airplane",
        onToggle: on => onConfirmRadioNetSet("airplane", { on }, "radioWarningAirplane"),
      }));

      if (Array.isArray(net.rat)) {
        for (const r of net.rat) {
          const slotSim = store.sims.find(s => s.slot === r.slot);
          const slotLabel = slotSim?.name || tr("simN", (r.slot ?? 0) + 1);
          const choices = Array.isArray(r.choices) && r.choices.length ? r.choices : ["5G", "4G", "3G", "2G"];
          netSection.appendChild(h("div", { class: "kv-row" },
            h("span", { class: "kv-label" }, tr("networkSlot", slotLabel)),
            h("select", {
              dir: "ltr",
              disabled: !state.linkReady || store.netPending === `rat:${r.slot}`,
              onchange: e => onConfirmRadioNetSet("rat", { slot: r.slot, mode: e.target.value }, "radioWarningAirplane"),
            }, ...choices.map(m => h("option", { value: m, selected: r.mode === m }, m))),
          ));
        }
      }
    }
    body.appendChild(netSection);
    body.appendChild(h("p", { class: "section-footer" }, tr("internetFooter")));
  }

  // 5. VPN
  if (net && (net.vpn || net.share || net.proxy?.port)) {
    const hotspotAddr = (net.proxy?.addrs ?? []).find(a => a.kind === "hotspot") ?? net.proxy?.addrs?.[0];
    const btAddr = (net.proxy?.addrs ?? []).find(a => a.kind === "bt");
    const pacUrl = hotspotAddr?.pac || (hotspotAddr ? `http://${hotspotAddr.ip}:${net.proxy.port}/proxy.pac` : "");

    const vpnSection = h("section", { class: "mashhad-card grouped" },
      h("div", { class: "card-kicker" }, tr("vpnSection")),
      kvRow(tr("vpnOnAndroid"), net.vpn ? tr("on") : tr("off")),
      toggleRow({
        label: tr("shareVpn"),
        checked: Boolean(net.share),
        disabled: !state.linkReady,
        busy: store.netPending === "share",
        onToggle: on => onNetSet("share", { on }),
      }),
    );
    if (net.share) {
      vpnSection.appendChild(h("div", { class: "vpn-guide" },
        h("strong", null, tr("useOnIphone")),
        pacUrl
          ? [
              h("p", null, tr("vpnStep1")),
              h("p", null, tr("vpnStep2")),
              h("p", null, tr("vpnStep3")),
              h("div", { class: "copy-pill-row" },
                h("code", { dir: "ltr" }, pacUrl),
                h("button", { type: "button", class: "glass-btn compact", onclick: () => onCopy(pacUrl) }, icon("copy", 14), h("span", null, tr("copy"))),
              ),
              h("p", { class: "muted-note" }, tr("vpnPacNote")),
            ]
          : h("p", { class: "muted-note" }, tr("vpnTurnOnHotspot")),
        btAddr
          ? h("div", { class: "muted-note" },
              h("p", null, tr("vpnBtNoteTitle")),
              h("p", null, tr("vpnBtNoteBody", btAddr.ip, net.proxy?.port ?? 8118)),
            )
          : null,
      ));
    }
    body.appendChild(vpnSection);
    body.appendChild(h("p", { class: "section-footer" }, tr("vpnFooter")));
  }

  // 6. Phone tools (USSD, Find phone, Ringer)
  if (st?.tools) {
    const toolsCard = h("section", { class: "mashhad-card grouped" },
      h("div", { class: "card-kicker" }, tr("phoneTools")),
    );
    if (st.tools.ussd) {
      const codeInput = h("input", {
        type: "text",
        dir: "ltr",
        value: state.ussdDraft,
        placeholder: tr("carrierCodePlaceholder"),
        oninput: e => { state.ussdDraft = e.target.value; },
      });
      toolsCard.appendChild(h("form", {
        class: "ussd-form",
        onsubmit: e => {
          e.preventDefault();
          if (!UssdCode.isValid(codeInput.value)) {
            store.ussdResult = { ok: false, err: tr("badUssd") };
            onNavigate(state.settingsSubpage);
            return;
          }
          onSendUssd(codeInput.value.trim(), state.dialSimSub ?? st.defaultSub ?? store.sims[0]?.sub);
        },
      },
        codeInput,
        h("button", {
          type: "submit",
          class: "glass-btn compact",
          disabled: !state.linkReady || store.ussdPending,
        }, store.ussdPending ? tr("waitingCarrier") : tr("send")),
      ));
      if (store.ussdResult) {
        toolsCard.appendChild(h("div", {
          class: store.ussdResult.ok ? "inline-ok-box compact" : "inline-error-box compact",
        }, h("span", null, store.ussdResult.reply || store.ussdResult.err || tr("noAnswer"))));
      }
    }
    if (st.tools.find) {
      toolsCard.appendChild(toggleRow({
        label: tr("findPhone"),
        checked: store.finding,
        disabled: !state.linkReady,
        busy: false,
        onToggle: on => onToggleFindPhone(on),
      }));
    }
    if (st.tools.ringer) {
      const mode = st.ringer || "normal";
      toolsCard.appendChild(h("div", { class: "ringer-block" },
        h("span", { class: "kv-label" }, tr("ringer")),
        h("div", { class: "segmented compact" },
          ...[["normal", "ringModeNormal"], ["vibrate", "ringModeVibrate"], ["silent", "ringModeSilent"]].map(([m, key]) =>
            h("button", {
              type: "button",
              class: mode === m ? "seg-btn active" : "seg-btn",
              disabled: !state.linkReady,
              onclick: () => onSetRinger(m),
            }, tr(key)),
          ),
        ),
        !st.dnd ? h("p", { class: "muted-note" }, tr("silentDndNote")) : null,
      ));
    }
    if (store.phoneToolError) {
      toolsCard.appendChild(h("div", { class: "inline-error-box compact" }, icon("warning", 15), h("span", null, store.phoneToolError)));
    }
    body.appendChild(toolsCard);
    body.appendChild(h("p", { class: "section-footer" }, tr("phoneToolsFooter")));
  }

  // 7. Audio & voice routing
  const helper = st?.helper ?? {};
  const hostMic = helper.mic === "open" ? "open" : "mute";
  const micPathText = helper.micPath === "off"
    ? tr("micPathOff")
    : helper.micPath === "muted"
      ? tr("micPathMuted")
      : helper.micPath === "open"
        ? tr("micPathOpen")
        : null;
  const uplinkMap = {
    ok: "uplinkOk",
    checking: "uplinkChecking",
    fixed: "uplinkFixed",
    "muted-locally-fixed": "uplinkFixed",
    off: "uplinkOff",
    unverified: "uplinkUnverified",
  };

  const audioCard = h("section", { class: "mashhad-card grouped" },
    h("div", { class: "card-kicker" }, tr("audioSection")),
    (helper.audio === false || helper.audio === "unavailable") ? h("div", { class: "inline-warn-box compact" }, icon("warning", 15), h("span", null, tr("audioUnavailableHost"))) : null,
    (helper.blocked || helper.audio === "blocked") ? h("div", { class: "inline-warn-box compact" }, icon("warning", 15), h("span", null, tr("audioBlockedHost"))) : null,
    h("div", { class: "ringer-block" },
      h("span", { class: "kv-label" }, tr("androidMicLabel")),
      h("div", { class: "segmented compact" },
        ...[["mute", "micMute"], ["open", "micOpen"]].map(([val, key]) =>
          h("button", {
            type: "button",
            class: hostMic === val ? "seg-btn active" : "seg-btn",
            disabled: !state.linkReady,
            onclick: () => onSetMicMode(val),
          }, tr(key)),
        ),
      ),
    ),
    micPathText ? kvRow(tr("androidMicStatusLabel"), micPathText) : null,
    helper.uplink && uplinkMap[helper.uplink] ? kvRow(tr("voiceRoutingLabel"), tr(uplinkMap[helper.uplink])) : null,
    h("div", { class: "ringer-block" },
      h("span", { class: "kv-label" }, tr("safariOutputLabel")),
      h("select", {
        onchange: e => onSetPlaybackRoute(e.target.value),
      }, ...PLAYBACK_ROUTES.map(route => {
        const key = route === "play-and-record-el"
          ? "safariRoutePlayRecordEl"
          : route === "play-and-record-web"
            ? "safariRoutePlayRecordWeb"
            : "safariRouteDefault";
        return h("option", { value: route, selected: audio.playbackRoute === route }, tr(key));
      })),
    ),
  );
  body.appendChild(audioCard);
  body.appendChild(h("p", { class: "section-footer" }, tr(hostMic === "open" ? "audioMicFooterOpen" : "audioMicFooterMute")));
  body.appendChild(h("p", { class: "section-footer tight" }, tr("safariAudioNote")));

  // 8. Navigation rows (Blocked, Support & Diagnostics, About)
  const blockedCount = store.lists.blocked?.length ?? 0;
  body.appendChild(h("section", { class: "mashhad-card grouped" },
    navRow(tr("blockedContacts"), blockedCount ? String(blockedCount) : "", state.dir, () => onNavigate("blocked")),
    navRow(tr("supportAndDiag"), state.swUpdateWaiting ? "●" : "", state.dir, () => onNavigate("support")),
    navRow(tr("aboutAndLicenses"), state.buildId, state.dir, () => onNavigate("about")),
  ));

  // 9. Pairing & Unpair
  body.appendChild(h("section", { class: "mashhad-card grouped" },
    h("button", {
      type: "button",
      class: "list-action-row accent",
      disabled: !state.supported,
      onclick: onOpenScanner,
    }, icon("qr", 17), h("span", null, tr("pairAgain"))),
    h("button", {
      type: "button",
      class: "list-action-row danger",
      onclick: onConfirmUnpair,
    }, icon("xmark", 17), h("span", null, tr("unpair"))),
  ));

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

function renderBlockedSubpage(container, { store, state, tr, onBack, onUnblock }) {
  const header = h("div", { class: "subview-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("settings")),
    ),
    h("h2", { class: "sheet-title" }, tr("blockedContacts")),
    h("span", { class: "sheet-spacer" }),
  );

  const body = h("div", { class: "page-scroll padded" });
  const list = store.lists.blocked ?? [];
  if (!list.length) {
    body.appendChild(h("div", { class: "mashhad-card" }, h("p", null, tr("noBlockedContacts"))));
  } else {
    body.appendChild(h("section", { class: "mashhad-card grouped" },
      ...list.map(num => {
        const name = store.nameFor(num);
        return h("div", { class: "kv-row" },
          h("div", { class: "sim-row-left" },
            h("span", { class: "kv-label" }, name || store.formatted(num)),
            name ? h("span", { class: "sim-sub-line", dir: "ltr" }, store.formatted(num)) : null,
          ),
          h("button", {
            type: "button",
            class: "text-btn compact",
            disabled: !state.linkReady,
            onclick: () => onUnblock(num),
          }, tr("unblock")),
        );
      }),
    ));
  }
  body.appendChild(h("p", { class: "section-footer" },
    `${tr("blockedFooter")} ${tr(store.lists.system ? "blockedSystemNote" : "blockedAppNote")}`,
  ));
  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

function renderSupportSubpage(container, {
  store,
  state,
  audio,
  tr,
  onBack,
  onRunSelftest,
  onResyncAll,
  onOpenLinkLog,
  onCheckUpdate,
  onApplyUpdate,
}) {
  const header = h("div", { class: "subview-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("settings")),
    ),
    h("h2", { class: "sheet-title" }, tr("supportAndDiag")),
    h("span", { class: "sheet-spacer" }),
  );

  const helper = store.status?.helper ?? {};
  const isHelperRunning = helper.state === "running" || Boolean(helper.running);
  const injectMethod = helper.method || helper.inject;
  const dv = diagValues(state, audio, tr);

  const body = h("div", { class: "page-scroll padded" },
    // Helper & Self-test
    h("section", { class: "mashhad-card grouped" },
      h("div", { class: "card-kicker" }, tr("callAudioDiagnostics")),
      kvRow(tr("audioHelper"), tr(isHelperRunning ? "running" : "stopped")),
      injectMethod ? kvRow(tr("injectMethod"), injectMethod, "ltr") : null,
      helper.capture ? kvRow(tr("captureMethod"), helper.capture, "ltr") : null,
      h("button", {
        type: "button",
        class: "list-action-row accent",
        disabled: !state.linkReady || store.selftestPending,
        onclick: onRunSelftest,
      }, icon("stethoscope", 17), h("span", null, tr(store.selftestPending ? "runningSelftest" : "runSelftest"))),
      ...(store.selftest?.methods ?? []).map(m => h("div", { class: "selftest-row" },
        h("div", { class: "selftest-head" },
          icon(m.ok ? "check" : "warning", 15, m.ok ? "ok" : "bad"),
          h("strong", { dir: "ltr" }, m.name),
        ),
        m.note ? h("p", { class: "muted-note", dir: "ltr" }, m.note) : null,
      )),
    ),

    // Live audio counters (Phase 1 parity)
    h("section", { class: "mashhad-card grouped", id: "diag-card" },
      h("div", { class: "card-kicker" }, tr("diagnosticsLogs")),
      kvRow(tr("diagWebrtc"), dv.ice, "ltr", "ice"),
      kvRow(tr("diagControlChannel"), dv.control, null, "control"),
      kvRow(tr("diagAudioChannel"), dv.channel, null, "channel"),
      kvRow(tr("diagAudioSession"), dv.session, "ltr", "session"),
      kvRow(tr("diagMicrophone"), dv.mic, "ltr", "mic"),
      kvRow(tr("diagPhoneAudio"), dv.route, "ltr", "route"),
      kvRow(tr("diagWorkletFrames"), dv.worklet, "ltr", "worklet"),
      kvRow(tr("diagUplink"), dv.up, "ltr", "up"),
      kvRow(tr("diagAndroidRx"), dv.pwa, "ltr", "pwa"),
      kvRow(tr("diagHubFrames"), dv.hub, "ltr", "hub"),
      kvRow(tr("diagHelperFrames"), dv.helper, "ltr", "helper"),
      kvRow(tr("diagInjectedSpeech"), dv.inject, "ltr", "inject"),
      kvRow(tr("diagDownlink"), dv.down, "ltr", "down"),
      kvRow(tr("diagPlayback"), dv.play, "ltr", "play"),
    ),

    // Sync, Link log & Updates
    h("section", { class: "mashhad-card grouped" },
      store.lastSync ? kvRow(tr("lastSync"), shortTime(store.lastSync.getTime(), state.lang, tr)) : null,
      h("button", {
        type: "button",
        class: "list-action-row accent",
        disabled: !state.linkReady || store.syncing,
        onclick: onResyncAll,
      }, icon("refresh", 17), h("span", null, tr(store.syncing ? "syncing" : "syncEverythingAgain"))),
      navRow(tr("linkLog"), String(store.linkLog.length), state.dir, onOpenLinkLog),
      state.swUpdateWaiting
        ? h("button", {
            type: "button",
            class: "list-action-row accent",
            disabled: store.activeCalls.size > 0,
            onclick: onApplyUpdate,
          }, icon("refresh", 17), h("span", null, tr("updateAvailable")))
        : h("button", {
            type: "button",
            class: "list-action-row",
            onclick: onCheckUpdate,
          }, icon("refresh", 17), h("span", null, tr("checkForUpdates"))),
    ),
  );

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

function renderLinkLogSubpage(container, { store, state, tr, onBack, onCopy }) {
  const header = h("div", { class: "subview-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("support")),
    ),
    h("h2", { class: "sheet-title" }, tr("linkLog")),
    store.linkLog.length
      ? h("button", { type: "button", class: "text-btn", onclick: () => onCopy(store.linkLog.join("\n")) }, tr("copy"))
      : h("span", { class: "sheet-spacer" }),
  );

  const body = h("div", { class: "page-scroll padded" });
  if (!store.linkLog.length) {
    body.appendChild(h("div", { class: "mashhad-card" }, h("p", null, tr("noEventsYet"))));
  } else {
    body.appendChild(h("section", { class: "mashhad-card log-list", dir: "ltr" },
      ...store.linkLog.map(line => h("div", { class: "log-line" }, line)),
    ));
  }
  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

export function renderAboutSubpage(container, { state, tr, onBack }) {
  const header = h("div", { class: "subview-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("back")),
    ),
    h("h2", { class: "sheet-title" }, tr("about")),
    h("span", { class: "sheet-spacer" }),
  );

  const oflBox = h("pre", { class: "license-pre", dir: "ltr" }, "Loading OFL-1.1…");
  fetch("./fonts/Vazirmatn-OFL.txt")
    .then(r => r.ok ? r.text() : "")
    .then(txt => { if (txt) oflBox.textContent = txt; })
    .catch(() => { oflBox.textContent = "SIL Open Font License 1.1 (Vazirmatn)"; });

  const body = h("div", { class: "page-scroll padded" },
    h("section", { class: "mashhad-card highlighted about-hero" },
      createEmblem(58),
      h("h3", null, tr("appName")),
      h("p", { class: "byline" }, tr("brandByline")),
      h("span", { class: "build-pill", dir: "ltr" }, tr("version", state.buildId)),
      h("p", { class: "card-desc" }, tr("aboutDescription")),
    ),
    h("section", { class: "mashhad-card grouped" },
      h("div", { class: "card-kicker" }, tr("openSourceLicenses")),
      h("div", { class: "license-item" },
        h("strong", null, tr("mitTitle")),
        h("p", { class: "muted-note", dir: "ltr" }, "Copyright © SimBridge / Tether contributors — MIT License"),
      ),
      h("div", { class: "license-item" },
        h("strong", null, tr("webDepsTitle")),
        h("p", { class: "muted-note", dir: "ltr" }, "jsQR (Apache-2.0) · qrcode-generator (MIT)"),
      ),
      h("details", { class: "license-details" },
        h("summary", null, tr("oflTitle")),
        oflBox,
      ),
    ),
  );

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}
