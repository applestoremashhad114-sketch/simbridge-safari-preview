import { clientHello, createAnswerCode, parseOffer } from "./session.mjs";

const maxAudioBuffer = 32768;

function waitForCandidates(peer, signal) {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      peer.removeEventListener("icegatheringstatechange", check);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const check = () => {
      if (peer.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, 5000);
    peer.addEventListener("icegatheringstatechange", check);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}

export class WebLink {
  #peer;
  #control;
  #audio;
  #closing = new AbortController();
  #verify;
  #proofVerified = false;
  #authTimer;
  #receiveQueue = Promise.resolve();
  #expires = 0;
  #status = "gathering";

  constructor({ onState, onControl, onAudio }) {
    this.onState = onState;
    this.onControl = onControl;
    this.onAudio = onAudio;
  }

  get ready() {
    return this.#proofVerified && this.#control?.readyState === "open" && this.#audio?.readyState === "open" &&
      ["connected", "completed"].includes(this.#peer?.iceConnectionState);
  }

  async answer(offer) {
    const session = await parseOffer(offer);
    if (this.#closing.signal.aborted) return null;
    this.#expires = session.exp;
    const peer = this.#peer = new RTCPeerConnection({ iceServers: [], bundlePolicy: "max-bundle" });
    peer.oniceconnectionstatechange = () => this.#update();
    peer.ondatachannel = ({ channel }) => this.#acceptChannel(channel, session);
    this.#authTimer = setTimeout(() => this.close("expired"), Math.max(0, this.#expires - Date.now()));
    await peer.setRemoteDescription({ type: "offer", sdp: session.sdp });
    session.sdp = null;
    await peer.setLocalDescription(await peer.createAnswer());
    await waitForCandidates(peer, this.#closing.signal);
    if (this.#closing.signal.aborted) return null;
    const sdp = peer.localDescription?.sdp;
    if (!sdp || !/^a=candidate:/m.test(sdp)) throw new Error("noCandidates");
    const answer = await createAnswerCode(session, sdp);
    if (this.#closing.signal.aborted) return null;
    this.#status = "answerReady";
    this.#update();
    return answer;
  }

  #acceptChannel(channel, session) {
    if (this.#closing.signal.aborted) {
      channel.close();
      return;
    }
    if (channel.label === "control" && !this.#control) {
      this.#control = channel;
      channel.onmessage = ({ data }) => {
        this.#receiveQueue = this.#receiveQueue.then(() => this.#receiveControl(data, session))
          .catch(() => this.close("authError"));
      };
    } else if (channel.label === "audio" && !this.#audio) {
      this.#audio = channel;
      channel.binaryType = "arraybuffer";
      channel.onmessage = ({ data }) => {
        if (this.ready && data instanceof ArrayBuffer) this.onAudio(data);
      };
    } else {
      channel.close();
      return;
    }
    channel.onopen = () => this.#update();
    channel.onclose = () => this.close("linkEnded");
    channel.onerror = () => this.close("linkEnded");
    this.#update();
  }

  async #receiveControl(raw, session) {
    if (this.#closing.signal.aborted || typeof raw !== "string") return;
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (typeof message?.t !== "string") return;
    if (!this.#proofVerified) {
      if (message.t === "auth.challenge" && !this.#verify) {
        const { hello, verify } = await clientHello(session, message);
        session.key = null;
        if (this.#closing.signal.aborted) return;
        this.#verify = verify;
        this.#control.send(JSON.stringify(hello));
      } else if (message.t === "auth.ok" && this.#verify) {
        if (!await this.#verify(message)) throw new Error("authError");
        if (this.#closing.signal.aborted) return;
        this.#verify = null;
        this.#proofVerified = true;
        clearTimeout(this.#authTimer);
        this.#update();
      } else if (message.t === "auth.error") {
        this.close("authError");
      }
      return;
    }
    if (message.t === "ping") {
      this.send("pong", { ts: message.b?.ts }, undefined, message.id);
    } else if (!message.t.startsWith("auth.")) {
      this.onControl(message);
    }
  }

  #update() {
    if (this.#closing.signal.aborted) return;
    const ice = this.#peer?.iceConnectionState ?? "new";
    const control = this.#control?.readyState === "open";
    const audio = this.#audio?.readyState === "open";
    if (ice === "failed" || ice === "closed") {
      this.close("linkFailed");
      return;
    }
    let phase = this.#status;
    if (ice === "disconnected") phase = "disconnected";
    else if (this.ready) phase = "authenticated";
    else if (control) phase = this.#proofVerified ? "connecting" : "authenticating";
    else if (audio) phase = "connecting";
    this.onState({ phase, ice, control, audio, verified: this.#proofVerified });
  }

  send(t, b = {}, id, re) {
    if (!this.ready) return false;
    try {
      this.#control.send(JSON.stringify({ t, b, id, re }));
      return true;
    } catch {
      return false;
    }
  }

  sendAudio(packet) {
    if (!this.ready || this.#audio.bufferedAmount + packet.byteLength > maxAudioBuffer) return false;
    try {
      this.#audio.send(packet);
      return true;
    } catch {
      return false;
    }
  }

  close(reason) {
    if (this.#closing.signal.aborted) return;
    this.#closing.abort();
    clearTimeout(this.#authTimer);
    this.#verify = null;
    this.#proofVerified = false;
    for (const channel of [this.#control, this.#audio]) {
      if (!channel) continue;
      channel.onopen = channel.onmessage = channel.onclose = channel.onerror = null;
      channel.close();
    }
    if (this.#peer) {
      this.#peer.oniceconnectionstatechange = this.#peer.ondatachannel = null;
      this.#peer.close();
    }
    this.#control = this.#audio = this.#peer = null;
    if (reason) this.onState({ phase: "idle", ice: "closed", control: false, audio: false, verified: false, reason });
  }
}
