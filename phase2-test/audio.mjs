const rates = [0, 8000, 16000, 44100, 48000];
const headerSize = 8;
const captureUrl = new URL("./capture.js", import.meta.url);

export const PLAYBACK_ROUTES = ["play-and-record-el", "play-and-record-web", "default"];

export function supportsAudioOutputSelection(
  audioCtx = globalThis.AudioContext,
  devices = globalThis.navigator?.mediaDevices,
) {
  return typeof audioCtx === "function" &&
    typeof audioCtx.prototype?.setSinkId === "function" &&
    typeof devices?.selectAudioOutput === "function";
}

export function extractCapturedFrame(data) {
  if (data instanceof Float32Array) {
    let nonZero = false;
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) > 1e-6) {
        nonZero = true;
        break;
      }
    }
    return { samples: data, nonZero };
  }
  if (data?.samples instanceof Float32Array) {
    return { samples: data.samples, nonZero: Boolean(data.nonZero) };
  }
  return null;
}

export function encodeAudio(samples, rate, seq, muted = false) {
  const code = rates.indexOf(rate);
  if (code <= 0 || samples.length !== rate / 50) throw new Error("audioUnavailable");
  const bytes = new ArrayBuffer(headerSize + samples.length * 2);
  const packet = new DataView(bytes);
  packet.setUint8(0, 0x53);
  packet.setUint8(1, 1);
  packet.setUint8(2, code);
  packet.setUint8(3, muted ? 1 : 0);
  packet.setUint16(4, seq & 0xffff);
  packet.setUint16(6, samples.length);
  if (!muted) {
    for (let i = 0; i < samples.length; i++) {
      packet.setInt16(headerSize + 2 * i, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    }
  }
  return bytes;
}

export function decodeAudio(bytes) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < headerSize) return null;
  const packet = new DataView(bytes);
  if (packet.getUint8(0) !== 0x53 || packet.getUint8(1) !== 1) return null;
  const rate = rates[packet.getUint8(2)];
  const count = packet.getUint16(6);
  if (!rate || count !== rate / 50 || bytes.byteLength !== headerSize + count * 2) return null;
  const output = new Float32Array(count);
  if (!(packet.getUint8(3) & 1)) {
    for (let i = 0; i < count; i++) output[i] = packet.getInt16(headerSize + 2 * i, true) / 32768;
  }
  return { rate, output, seq: packet.getUint16(4) };
}

export function applyAudioSession(nav = globalThis.navigator, type = "play-and-record") {
  const session = nav?.audioSession;
  if (!session) return { supported: false, previous: null, current: "unsupported" };
  const previous = session.type ?? "auto";
  try {
    session.type = type;
    return { supported: true, previous, current: session.type ?? type };
  } catch {
    return { supported: false, previous, current: session.type ?? "auto" };
  }
}

export class CallAudio {
  context = null;
  stream = null;
  source = null;
  capture = null;
  track = null;
  playDest = null;
  audioEl = null;
  nextFrame = 0;
  lastSeq = null;
  state = "idle";
  sampleRate = 0;
  generatedFrames = 0;
  nonZeroFrames = 0;
  muted = false;
  playbackRoute = "play-and-record-el";
  playbackSink = "webaudio-destination";
  #prevAudioSession = null;
  canSelectOutput = supportsAudioOutputSelection();

  setMuted(on) {
    this.muted = Boolean(on);
  }

  setPlaybackRoute(mode) {
    if (PLAYBACK_ROUTES.includes(mode)) this.playbackRoute = mode;
  }

