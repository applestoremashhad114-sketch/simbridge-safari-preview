class SimBridgeCapture extends AudioWorkletProcessor {
  frame = new Float32Array(sampleRate / 50);
  offset = 0;

  process(inputs) {
    const mono = inputs[0]?.[0];
    if (!mono) return true;
    for (const sample of mono) {
      this.frame[this.offset++] = sample;
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame);
        this.offset = 0;
      }
    }
    // The output buffer stays silent. Only remote audio is played.
    return true;
  }
}

registerProcessor("simbridge-capture", SimBridgeCapture);
