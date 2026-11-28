class SimBridgeCapture extends AudioWorkletProcessor {
  frame = new Float32Array(sampleRate / 50);
  offset = 0;
  peak = 0;

  process(inputs) {
    const mono = inputs[0]?.[0];
    if (!mono) return true;
    for (const sample of mono) {
      const mag = sample < 0 ? -sample : sample;
      if (mag > this.peak) this.peak = mag;
      this.frame[this.offset++] = sample;
      if (this.offset === this.frame.length) {
        const samples = this.frame.slice();
        const nonZero = this.peak > 1e-6;
        this.port.postMessage({ samples, nonZero }, [samples.buffer]);
        this.offset = 0;
        this.peak = 0;
      }
    }
    // The output buffer stays silent. Only remote audio is played.
    return true;
  }
}

registerProcessor("simbridge-capture", SimBridgeCapture);
