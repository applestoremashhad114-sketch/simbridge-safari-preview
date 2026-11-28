import { clearNode, h } from "../dom.mjs";
import { createEmblem, icon } from "../icons.mjs";

export function renderOnboarding(container, { state, tr, onChangeLanguage, onOpenScanner, onOpenAbout }) {
  clearNode(container);

  const brand = h("div", { class: "onboard-brand" },
    createEmblem(62),
    h("div", { class: "onboard-brand-text" },
      h("h1", null, tr("appName")),
      h("p", { class: "byline" }, tr("brandByline")),
    ),
    h("span", { class: "build-pill", dir: "ltr" }, state.buildId),
  );

  const langCard = h("section", { class: "mashhad-card" },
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
  );

  const readinessText = !state.supported
    ? tr(isSecureContext ? "unsupported" : "secureRequired")
    : state.linkState.phase === "connecting" || state.linkState.phase === "authenticating"
      ? tr(state.linkState.phase)
      : tr("readyWifiPair");

  const connectCard = h("section", { class: "mashhad-card highlighted" },
    h("h2", { class: "card-title" }, tr("connectPhoneTitle")),
    h("p", { class: "card-desc" }, tr("connectPhoneDesc")),
    h("div", { class: state.supported ? "status-inline ok" : "status-inline warn" },
      icon(state.supported ? "shield" : "warning", 16),
      h("span", null, readinessText),
    ),
    state.pairNotice ? h("div", { class: "inline-error-box" },
      icon("warning", 16),
      h("span", null, tr(state.pairNotice)),
    ) : null,
    h("button", {
      type: "button",
      class: "glass-btn primary full",
      disabled: !state.supported,
      onclick: onOpenScanner,
    }, icon("qr", 18), h("span", null, tr("scanAndroidQr"))),
  );

  const stepRow = (n, titleKey, detailKey) => h("div", { class: "setup-step" },
    h("span", { class: "step-num", dir: "ltr" }, String(n)),
    h("div", { class: "step-body" },
      h("strong", null, tr(titleKey)),
      h("p", null, tr(detailKey)),
    ),
  );

  const guideCard = h("section", { class: "mashhad-card" },
    h("div", { class: "card-kicker gold" }, tr("setUpHeader")),
    stepRow(1, "step1Title", "step1Detail"),
    stepRow(2, "step2Title", "step2Detail"),
    stepRow(3, "step3Title", "step3Detail"),
  );

  const aboutBtn = h("button", {
    type: "button",
    class: "glass-btn compact nav-row-btn",
    onclick: onOpenAbout,
  },
    h("span", null, tr("aboutAndLicenses")),
    icon(state.dir === "rtl" ? "chevronLeft" : "chevronRight", 16),
  );

  container.appendChild(h("div", { class: "onboard-wrap" },
    brand, langCard, connectCard, guideCard, aboutBtn,
  ));
}

export function renderPairingModal(container, {
  state,
  tr,
  previewEl,
  answerCanvas,
  onClose,
  onStartScan,
  onStopScan,
  onSubmitOffer,
  onCopyAnswer,
}) {
  clearNode(container);

  const header = h("div", { class: "sheet-header" },
    h("button", { type: "button", class: "text-btn", onclick: onClose }, tr("cancel")),
    h("h2", { class: "sheet-title" }, tr("pairTitle")),
    h("span", { class: "sheet-spacer" }),
  );

  const body = h("div", { class: "sheet-body pairing-body" },
    h("p", { class: "sheet-lead" }, tr("pairPrompt")),
  );

  if (state.pairNotice) {
    body.appendChild(h("div", { class: state.pairNotice === "copiedAnswer" ? "inline-ok-box" : "inline-error-box" },
      icon(state.pairNotice === "copiedAnswer" ? "check" : "warning", 16),
      h("span", null, tr(state.pairNotice)),
    ));
  }

  if (!state.answerCode) {
    const camWrap = h("div", { class: "qr-frame" });
    if (state.scanning) {
      previewEl.hidden = false;
      camWrap.appendChild(previewEl);
      body.appendChild(camWrap);
      body.appendChild(h("button", {
        type: "button",
        class: "glass-btn compact full",
        onclick: onStopScan,
      }, tr("cancel")));
    } else {
      body.appendChild(h("button", {
        type: "button",
        class: "glass-btn full",
        disabled: !state.supported || state.pairingBusy,
        onclick: onStartScan,
      }, icon("qr", 18), h("span", null, tr("scanAndroidQr"))));
    }

    const offerInput = h("textarea", {
      class: "code-area",
      dir: "ltr",
      rows: 3,
      maxLength: 91000,
      placeholder: tr("offerPlaceholder"),
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: false,
      value: state.manualOfferDraft ?? "",
      oninput: e => { state.manualOfferDraft = e.target.value; },
    });

    const manualForm = h("form", {
      class: "mashhad-card manual-pair-card",
      autocomplete: "off",
      onsubmit: ev => {
        ev.preventDefault();
        onSubmitOffer(offerInput.value);
      },
    },
      h("div", { class: "card-kicker" }, tr("enterManually")),
      h("label", { class: "field-label" }, tr("offerCodeLabel")),
      offerInput,
      h("button", {
        type: "submit",
        class: "glass-btn compact full",
        disabled: !state.supported || state.pairingBusy,
      }, state.pairingBusy ? tr(state.linkState.phase) : tr("createAnswer")),
    );
    body.appendChild(manualForm);
  } else {
    const answerBox = h("section", { class: "mashhad-card highlighted answer-card" },
      h("h3", null, tr("answerTitle")),
      h("p", null, tr("answerIntro")),
      state.answerTooLarge
        ? h("p", { class: "muted-note" }, tr("answerLarge"))
        : h("div", { class: "answer-qr-wrap" }, answerCanvas),
      h("label", { class: "field-label" }, tr("answerCodeLabel")),
      h("textarea", {
        id: "answer-code-view",
        class: "code-area",
        dir: "ltr",
        rows: 2,
        readOnly: true,
        value: state.answerCode,
      }),
      h("div", { class: "row-gap" },
        h("button", { type: "button", class: "glass-btn full", onclick: onCopyAnswer },
          icon("copy", 16), h("span", null, tr("copyAnswer"))),
      ),
      h("div", { class: "status-inline" },
        h("span", { class: "spinner" }),
        h("span", null, tr(state.linkState.phase)),
      ),
    );
    body.appendChild(answerBox);
  }

  container.appendChild(h("div", { class: "sheet-panel" }, header, body));
}
