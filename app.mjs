import { CallAudio, decodeAudio } from "./audio.mjs";
import { clearNode, h } from "./dom.mjs";
import { icon } from "./icons.mjs";
import { WebLink } from "./link.mjs";
import { drawAnswer, OfferCamera } from "./qr.mjs";
import { PhoneNumber, SimBridgeStore } from "./store.mjs";
import { BUILD_ID, fmt, strings } from "./strings.mjs";
import { renderContactEditor, renderContacts } from "./views/contacts.mjs";
import { callStatusText, renderCallBanners, renderInCall, renderKeypad } from "./views/incall.mjs";
import { renderComposeModal, renderMessages } from "./views/messages.mjs";
import { renderOnboarding, renderPairingModal } from "./views/pairing.mjs";
import { renderRecents } from "./views/recents.mjs";
import { diagValues, renderAboutSubpage, renderSettings } from "./views/settings.mjs";

const el = id => document.getElementById(id);
const previewEl = el("qr-preview");
const answerCanvas = el("answer-qr");
const qrScratch = el("qr-scratch");
const camera = new OfferCamera(previewEl);
const audio = new CallAudio();
const store = new SimBridgeStore();

const supported = isSecureContext && Boolean(
  window.RTCPeerConnection && window.AudioContext && window.AudioWorkletNode &&
  window.CompressionStream && window.DecompressionStream && window.crypto?.subtle &&
  navigator.mediaDevices?.getUserMedia,
);

const idleLink = { phase: "idle", ice: "", control: false, audio: false, verified: false, reason: "" };
const pairErrors = new Set(["badCode", "expired", "noCandidates"]);

function newFrameCounters() {
  return {
    up: 0,
    upDrops: 0,
    pwaRx: null,
    pwaDrops: null,
    hubRx: null,
    hubEarly: null,
    hubSent: null,
    helper: null,
    inject: null,
    down: 0,
    play: 0,
  };
}

const state = {
  buildId: BUILD_ID,
  supported,
  langChoice: "system",
  lang: "en",
  dir: "ltr",
  hasPairedSession: false,
  activeTab: "recents",

  // Pairing & link
  pairingOpen: false,
  aboutModalOpen: false,
  scanning: false,
  pairingBusy: false,
  manualOfferDraft: "",
  answerCode: "",
  answerTooLarge: false,
  pairNotice: "",
  linkState: { ...idleLink },
  get linkReady() {
    return link?.ready === true;
  },

  // Tabs & navigation
  recentsFilter: "all",
  recentsQuery: "",
  contactsQuery: "",
  selectedContactId: null,
  messagesQuery: "",
  selectedThread: null,
  selectedThreadAddress: "",
  settingsSubpage: null, // null | "blocked" | "support" | "linkLog" | "about"
  ussdDraft: "",
  netRefreshing: false,

  // Keypad & calls
  keypadNumber: "",
  dialSimSub: null,
  dialPending: false,
  mediaPending: false,
  inCallOpen: false,
  inCallKeypadOpen: false,
  endingCid: null,
  callNotice: "",
  micSilentWarn: false,

  // Modals & sheets
  contactDraft: null,
  contactEditMode: false,
  composeDraft: null,
  actionMenu: null,
  confirmDialog: null,
  toast: null,

  // Diagnostics & SW
  hostRoute: "notStarted",
  hostHelperRoute: "",
  frames: newFrameCounters(),
  swReg: null,
  swUpdateWaiting: null,
};

let link = null;
let requestId = 0;
let mediaAttempt = null;
let dialRequest = null;
let endingTimer = null;
let toastTimer = null;
let lastDiagUpdate = 0;
const hiddenCallCids = new Set();

function resolveLang(choice) {
  if (choice === "en" || choice === "fa") return choice;
  return navigator.language?.toLowerCase().startsWith("fa") ? "fa" : "en";
}

function tr(key, ...args) {
  const dict = strings[state.lang] ?? strings.en;
  const val = dict[key] ?? strings.en[key] ?? key;
  return args.length ? fmt(val, ...args) : val;
}

function applyLanguage() {
  state.lang = resolveLang(state.langChoice);
  state.dir = state.lang === "fa" ? "rtl" : "ltr";
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.dir;
}

function showToast(text, tone = "neutral") {
  clearTimeout(toastTimer);
  state.toast = { text, tone };
  renderToast();
  toastTimer = setTimeout(() => {
    state.toast = null;
    renderToast();
  }, 2600);
}

async function copyText(text, okMsg = tr("copied")) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg, "ok");
  } catch {
    showToast(tr("selectAnswer"), "warn");
  }
}

function send(t, b = {}, id) {
  if (!link?.ready) return false;
  return link.send(t, b, id);
}

function requestSync(full = false) {
  if (!link?.ready) return false;
  store.syncing = true;
  return send("sync", store.syncPayload(full), ++requestId);
}

function requestNetState() {
  if (!link?.ready) return false;
  state.netRefreshing = true;
  return send("net.get", {}, ++requestId);
}

// ------------------------------------------------------------ Audio & Call control

function clearDial() {
  clearTimeout(dialRequest?.timer);
  dialRequest = null;
  state.dialPending = false;
}

function clearEnding() {
  clearTimeout(endingTimer);
  endingTimer = null;
  state.endingCid = null;
}

