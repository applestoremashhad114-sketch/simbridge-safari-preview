import { CallAudio, decodeAudio } from "./audio.mjs";
import { WebLink } from "./link.mjs";
import { drawAnswer, OfferCamera } from "./qr.mjs";
import { strings } from "./strings.mjs";

const el = id => document.getElementById(id);
const camera = new OfferCamera(el("preview"));
const audio = new CallAudio();
const supported = isSecureContext && Boolean(
  window.RTCPeerConnection && window.AudioContext && window.AudioWorkletNode &&
  window.CompressionStream && window.DecompressionStream && window.crypto?.subtle &&
  navigator.mediaDevices?.getUserMedia,
);
const idleLink = { phase: "idle", ice: "", control: false, audio: false, verified: false };
const pairErrors = new Set(["badCode", "expired", "noCandidates"]);
const callPhases = {
  ringing: "ringing", dialing: "dialing", connecting: "dialing",
  active: "active", holding: "holding",
};
let language = navigator.language.toLowerCase().startsWith("fa") ? "fa" : "en";
let scanning = false;
let link;
let linkState = idleLink;
let pairNotice = "";
let callNotice = "";
let calls = new Map();
let mediaAttempt;
let dialRequest;
let requestId = 0;
let ending;
let hostRoute = "notStarted";
let frames = newFrameCounters();
let shownMicStatus;

function newFrameCounters() {
  return { up: 0, helper: null, inject: null, down: 0, play: 0 };
}

function translate(key) { return strings[language][key]; }

function put(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function setNotice(node, key) {
  node.hidden = !key;
  put(node, key ? translate(key) : "");
  node.dataset.tone = key === "copied" ? "ok" : "notice";
}

function setLanguage() {
  document.documentElement.lang = language;
  document.documentElement.dir = language === "fa" ? "rtl" : "ltr";
  for (const node of document.querySelectorAll("[data-copy]")) put(node, translate(node.dataset.copy));
  for (const node of document.querySelectorAll("[data-label]")) node.setAttribute("aria-label", translate(node.dataset.label));
  el("language").lang = language === "fa" ? "en" : "fa";
  put(el("language"), language === "fa" ? "English" : "فارسی");
  render();
}

function currentCall() {
  const list = [...calls.values()];
  return list.find(call => !call.elsewhere && call.state !== "ringing") ?? list[0];
}

function render() {
  const ready = link?.ready === true;
  const pairing = !linkState.verified;
  const hasAnswer = Boolean(el("answer-code").value);
  el("pairing").hidden = !pairing;
  el("phone").hidden = pairing;
  el("offer-controls").hidden = Boolean(link);
  el("answer").hidden = !hasAnswer;
  el("scan").hidden = scanning;
  el("camera").hidden = !scanning;
  el("scan").disabled = !supported;
  el("manual").hidden = !supported;
  el("reset").hidden = !link;
  el("connection-status").dataset.tone = ready ? "ok" : link ? "busy" : "idle";
  put(el("phase"), translate(linkState.phase));
  setNotice(el("pair-notice"), pairNotice || (!supported && (isSecureContext ? "unsupported" : "secureRequired")));

  const call = currentCall();
  const ringing = call?.state === "ringing";
  const finishing = ending?.cid === call?.cid && Boolean(ending);
  const state = finishing ? "ending" : call?.elsewhere && !ringing ? "otherCall" :
    call ? callPhases[call.state] : dialRequest || mediaAttempt ? "pendingDial" : "readyCall";
  put(el("call-state"), translate(state));
  el("dial-form").hidden = Boolean(call || dialRequest);
  el("dial").disabled = !ready || Boolean(call || dialRequest || mediaAttempt);
  el("number").disabled = !ready || Boolean(mediaAttempt);
  el("accept").hidden = !ringing;
  el("accept").disabled = !ready || Boolean(mediaAttempt) || finishing;
  el("end").hidden = !call;
  el("end").disabled = !ready || finishing;
  put(el("end"), translate(ringing ? "decline" : "end"));
  el("enable-audio").hidden = !call || ringing || call.elsewhere || audio.status === "ready";
  el("enable-audio").disabled = !ready || Boolean(mediaAttempt) || finishing;
  setNotice(el("call-notice"), callNotice);
  renderDiagnostics();
}

function renderDiagnostics() {
  shownMicStatus = audio.status;
  const fields = {
    ice: linkState.ice || "—",
    control: translate(linkState.verified && linkState.control ? "verified" : linkState.control ? "open" : "closed"),
    channel: translate(linkState.audio ? "open" : "closed"),
    mic: translate(shownMicStatus === "idle" ? "notStarted" : shownMicStatus === "ready" ? "micReady" : shownMicStatus),
    route: translate(hostRoute),
    up: String(frames.up), helper: String(frames.helper ?? "—"), inject: String(frames.inject ?? "—"),
    down: String(frames.down), play: String(frames.play),
  };
  for (const [field, value] of Object.entries(fields)) put(el("diag-" + field), value);
}

function stopScan() {
  camera.stop();
  scanning = false;
}

function clearAnswer() {
  el("answer-code").value = "";
  el("answer-qr").width = el("answer-qr").height = 0;
  el("answer-qr").hidden = true;
  el("answer-large").hidden = true;
}

function clearDial() {
  clearTimeout(dialRequest?.timer);
  dialRequest = null;
}

function clearEnding() {
  clearTimeout(ending?.timer);
  ending = null;
}

function stopMedia() {
  mediaAttempt = null;
  audio.stop();
}

function clearSession(notice = "") {
  stopScan();
  link?.close();
  link = null;
  linkState = idleLink;
  clearAnswer();
  el("offer-form").reset();
  el("dial-form").reset();
  el("manual").open = false;
  clearDial();
  clearEnding();
  stopMedia();
  calls.clear();
  hostRoute = "notStarted";
  frames = newFrameCounters();
  pairNotice = notice;
  callNotice = "";
  render();
}

async function connectFromOffer(code) {
  if (!supported || link) return;
  stopScan();
  pairNotice = "";
  el("offer-form").reset();
  const next = new WebLink({
    onState(state) {
      if (link !== next) return;
      if (state.reason) return clearSession(state.reason);
      linkState = state;
      if (state.verified) {
        clearAnswer();
        pairNotice = "";
      }
      render();
    },
    onControl,
    onAudio(bytes) {
      const frame = decodeAudio(bytes);
      if (!frame) return;
      frames.down++;
      if (hostRoute === "requested" && audio.play(frame)) frames.play++;
    },
  });
  link = next;
  linkState = { ...idleLink, phase: "gathering" };
  render();
  try {
    const answer = await next.answer(code);
    if (link !== next || !answer || linkState.verified) return;
    el("answer-code").value = answer;
    const shown = drawAnswer(el("answer-qr"), answer);
    el("answer-qr").hidden = !shown;
    el("answer-large").hidden = shown;
    render();
  } catch (error) {
    if (link === next) clearSession(pairErrors.has(error.message) ? error.message : "pairError");
  }
}

function normalizeNumber(raw) {
  const digits = raw.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[\s()-]/g, "");
  return /^\+?[0-9]{3,32}$/.test(digits) ? digits : "";
}

