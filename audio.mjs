const rates = [0, 8000, 16000, 44100, 48000];
const headerSize = 8;
const captureUrl = new URL("./capture.js", import.meta.url);

export function encodeAudio(samples, rate, seq) {
  const code = rates.indexOf(rate);
  if (code <= 0 || samples.length !== rate / 50) throw new Error("audioUnavailable");
  const bytes = new ArrayBuffer(headerSize + samples.length * 2);
  const packet = new DataView(bytes);
  packet.setUint8(0, 0x53);
  packet.setUint8(1, 1);
  packet.setUint8(2, code);
  packet.setUint16(4, seq & 0xffff);
  packet.setUint16(6, samples.length);
  samples.forEach((sample, i) => {
    packet.setInt16(headerSize + 2 * i, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true);
  });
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

export class CallAudio {
  context = null;
  stream = null;
  source = null;
  capture = null;
  nextFrame = 0;
  lastSeq = null;
  state = "idle";

  async start(send) {
    this.stop();
    let audio = new AudioContext();
    if (!rates.includes(audio.sampleRate)) {
      audio.close().catch(() => {});
      audio = new AudioContext({ sampleRate: 48000 });
    }
    this.context = audio;
    this.state = "requesting";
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
      const [, stream] = await Promise.all([resumed, microphone]);
      await audio.audioWorklet.addModule(captureUrl.href);
      if (this.context !== audio || !rates.includes(audio.sampleRate) || audio.state !== "running") {
        throw new Error("audioUnavailable");
      }
      this.source = audio.createMediaStreamSource(stream);
      this.capture = new AudioWorkletNode(audio, "simbridge-capture", { outputChannelCount: [1] });
      this.capture.onprocessorerror = () => {
        if (this.context === audio) this.stop("failed");
      };
      stream.getAudioTracks()[0].addEventListener("ended", () => {
        if (this.context === audio) this.stop("failed");
      });
      let seq = 0;
      this.capture.port.onmessage = ({ data }) => {
        if (this.context === audio && audio.state === "running") send(encodeAudio(data, audio.sampleRate, seq++));
      };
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

  get status() {
    if (this.state === "ready" && this.context?.state !== "running") return "paused";
    return this.state;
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
    player.connect(audio.destination);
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
    if (this.capture) this.capture.port.onmessage = null;
    this.capture?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach(track => track.stop());
    if (audio) audio.close().catch(() => {});
    this.capture = this.source = this.stream = null;
    this.nextFrame = 0;
    this.lastSeq = null;
  }
}