function stopMedia() {
  mediaAttempt = null;
  state.mediaPending = false;
  state.micSilentWarn = false;
  audio.stop();
}

function readCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function formatHostHelperRoute(helper) {
  if (!helper || typeof helper !== "object") return "";
  const parts = [];
  if (typeof helper.inject === "string" && helper.inject) parts.push(`tx=${helper.inject}`);
  if (helper.routedToCall === true) parts.push("call");
  else if (typeof helper.routed === "string" && helper.routed) parts.push(`route=${helper.routed}`);
  if (typeof helper.mic?.path === "string" && helper.mic.path) parts.push(`mic=${helper.mic.path}`);
  return parts.join(" ");
}

async function prepareAudio(run, valid = () => true, preserveCounters = false) {
  if (!link?.ready || mediaAttempt) return;
  const currentLink = link;
  const attempt = mediaAttempt = {};
  state.mediaPending = true;
  if (!preserveCounters) {
    state.frames = newFrameCounters();
    state.hostRoute = "notStarted";
    state.hostHelperRoute = "";
  }
  state.callNotice = "";
  state.micSilentWarn = false;
  try {
    const started = audio.start(packet => {
      if (link === currentLink && state.hostRoute === "requested") {
        if (currentLink.sendAudio(packet)) state.frames.up++;
        else state.frames.upDrops++;
      }
    });
    render();
    await started;
    if (mediaAttempt !== attempt) return;
    if (!currentLink.ready || !valid()) {
      audio.stop();
      state.callNotice = "callGone";
    } else if (!run(currentLink)) {
      audio.stop();
      state.callNotice = "callUnconfirmed";
    }
  } catch (error) {
    if (mediaAttempt === attempt) {
      state.callNotice = error.message === "micDenied" ? "micDenied" : "audioUnavailable";
    }
  } finally {
    if (mediaAttempt === attempt) {
      mediaAttempt = null;
      state.mediaPending = false;
      render();
    }
  }
}

function dialNumber(rawNumber, sub = state.dialSimSub) {
  const digits = PhoneNumber.digits(rawNumber);
  if (!digits || digits.replace(/\+/g, "").length < 1) {
    state.callNotice = "invalidNumber";
    render();
    return;
  }
  if (!link?.ready || store.activeCalls.size > 0 || dialRequest || mediaAttempt) {
    if (!link?.ready) showToast(tr("notConnectedErr"), "warn");
    return;
  }
  state.inCallOpen = true;
  prepareAudio(current => {
    const id = ++requestId;
    const body = sub != null ? { num: digits, sub } : { num: digits };
    if (!current.send("call.dial", body, id)) return false;
    state.dialPending = true;
    dialRequest = {
      id,
      timer: setTimeout(() => {
        clearDial();
        stopMedia();
        state.callNotice = "callUnconfirmed";
        render();
      }, 25_000),
    };
    return true;
  }, () => store.activeCalls.size === 0);
}

// ------------------------------------------------------------ Pairing & WebRTC Link

function stopScan() {
  camera.stop();
  state.scanning = false;
  if (previewEl.parentNode !== qrScratch) {
    previewEl.hidden = true;
    qrScratch.appendChild(previewEl);
  }
}

function clearAnswerUi() {
  state.answerCode = "";
  state.answerTooLarge = false;
  answerCanvas.width = answerCanvas.height = 0;
  if (answerCanvas.parentNode !== qrScratch) qrScratch.appendChild(answerCanvas);
}

function teardownLink(notice = "", { keepPairedSession = state.hasPairedSession } = {}) {
  stopScan();
  link?.close();
  link = null;
  state.linkState = { ...idleLink, reason: notice };
  state.pairingBusy = false;
  clearAnswerUi();
  clearDial();
  clearEnding();
  stopMedia();
  store.onLinkLost();
  state.hostRoute = "notStarted";
  state.hostHelperRoute = "";
  state.inCallOpen = false;
  state.inCallKeypadOpen = false;
  state.netRefreshing = false;
  state.hasPairedSession = keepPairedSession;
  if (notice && !keepPairedSession) state.pairNotice = notice;
  render();
}

async function connectFromOffer(code) {
  if (!supported || state.pairingBusy) return;
  if (link) {
    link.close();
    link = null;
  }
  stopScan();
  state.pairNotice = "";
  state.pairingBusy = true;
  clearAnswerUi();

  const next = new WebLink({
    onState(nextState) {
      if (link !== next) return;
      if (nextState.reason) {
        store.log(`link closed: ${nextState.reason}`);
        teardownLink(nextState.reason, { keepPairedSession: state.hasPairedSession });
        return;
      }
      const wasVerified = state.linkState.verified;
      state.linkState = nextState;
      if (nextState.verified && !wasVerified) {
        state.hasPairedSession = true;
        state.pairingOpen = false;
        state.pairingBusy = false;
        state.manualOfferDraft = "";
        state.pairNotice = "";
        clearAnswerUi();
        store.log("paired & verified over Wi-Fi WebRTC");
        requestSync(false);
        requestNetState();
      }
      render();
    },
    onControl,
    onAudio(bytes) {
      const frame = decodeAudio(bytes);
      if (!frame) return;
      state.frames.down++;
      if (state.hostRoute === "requested" && audio.play(frame)) state.frames.play++;
    },
  });

  link = next;
  state.linkState = { ...idleLink, phase: "gathering" };
  render();

  try {
    const answer = await next.answer(code);
    if (link !== next || !answer || state.linkState.verified) return;
    state.pairingBusy = false;
    state.answerCode = answer;
    state.answerTooLarge = !drawAnswer(answerCanvas, answer);
    render();
  } catch (error) {
    if (link === next) {
      const reason = pairErrors.has(error.message) ? error.message : "pairError";
      store.log(`pair failed: ${reason}`);
      teardownLink(reason, { keepPairedSession: state.hasPairedSession });
      if (state.hasPairedSession) state.pairNotice = reason;
    }
  }
}