async function prepareAudio(run, valid = () => true, preserveCounters = false) {
  if (!link?.ready || mediaAttempt) return;
  const currentLink = link;
  const attempt = mediaAttempt = {};
  if (!preserveCounters) {
    frames = newFrameCounters();
    hostRoute = "notStarted";
  }
  callNotice = "";
  try {
    const started = audio.start(packet => {
      if (link === currentLink && hostRoute === "requested" && currentLink.sendAudio(packet)) frames.up++;
    });
    render();
    await started;
    if (mediaAttempt !== attempt) return;
    if (!currentLink.ready || !valid()) {
      audio.stop();
      callNotice = "callGone";
    } else if (!run(currentLink)) {
      audio.stop();
      callNotice = "callUnconfirmed";
    }
  } catch (error) {
    if (mediaAttempt === attempt) callNotice = error.message === "micDenied" ? "micDenied" : "audioUnavailable";
  } finally {
    if (mediaAttempt === attempt) {
      mediaAttempt = null;
      render();
    }
  }
}

function dial(currentLink, number) {
  const id = ++requestId;
  if (!currentLink.send("call.dial", { num: number }, id)) return false;
  el("dial-form").reset();
  dialRequest = {
    id,
    timer: setTimeout(() => {
      clearDial();
      stopMedia();
      callNotice = "callUnconfirmed";
      render();
    }, 25000),
  };
  return true;
}

function updateCall(item, target = calls) {
  if (typeof item?.cid !== "string" || !item.cid) return;
  if (Object.hasOwn(callPhases, item.state)) {
    target.set(item.cid, { cid: item.cid, state: item.state, elsewhere: item.elsewhere === true });
  } else if (item.state === "ended") {
    target.delete(item.cid);
    if (ending?.cid === item.cid) clearEnding();
  }
}