  async start(send) {
    this.stop();
    const wantPlayRecord = this.playbackRoute !== "default";
    if (wantPlayRecord) {
      const res = applyAudioSession(globalThis.navigator, "play-and-record");
      this.#prevAudioSession = res.supported ? res.previous : null;
    } else {
      this.#prevAudioSession = null;
    }

    let audio = new AudioContext();
    if (!rates.includes(audio.sampleRate)) {
      audio.close().catch(() => {});
      audio = new AudioContext({ sampleRate: 48000 });
    }
    this.context = audio;
    this.sampleRate = audio.sampleRate;
    this.state = "requesting";
    this.playbackSink = "webaudio-destination";

    // Optional Safari earpiece experiment: route downlink playback via MediaStreamAudioDestinationNode -> <audio playsinline>
    // while keeping the capture worklet path isolated and untouched. Automatically falls back to audio.destination if play() fails.
    let elPlayPromise = null;
    if (this.playbackRoute === "play-and-record-el" &&
        typeof audio.createMediaStreamDestination === "function" &&
        typeof document !== "undefined") {
      try {
        const streamDest = audio.createMediaStreamDestination();
        const el = document.createElement("audio");
        el.setAttribute("playsinline", "");
        el.autoplay = true;
        el.srcObject = streamDest.stream;
        this.playDest = streamDest;
        this.audioEl = el;
        this.playbackSink = "audio-element";
        elPlayPromise = Promise.resolve(el.play()).catch(() => {
          if (this.context === audio) this.#fallbackToWebAudio();
        });
      } catch {
        this.#fallbackToWebAudio();
      }
    }

    let resumeTimer;
    try {
      // Both APIs are called directly from the dial, answer, or retry gesture.
      const resumed = Promise.race([
        audio.resume(),
        new Promise((_, reject) => {
          resumeTimer = setTimeout(() => reject(new Error("audioUnavailable")), 5000);
        }),
      ]).finally(() => clearTimeout(resumeTimer));
      const microphone = navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      }).then(stream => {
        if (this.context !== audio) {
          stream.getTracks().forEach(track => track.stop());
          throw new Error("audioUnavailable");
        }
        this.stream = stream;
        return stream;
      });
      const [, stream] = await Promise.all([resumed, microphone, elPlayPromise].filter(Boolean));
      await audio.audioWorklet.addModule(captureUrl.href);
      if (this.context !== audio || !rates.includes(audio.sampleRate) || audio.state !== "running") {
        throw new Error("audioUnavailable");
      }
      this.sampleRate = audio.sampleRate;
      const track = stream.getAudioTracks()[0] ?? null;
      this.track = track;
      this.source = audio.createMediaStreamSource(stream);
      this.capture = new AudioWorkletNode(audio, "simbridge-capture", { outputChannelCount: [1] });
      this.capture.onprocessorerror = () => {
        if (this.context === audio) this.stop("failed");
      };
      track?.addEventListener("ended", () => {
        if (this.context === audio) this.stop("failed");
      });
      let seq = 0;
      this.capture.port.onmessage = ({ data }) => {
        if (this.context !== audio || audio.state !== "running") return;
        const frame = extractCapturedFrame(data);
        if (!frame) return;
        this.generatedFrames++;
        if (frame.nonZero) this.nonZeroFrames++;
        send(encodeAudio(frame.samples, audio.sampleRate, seq++, this.muted));
      };
      // Capture branch kept strictly identical to verified Phase 1.
      this.source.connect(this.capture).connect(audio.destination);
      this.state = "ready";
    } catch (error) {
      const denied = error.name === "NotAllowedError" || error.name === "SecurityError";
      if (this.context === audio) this.stop(denied ? "denied" : "failed");
      throw new Error(denied ? "micDenied" : "audioUnavailable");
    } finally {
      clearTimeout(resumeTimer);
    }
  }

  #fallbackToWebAudio() {
    if (this.audioEl) {
      try { this.audioEl.pause(); this.audioEl.srcObject = null; } catch { /* ignore */ }
    }
    this.audioEl = null;
    this.playDest = null;
    this.playbackSink = "webaudio-destination";
  }

  async selectOutput() {
    if (!this.canSelectOutput || !this.context) return false;
    const device = await navigator.mediaDevices.selectAudioOutput();
    if (!device?.deviceId || !this.context) return false;
    await this.context.setSinkId(device.deviceId);
    return true;
  }

  get status() {
    if (this.state === "ready" && this.context?.state !== "running") return "paused";
    return this.state;
  }

  get audioSessionType() {
    return globalThis.navigator?.audioSession?.type ?? "unsupported";
  }

  get diagnostics() {
    return {
      status: this.status,
      contextState: this.context?.state ?? "closed",
      sampleRate: this.sampleRate || this.context?.sampleRate || 0,
      trackState: this.track?.readyState ?? "none",
      trackMuted: this.track?.muted ?? false,
      trackEnabled: this.track?.enabled ?? false,
      uplinkMuted: this.muted,
      generatedFrames: this.generatedFrames,
      nonZeroFrames: this.nonZeroFrames,
      audioSessionType: this.audioSessionType,
      playbackSink: this.playbackSink,
      playbackRoute: this.playbackRoute,
    };
  }

  play(frame) {
    const audio = this.context;
    if (!frame || audio?.state !== "running") return false;
    const now = audio.currentTime;
    if (this.lastSeq !== null && this.nextFrame + 0.25 > now) {
      const delta = (frame.seq - this.lastSeq) & 0xffff;
      if (delta === 0 || delta >= 0x8000) return false;
    }
    if (this.nextFrame > now + 0.18) return false;
    if (this.nextFrame <= now) this.nextFrame = now + 0.065;
    const buffer = audio.createBuffer(1, frame.output.length, frame.rate);
    buffer.copyToChannel(frame.output, 0);
    const player = audio.createBufferSource();
    player.buffer = buffer;
    const target = this.playDest ?? audio.destination;
    player.connect(target);
    player.onended = () => player.disconnect();
    player.start(this.nextFrame);
    this.nextFrame += buffer.duration;
    this.lastSeq = frame.seq;
    return true;
  }

  stop(state = "idle") {
    const audio = this.context;
    this.context = null;
    this.state = state;
    this.muted = false;
    if (this.capture) this.capture.port.onmessage = null;
    this.capture?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach(track => track.stop());
    this.#fallbackToWebAudio();
    if (audio) audio.close().catch(() => {});
    if (this.#prevAudioSession !== null) {
      applyAudioSession(globalThis.navigator, this.#prevAudioSession || "auto");
      this.#prevAudioSession = null;
    }
    this.capture = this.source = this.stream = this.track = null;
    this.nextFrame = 0;
    this.lastSeq = null;
    this.sampleRate = 0;
    this.generatedFrames = 0;
    this.nonZeroFrames = 0;
  }
}