function onControl(msg) {
  const { t, b, re } = msg ?? {};

  if (t === "audio.start") {
    if (b?.codec === "pcm16" && b.rate === 16000 && b.ms === 20 && b.up === true) {
      state.hostRoute = "requested";
      state.hostHelperRoute = "";
      store.log("call audio started");
    }
    render();
    return;
  }
  if (t === "audio.stop") {
    state.hostRoute = "stopped";
    stopMedia();
    store.log("call audio stopped");
    render();
    return;
  }

  const ev = store.handleControl(msg);

  if (t === "call.list" || t === "call.state") {
    const localCall = [...store.activeCalls.values()].find(c => !c.elsewhere);
    if (!localCall) {
      if (!dialRequest) stopMedia();
      state.inCallOpen = false;
      state.inCallKeypadOpen = false;
      hiddenCallCids.clear();
    } else if (!hiddenCallCids.has(localCall.cid)) {
      state.inCallOpen = true;
    }
    if (state.endingCid && !store.activeCalls.has(state.endingCid)) clearEnding();
    if (t === "call.state" && dialRequest && b?.dir === "out") {
      clearDial();
      if (b.state === "ended" && store.activeCalls.size === 0) stopMedia();
    }
  }

  if (t === "call.dialed" && dialRequest && re === dialRequest.id && b?.ok === false) {
    clearDial();
    stopMedia();
    state.callNotice = "dialFailed";
  }

  if (t === "net.state") state.netRefreshing = false;

  if (t === "audio.stats") {
    const pwa = b?.pwa;
    if (pwa && typeof pwa === "object") {
      state.frames.pwaRx = readCount(pwa.upFrames) ?? state.frames.pwaRx;
      state.frames.pwaDrops = readCount(pwa.upDrops) ?? state.frames.pwaDrops;
    }
    const hub = b?.hub;
    if (hub && typeof hub === "object") {
      state.frames.hubRx = readCount(hub.upFrames) ?? state.frames.hubRx;
      state.frames.hubEarly = readCount(hub.upEarly) ?? state.frames.hubEarly;
      state.frames.hubSent = readCount(hub.upToHelper) ?? state.frames.hubSent;
    }
    const helper = b?.helper;
    if (helper && typeof helper === "object") {
      state.frames.helper = readCount(helper.uplinkFrames) ?? state.frames.helper;
      state.frames.inject = readCount(helper.uplinkSpeechFrames) ?? state.frames.inject;
      const route = formatHostHelperRoute(helper);
      if (route) state.hostHelperRoute = route;
    }
  }

  if (ev.replacedThread && state.selectedThread === ev.replacedThread.from) {
    state.selectedThread = ev.replacedThread.to;
  }
  if (ev.error) showToast(tr(ev.error), "bad");
  else if (ev.rawError) showToast(ev.rawError, "bad");
  if (ev.resync) requestSync(false);

  render();
}

// ------------------------------------------------------------ Render & Shell

function captureFocusAndScroll() {
  const scrollEl = document.querySelector("#main-content .page-scroll");
  const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
  const active = document.activeElement;
  let focusInfo = null;
  if (active && active.tagName && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
    const type = active.getAttribute("type") || "";
    if (type === "search" || active.classList.contains("keypad-input") || active.classList.contains("composer-input")) {
      focusInfo = {
        cls: active.className,
        type,
        start: active.selectionStart,
        end: active.selectionEnd,
      };
    }
  }
  return { scrollTop, focusInfo };
}

function restoreFocusAndScroll({ scrollTop, focusInfo }) {
  const scrollEl = document.querySelector("#main-content .page-scroll");
  if (scrollEl && scrollTop > 0 && !scrollEl.classList.contains("thread-scroll")) {
    scrollEl.scrollTop = scrollTop;
  }
  if (focusInfo) {
    const sel = focusInfo.cls ? `.${focusInfo.cls.trim().split(/\s+/).join(".")}` : `input[type="${focusInfo.type}"]`;
    const candidate = document.querySelector(`#main-content ${sel}`);
    if (candidate && document.activeElement !== candidate) {
      candidate.focus({ preventScroll: true });
      if (typeof focusInfo.start === "number" && typeof candidate.setSelectionRange === "function") {
        try { candidate.setSelectionRange(focusInfo.start, focusInfo.end); } catch { /* ignore */ }
      }
    }
  }
}