function readCount(value) { return Number.isSafeInteger(value) && value >= 0 ? value : null; }

function onControl({ t, b, re }) {
  switch (t) {
    case "call.list": {
      if (!Array.isArray(b?.calls)) return;
      const incoming = new Map();
      for (const call of b.calls) updateCall(call, incoming);
      if (calls.size && !incoming.size && !dialRequest) stopMedia();
      if (ending && !incoming.has(ending.cid)) clearEnding();
      calls = incoming;
      break;
    }
    case "call.state": {
      const wasTracked = calls.has(b?.cid);
      updateCall(b);
      if (dialRequest && b?.dir === "out") {
        clearDial();
        if (b.state === "ended" && !calls.size) stopMedia();
      }
      if (wasTracked && b?.state === "ended" && !calls.size && !dialRequest) stopMedia();
      break;
    }
    case "call.dialed":
      if (dialRequest && re === dialRequest.id && b?.ok === false) {
        clearDial();
        stopMedia();
        callNotice = "dialFailed";
      }
      break;
    case "audio.start":
      if (b?.codec === "pcm16" && b.rate === 16000 && b.ms === 20 && b.up === true) hostRoute = "requested";
      break;
    case "audio.stop":
      hostRoute = "stopped";
      stopMedia();
      break;
    case "audio.stats":
      if (hostRoute === "stopped") {
        frames.helper = readCount(b?.helper?.uplinkFrames);
        frames.inject = readCount(b?.helper?.uplinkSpeechFrames);
      }
      break;
    default:
      return;
  }
  render();
}

el("language").addEventListener("click", () => {
  language = language === "en" ? "fa" : "en";
  setLanguage();
});

el("scan").addEventListener("click", () => {
  if (!supported || link || scanning) return;
  scanning = true;
  pairNotice = "";
  render();
  camera.start(connectFromOffer, () => {
    stopScan();
    pairNotice = "cameraError";
    render();
  });
});
el("stop-scan").addEventListener("click", () => { stopScan(); render(); });

el("offer-form").addEventListener("submit", event => {
  event.preventDefault();
  connectFromOffer(el("offer").value);
});

el("copy").addEventListener("click", async () => {
  const current = link;
  const code = el("answer-code").value;
  if (!current || !code) return;
  try {
    await navigator.clipboard.writeText(code);
    if (current === link && !linkState.verified) pairNotice = "copied";
  } catch {
    if (current !== link || linkState.verified) return;
    el("answer-code").focus();
    el("answer-code").select();
    pairNotice = "selectAnswer";
  }
  render();
});

el("reset").addEventListener("click", () => clearSession());
el("dial-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!link?.ready || calls.size || dialRequest || mediaAttempt) return;
  const number = normalizeNumber(el("number").value);
  if (!number) {
    callNotice = "invalidNumber";
    render();
    return;
  }
  prepareAudio(current => dial(current, number), () => !calls.size);
});

el("accept").addEventListener("click", () => {
  const call = currentCall();
  if (call?.state !== "ringing" || ending) return;
  prepareAudio(current => current.send("call.answer", { cid: call.cid }), () => calls.get(call.cid)?.state === "ringing");
});

el("end").addEventListener("click", () => {
  const call = currentCall();
  if (!call || ending || !link?.ready) return;
  if (link.send(call.state === "ringing" ? "call.reject" : "call.end", { cid: call.cid })) {
    stopMedia();
    ending = {
      cid: call.cid,
      timer: setTimeout(() => {
        clearEnding();
        callNotice = "callUnconfirmed";
        render();
      }, 8000),
    };
  } else {
    callNotice = "callUnconfirmed";
  }
  render();
});

el("enable-audio").addEventListener("click", () => {
  const call = currentCall();
  if (!call || call.elsewhere || call.state === "ringing" || ending) return;
  prepareAudio(() => true, () => calls.has(call.cid), true);
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && scanning) {
    stopScan();
    render();
  }
});
window.addEventListener("pagehide", () => clearSession());
window.addEventListener("pageshow", event => {
  if (event.persisted) clearSession();
});

clearSession();
setLanguage();
setInterval(() => {
  if (!linkState.verified) return;
  if (shownMicStatus !== audio.status) render();
  else renderDiagnostics();
}, 250);

if (isSecureContext && navigator.serviceWorker) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