function renderStatusStrip() {
  const strip = el("status-strip");
  if (!state.hasPairedSession) {
    strip.hidden = true;
    clearNode(strip);
    return;
  }
  strip.hidden = false;
  clearNode(strip);

  const ready = state.linkReady;
  const busy = state.linkState.phase === "connecting" || state.linkState.phase === "authenticating" || state.linkState.phase === "gathering";
  const tone = ready ? "ok" : busy ? "busy" : "offline";
  const peer = store.status?.device;
  const statusText = ready
    ? (peer ? `${tr("connected")} · ${peer}` : tr("connected"))
    : tr(busy ? state.linkState.phase : "disconnected");

  strip.appendChild(h("div", { class: `status-pill ${tone}` },
    h("span", { class: "status-dot" }),
    h("span", { class: "status-label" }, statusText),
  ));

  const right = h("div", { class: "strip-right" });
  if (!ready) {
    right.appendChild(h("button", {
      type: "button",
      class: "glass-btn compact",
      disabled: !state.supported,
      onclick: openPairingModal,
    }, icon("qr", 14), h("span", null, tr("reconnectAction"))));
  } else if (store.syncing) {
    right.appendChild(h("span", { class: "sync-tag" }, h("span", { class: "spinner sm" }), h("span", null, tr("syncing"))));
  }
  strip.appendChild(right);
}

function renderTabBar() {
  const nav = el("tab-bar");
  const inThread = state.activeTab === "messages" && (state.selectedThread != null || Boolean(state.selectedThreadAddress));
  if (!state.hasPairedSession || inThread) {
    nav.hidden = true;
    clearNode(nav);
    return;
  }
  nav.hidden = false;
  clearNode(nav);

  const missed = store.missedCount();
  const unread = store.unreadTotal();
  const tabs = [
    { id: "recents", ico: "clock", label: tr("recents"), badge: missed },
    { id: "contacts", ico: "contacts", label: tr("contacts"), badge: 0 },
    { id: "keypad", ico: "keypad", label: tr("keypad"), badge: 0 },
    { id: "messages", ico: "messages", label: tr("messages"), badge: unread },
    { id: "settings", ico: "settings", label: tr("settings"), badge: 0, dot: Boolean(state.swUpdateWaiting) },
  ];

  for (const t of tabs) {
    const active = state.activeTab === t.id;
    nav.appendChild(h("button", {
      type: "button",
      class: active ? "tab-btn active" : "tab-btn",
      "aria-current": active ? "page" : undefined,
      onclick: () => {
        if (t.id === "recents") store.markRecentsSeen();
        if (state.activeTab === t.id) {
          if (t.id === "contacts") state.selectedContactId = null;
          if (t.id === "settings") state.settingsSubpage = null;
          if (t.id === "messages") { state.selectedThread = null; state.selectedThreadAddress = ""; }
        } else {
          state.activeTab = t.id;
          if (t.id === "settings" && link?.ready && !store.net) requestNetState();
        }
        render();
      },
    },
      h("span", { class: "tab-ico-wrap" },
        icon(t.ico, 22),
        t.badge > 0 ? h("span", { class: "tab-badge", dir: "ltr" }, t.badge > 99 ? "99+" : String(t.badge)) : null,
        !t.badge && t.dot ? h("span", { class: "tab-dot" }) : null,
      ),
      h("span", { class: "tab-label" }, t.label),
    ));
  }
}

function openPairingModal() {
  if (!state.supported) {
    showToast(tr(isSecureContext ? "unsupported" : "secureRequired"), "bad");
    return;
  }
  state.pairingOpen = true;
  state.pairNotice = "";
  render();
}

function openPhoneActionSheet(num) {
  const formatted = store.formatted(num);
  state.actionMenu = {
    title: formatted,
    items: [
      {
        label: tr("callNumber", formatted),
        icon: "phone",
        disabled: !state.linkReady,
        action: () => dialNumber(num),
      },
      {
        label: tr("sendMessage"),
        icon: "messages",
        action: () => {
          state.activeTab = "messages";
          state.selectedThread = store.threadFor(num);
          state.selectedThreadAddress = num;
          render();
        },
      },
      {
        label: tr("copyNumber", formatted),
        icon: "copy",
        action: () => copyText(formatted),
      },
    ],
  };
  renderOverlays();
}

function openConfirm(cfg) {
  state.confirmDialog = cfg;
  renderOverlays();
}

function renderMainContent() {
  const main = el("main-content");
  if (!state.hasPairedSession) {
    renderOnboarding(main, {
      state,
      tr,
      onChangeLanguage: val => {
        state.langChoice = val;
        applyLanguage();
        render();
      },
      onOpenScanner: openPairingModal,
      onOpenAbout: () => {
        state.aboutModalOpen = true;
        renderOverlays();
      },
    });
    return;
  }

  switch (state.activeTab) {
    case "recents":
      store.markRecentsSeen();
      renderRecents(main, {
        store,
        state,
        tr,
        onSetFilter: f => { state.recentsFilter = f; render(); },
        onSetQuery: q => { state.recentsQuery = q; render(); },
        onDial: (num, sub) => dialNumber(num, sub),
        onMessage: num => {
          state.activeTab = "messages";
          state.selectedThread = store.threadFor(num);
          state.selectedThreadAddress = num;
          render();
        },
        onCopy: txt => copyText(txt),
        onToggleBlock: (num, on) => {
          openConfirm({
            title: tr(on ? "blockContact" : "unblockCaller"),
            message: on ? tr("blockContactMsg") : store.formatted(num),
            confirmLabel: tr(on ? "block" : "unblock"),
            danger: on,
            onConfirm: () => send("lists.set", { what: "block", num, on }, ++requestId),
          });
        },
        onDeleteEntry: id => { send("calls.delete", { ids: [id] }, ++requestId); },
        onConfirmClearAll: () => {
          openConfirm({
            title: tr("clearAllRecents"),
            message: tr("clearAllRecentsMsg"),
            confirmLabel: tr("clear"),
            danger: true,
            onConfirm: () => send("calls.delete", { all: true }, ++requestId),
          });
        },
        onOpenMenu: menu => { state.actionMenu = menu; renderOverlays(); },
      });
      break;

    case "contacts":
      renderContacts(main, {
        store,
        state,
        tr,
        onSetQuery: q => { state.contactsQuery = q; render(); },
        onSelectContact: id => { state.selectedContactId = id; render(); },
        onBackFromDetail: () => { state.selectedContactId = null; render(); },
        onOpenNewContact: prefillNumber => {
          state.contactEditMode = false;
          state.contactDraft = {
            id: null,
            name: "",
            phones: [{ n: prefillNumber || "", type: "mobile", label: "", customLabel: false, hadCustomLabel: false }],
            emails: [],
          };
          renderOverlays();
        },
        onEditContact: contact => {
          state.contactEditMode = true;
          state.contactDraft = {
            id: contact.id,
            name: contact.name || "",
            phones: (contact.phones?.length ? contact.phones : [{ n: "", type: "mobile" }]).map(p => ({
              n: p.n || "",
              type: p.type || "mobile",
              label: p.label || "",
              customLabel: Boolean(p.label),
              hadCustomLabel: Boolean(p.label),
            })),
            emails: [...(contact.emails ?? [])],
          };
          renderOverlays();
        },
        onDial: num => dialNumber(num),
        onMessage: num => {
          state.activeTab = "messages";
          state.selectedThread = store.threadFor(num);
          state.selectedThreadAddress = num;
          render();
        },
        onToggleStar: (id, on) => { send("contact.star", { id, on }, ++requestId); },
        onToggleBlock: (num, on) => {
          openConfirm({
            title: tr(on ? "blockContact" : "unblockCaller"),
            message: on ? tr("blockContactMsg") : store.formatted(num),
            confirmLabel: tr(on ? "block" : "unblock"),
            danger: on,
            onConfirm: () => send("lists.set", { what: "block", num, on }, ++requestId),
          });
        },
        onCopy: txt => copyText(txt),
      });
      break;

    case "keypad":
      renderKeypad(main, {
        store,
        state,
        tr,
        onSetNumber: num => {
          state.keypadNumber = num;
          state.callNotice = "";
          render();
        },
        onCall: num => dialNumber(num, state.dialSimSub),
        onSelectSim: sub => { state.dialSimSub = sub; render(); },
        onAddContact: num => {
          state.contactEditMode = false;
          state.contactDraft = {
            id: null,
            name: "",
            phones: [{ n: num, type: "mobile", label: "", customLabel: false, hadCustomLabel: false }],
            emails: [],
          };
          renderOverlays();
        },
      });
      break;

    case "messages":
      renderMessages(main, {
        store,
        state,
        tr,
        onSetQuery: q => { state.messagesQuery = q; render(); },
        onOpenCompose: () => {
          state.composeDraft = {
            to: "",
            body: "",
            sub: store.status?.defaultSub ?? store.sims[0]?.sub ?? null,
          };
          renderOverlays();
        },
        onSelectThread: (thread, address) => {
          state.selectedThread = thread;
          state.selectedThreadAddress = address;
          render();
        },
        onBackFromThread: () => {
          state.selectedThread = null;
          state.selectedThreadAddress = "";
          render();
        },
        onDial: (num, sub) => dialNumber(num, sub),
        onSendSms: (to, body, sub) => {
          if (!link?.ready) {
            showToast(tr("notConnectedErr"), "warn");
            return;
          }
          const reqId = ++requestId;
          const placeholder = store.addLocalSmsPlaceholder(to, body, sub);
          store.pendingSms.set(reqId, placeholder);
          const payload = sub != null ? { to, body, sub } : { to, body };
          if (!send("sms.send", payload, reqId)) {
            placeholder.box = 5;
            store.pendingSms.delete(reqId);
            showToast(tr("messageNotSent"), "bad");
          }
          render();
        },
        onMarkThreadRead: (thread, msgs) => {
          const maxId = msgs.reduce((mx, m) => Math.max(mx, m.id > 0 ? m.id : 0), 0);
          if (maxId > 0 && (store.readUpTo.get(thread) ?? 0) < maxId) {
            store.readUpTo.set(thread, maxId);
            send("sms.read", { thread, upTo: maxId }, ++requestId);
          }
        },
        onToggleMute: (thread, on) => {
          send("lists.set", { what: "mute", thread, on }, ++requestId);
        },
        onToggleBlock: (num, on) => {
          openConfirm({
            title: tr("blockContact"),
            message: on ? tr("blockContactMsg") : store.formatted(num),
            confirmLabel: tr(on ? "block" : "unblock"),
            danger: on,
            onConfirm: () => send("lists.set", { what: "block", num, on }, ++requestId),
          });
        },
        onDeleteConversation: thread => {
          openConfirm({
            title: tr("deleteConversation"),
            message: tr("deleteConversationMsg"),
            confirmLabel: tr("delete"),
            danger: true,
            onConfirm: () => {
              if (state.selectedThread === thread) {
                state.selectedThread = null;
                state.selectedThreadAddress = "";
              }
              send("sms.delete", { thread }, ++requestId);
              render();
            },
          });
        },
        onDeleteMessage: id => {
          openConfirm({
            title: tr("deleteMessage"),
            message: tr("deleteMessageMsg"),
            confirmLabel: tr("delete"),
            danger: true,
            onConfirm: () => send("sms.delete", { ids: [id] }, ++requestId),
          });
        },
        onCopy: txt => copyText(txt),
        onCopyCode: code => copyText(code, tr("codeCopied", code)),
        onOpenPhoneSheet: num => openPhoneActionSheet(num),
        onOpenMenu: menu => { state.actionMenu = menu; renderOverlays(); },
      });
      break;

    case "settings":
      renderSettings(main, {
        store,
        state,
        audio,
        tr,
        onNavigate: sub => {
          state.settingsSubpage = sub;
          if (sub === "support" && link?.ready) send("net.get", {}, ++requestId);
          render();
        },
        onChangeLanguage: val => {
          state.langChoice = val;
          applyLanguage();
          render();
        },
        onOpenScanner: openPairingModal,
        onConfirmUnpair: () => {
          openConfirm({
            title: tr("unpair"),
            message: tr("unpairConfirm"),
            confirmLabel: tr("unpair"),
            danger: true,
            onConfirm: () => {
              if (link?.ready) send("unpair", {}, ++requestId);
              store.clear();
              state.selectedThread = null;
              state.selectedThreadAddress = "";
              state.selectedContactId = null;
              state.settingsSubpage = null;
              state.activeTab = "recents";
              teardownLink("", { keepPairedSession: false });
            },
          });
        },
        onRefreshNet: () => {
          if (requestNetState()) render();
        },
        onNetSet: (what, params) => {
          store.netPending = what === "rat" ? `rat:${params.slot}` : what;
          send("net.set", { what, ...params }, ++requestId);
          render();
        },
        onConfirmRadioNetSet: (what, params, warningKey) => {
          openConfirm({
            title: tr("radioWarningTitle"),
            message: tr(warningKey),
            confirmLabel: tr("continueAction"),
            danger: false,
            onConfirm: () => {
              store.netPending = what === "rat" ? `rat:${params.slot}` : what;
              send("net.set", { what, ...params }, ++requestId);
              render();
            },
          });
        },
        onSendUssd: (code, sub) => {
          store.ussdPending = true;
          store.ussdResult = null;
          send("ussd.send", sub != null ? { code, sub } : { code }, ++requestId);
          render();
        },
        onToggleFindPhone: on => {
          send("phone.find", { on }, ++requestId);
        },
        onSetRinger: mode => {
          send("ringer.set", { mode }, ++requestId);
        },
        onSetMicMode: mic => {
          send("audio.set", { mic, micMute: mic !== "open" }, ++requestId);
        },
        onSetPlaybackRoute: route => {
          audio.setPlaybackRoute(route);
          render();
        },
        onRunSelftest: () => {
          store.selftestPending = true;
          send("selftest", {}, ++requestId);
          render();
        },
        onResyncAll: () => {
          requestSync(true);
          render();
        },
        onUnblock: num => {
          send("lists.set", { what: "block", num, on: false }, ++requestId);
        },
        onCopy: txt => copyText(txt),
        onCheckUpdate: async () => {
          if (!state.swReg) {
            showToast(tr("upToDate"));
            return;
          }
          try {
            await state.swReg.update();
            const waiting = state.swReg.waiting || state.swReg.installing;
            if (waiting) {
              state.swUpdateWaiting = waiting;
              showToast(tr("updateAvailable"), "ok");
              render();
            } else {
              showToast(tr("upToDate"));
            }
          } catch {
            showToast(tr("upToDate"));
          }
        },
        onApplyUpdate: () => {
          if (store.activeCalls.size > 0 || !state.swUpdateWaiting) return;
          state.swUpdateWaiting.postMessage({ type: "ACTIVATE_UPDATE" });
        },
      });
      break;
  }
}

function renderOverlays() {
  // 1. InCall full-screen layer
  const incallLayer = el("incall-layer");
  const localCall = [...store.activeCalls.values()].find(c => !c.elsewhere) ?? [...store.activeCalls.values()][0];
  if (state.hasPairedSession && state.inCallOpen && localCall) {
    incallLayer.hidden = false;
    renderInCall(incallLayer, {
      store,
      state,
      audio,
      tr,
      onHide: () => {
        hiddenCallCids.add(localCall.cid);
        state.inCallOpen = false;
        render();
      },
      onAccept: cid => {
        prepareAudio(
          current => current.send("call.answer", { cid }),
          () => store.activeCalls.get(cid)?.state === "ringing",
        );
      },
      onDecline: cid => {
        if (send("call.reject", { cid })) {
          stopMedia();
          state.endingCid = cid;
          clearTimeout(endingTimer);
          endingTimer = setTimeout(() => { clearEnding(); state.callNotice = "callUnconfirmed"; render(); }, 8000);
          render();
        }
      },
      onEnd: cid => {
        if (send("call.end", { cid })) {
          stopMedia();
          state.endingCid = cid;
          clearTimeout(endingTimer);
          endingTimer = setTimeout(() => { clearEnding(); state.callNotice = "callUnconfirmed"; render(); }, 8000);
          render();
        }
      },
      onToggleMute: (cid, on) => {
        store.callMuted.set(cid, on);
        audio.setMuted(on);
        send("call.mute", { cid, on });
        render();
      },
      onToggleHold: (cid, on) => {
        send("call.hold", { cid, on });
      },
      onToggleKeypad: () => {
        state.inCallKeypadOpen = !state.inCallKeypadOpen;
        render();
      },
      onOpenContacts: () => {
        hiddenCallCids.add(localCall.cid);
        state.inCallOpen = false;
        state.activeTab = "contacts";
        render();
      },
      onDtmf: (cid, d) => {
        send("call.dtmf", { cid, d });
      },
      onEnableAudio: () => {
        if (localCall.elsewhere || localCall.state === "ringing" || state.endingCid) return;
        prepareAudio(() => true, () => store.activeCalls.has(localCall.cid), true);
      },
      onSelectOutput: () => {
        audio.selectOutput().catch(() => {});
      },
    });
  } else {
    incallLayer.hidden = true;
    clearNode(incallLayer);
  }

  // 2. Modal sheet layer (Pairing, Contact Editor, Compose, Onboarding About)
  const sheetLayer = el("sheet-layer");
  if (state.pairingOpen) {
    sheetLayer.hidden = false;
    renderPairingModal(sheetLayer, {
      state,
      tr,
      previewEl,
      answerCanvas,
      onClose: () => {
        stopScan();
        if (!state.linkReady && link) {
          link.close();
          link = null;
          state.linkState = { ...idleLink };
        }
        state.pairingBusy = false;
        state.pairingOpen = false;
        clearAnswerUi();
        render();
      },
      onStartScan: () => {
        if (!state.supported || state.scanning || state.pairingBusy) return;
        state.scanning = true;
        state.pairNotice = "";
        renderOverlays();
        camera.start(
          code => connectFromOffer(code),
          () => {
            stopScan();
            state.pairNotice = "cameraError";
            renderOverlays();
          },
        );
      },
      onStopScan: () => { stopScan(); renderOverlays(); },
      onSubmitOffer: code => connectFromOffer(code),
      onCopyAnswer: async () => {
        const code = state.answerCode;
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code);
          state.pairNotice = "copiedAnswer";
        } catch {
          const box = document.getElementById("answer-code-view");
          if (box) { box.focus(); box.select(); }
          state.pairNotice = "selectAnswer";
        }
        renderOverlays();
      },
    });
  } else if (state.contactDraft) {
    sheetLayer.hidden = false;
    renderContactEditor(sheetLayer, {
      draft: state.contactDraft,
      isEdit: state.contactEditMode,
      linkReady: state.linkReady,
      tr,
      onClose: () => { state.contactDraft = null; renderOverlays(); },
      onRedraw: () => renderOverlays(),
      onSave: payload => {
        if (state.contactEditMode && payload.id != null) {
          send("contact.update", payload, ++requestId);
        } else {
          send("contact.add", { name: payload.name, phones: payload.phones, emails: payload.emails }, ++requestId);
        }
        state.contactDraft = null;
        renderOverlays();
      },
    });
  } else if (state.composeDraft) {
    sheetLayer.hidden = false;
    renderComposeModal(sheetLayer, {
      store,
      state,
      tr,
      onClose: () => { state.composeDraft = null; renderOverlays(); },
      onSend: (to, body, sub) => {
        state.composeDraft = null;
        const reqId = ++requestId;
        const placeholder = store.addLocalSmsPlaceholder(to, body, sub);
        store.pendingSms.set(reqId, placeholder);
        send("sms.send", sub != null ? { to, body, sub } : { to, body }, reqId);
        state.activeTab = "messages";
        state.selectedThread = placeholder.thread;
        state.selectedThreadAddress = to;
        render();
      },
    });
  } else if (state.aboutModalOpen && !state.hasPairedSession) {
    sheetLayer.hidden = false;
    clearNode(sheetLayer);
    const panel = h("div", { class: "sheet-panel" });
    renderAboutSubpage(panel, {
      state,
      tr,
      onBack: () => { state.aboutModalOpen = false; renderOverlays(); },
    });
    sheetLayer.appendChild(panel);
  } else {
    sheetLayer.hidden = true;
    clearNode(sheetLayer);
  }

  // 3. Action Menu or Confirmation Dialog layer
  const dialogLayer = el("dialog-layer");
  clearNode(dialogLayer);
  if (state.confirmDialog) {
    const cfg = state.confirmDialog;
    dialogLayer.hidden = false;
    dialogLayer.appendChild(h("div", {
      class: "dialog-backdrop",
      onclick: () => { state.confirmDialog = null; renderOverlays(); },
    }));
    dialogLayer.appendChild(h("div", { class: "dialog-box", role: "alertdialog", "aria-modal": "true" },
      h("h3", null, cfg.title),
      cfg.message ? h("p", null, cfg.message) : null,
      h("div", { class: "dialog-actions" },
        h("button", {
          type: "button",
          class: "glass-btn compact",
          onclick: () => { state.confirmDialog = null; renderOverlays(); },
        }, tr("cancel")),
        h("button", {
          type: "button",
          class: cfg.danger ? "glass-btn compact danger" : "glass-btn compact primary",
          onclick: () => {
            state.confirmDialog = null;
            renderOverlays();
            cfg.onConfirm?.();
          },
        }, cfg.confirmLabel),
      ),
    ));
  } else if (state.actionMenu) {
    const menu = state.actionMenu;
    dialogLayer.hidden = false;
    dialogLayer.appendChild(h("div", {
      class: "dialog-backdrop",
      onclick: () => { state.actionMenu = null; renderOverlays(); },
    }));
    dialogLayer.appendChild(h("div", { class: "action-sheet", role: "dialog", "aria-modal": "true" },
      (menu.title || menu.subtitle)
        ? h("div", { class: "action-sheet-head" },
            menu.title ? h("strong", null, menu.title) : null,
            menu.subtitle ? h("span", { dir: "ltr" }, menu.subtitle) : null,
          )
        : null,
      h("div", { class: "action-sheet-list" },
        ...menu.items.map(item => h("button", {
          type: "button",
          class: item.danger ? "action-sheet-btn danger" : "action-sheet-btn",
          disabled: Boolean(item.disabled),
          onclick: () => {
            state.actionMenu = null;
            renderOverlays();
            item.action?.();
          },
        }, icon(item.icon, 18), h("span", null, item.label))),
      ),
      h("button", {
        type: "button",
        class: "glass-btn full action-sheet-cancel",
        onclick: () => { state.actionMenu = null; renderOverlays(); },
      }, tr("cancel")),
    ));
  } else {
    dialogLayer.hidden = true;
  }
}

function renderToast() {
  const box = el("toast-layer");
  clearNode(box);
  if (!state.toast) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.appendChild(h("div", { class: `toast-pill ${state.toast.tone}` }, state.toast.text));
}

function renderBanners() {
  const banners = el("call-banners");
  if (!state.hasPairedSession) {
    banners.hidden = true;
    clearNode(banners);
    return;
  }
  renderCallBanners(banners, {
    store,
    state,
    tr,
    onReturnToCall: () => {
      hiddenCallCids.clear();
      state.inCallOpen = true;
      render();
    },
    onMoveHere: rc => {
      hiddenCallCids.delete(rc.cid);
      state.inCallOpen = true;
      prepareAudio(
        current => current.send("call.take", {}),
        () => store.activeCalls.size > 0,
      );
    },
  });
  if (!state.linkReady && !state.pairingOpen) {
    banners.appendChild(h("div", { class: "reconnect-banner" },
      h("span", null, tr("reconnectBanner")),
      h("button", {
        type: "button",
        class: "glass-btn compact",
        disabled: !state.supported,
        onclick: openPairingModal,
      }, tr("reconnectAction")),
    ));
  }
  banners.hidden = !banners.firstChild;
}

function render() {
  const snap = captureFocusAndScroll();
  renderStatusStrip();
  renderBanners();
  renderMainContent();
  renderTabBar();
  renderOverlays();
  renderToast();
  restoreFocusAndScroll(snap);
}

// ------------------------------------------------------------ Lifecycle & Tickers

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.scanning) {
    stopScan();
    renderOverlays();
  }
});

window.addEventListener("pagehide", () => {
  teardownLink("", { keepPairedSession: false });
});

window.addEventListener("pageshow", event => {
  if (event.persisted) teardownLink("", { keepPairedSession: false });
});

applyLanguage();
render();

setInterval(() => {
  if (!state.hasPairedSession) return;
  const diag = audio.diagnostics;
  const nowSilentWarn = diag.status === "ready" && !audio.muted && diag.generatedFrames >= 50 && diag.nonZeroFrames === 0;
  if (nowSilentWarn !== state.micSilentWarn) {
    state.micSilentWarn = nowSilentWarn;
    if (state.inCallOpen) renderOverlays();
  }

  for (const node of document.querySelectorAll("[data-incall-timer], [data-call-banner-timer]")) {
    const cid = node.dataset.incallTimer || node.dataset.callBannerTimer;
    const call = store.activeCalls.get(cid);
    if (call) {
      const nextText = callStatusText(store, call, state.endingCid, tr);
      if (node.textContent !== nextText) node.textContent = nextText;
    }
  }

  const now = Date.now();
  if (state.activeTab === "settings" && state.settingsSubpage === "support" && now - lastDiagUpdate >= 250) {
    lastDiagUpdate = now;
    if (document.getElementById("diag-card")) {
      const dv = diagValues(state, audio, tr);
      for (const node of document.querySelectorAll("[data-diag]")) {
        const val = dv[node.dataset.diag];
        if (val !== undefined && node.textContent !== val) node.textContent = val;
      }
    }
  }
}, 250);

if (isSecureContext && navigator.serviceWorker) {
  navigator.serviceWorker.register("./sw.js").then(reg => {
    state.swReg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) {
      state.swUpdateWaiting = reg.waiting;
      render();
    }
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          state.swUpdateWaiting = reg.waiting || installing;
          render();
        }
      });
    });
  }).catch(() => {});

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!reloading && store.activeCalls.size === 0) {
      reloading = true;
      location.reload();
    }
  });
}
