import qrcode from "./vendor/qrcode.mjs";

export function drawAnswer(canvas, value) {
  if (value.length > 1400) return false;
  const image = qrcode(0, "L");
  image.addData(value, "Byte");
  image.make();
  const cell = 6;
  const quiet = 4;
  const size = image.getModuleCount();
  canvas.width = canvas.height = (size + quiet * 2) * cell;
  const graphics = canvas.getContext("2d");
  graphics.fillStyle = "#fff";
  graphics.fillRect(0, 0, canvas.width, canvas.height);
  graphics.fillStyle = "#000";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (image.isDark(row, col)) graphics.fillRect((col + quiet) * cell, (row + quiet) * cell, cell, cell);
    }
  }
  return true;
}

export class OfferCamera {
  #stream;
  #timer;
  #attempt = 0;

  constructor(video) {
    this.video = video;
  }

  async start(onCode, onError) {
    this.stop();
    const attempt = this.#attempt;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: "environment" } },
      });
      if (attempt !== this.#attempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.#stream = stream;
      this.video.srcObject = stream;
      await this.video.play();
      await import("./vendor/jsQR.js");
      if (attempt !== this.#attempt) return;
      const canvas = document.createElement("canvas");
      const graphics = canvas.getContext("2d", { willReadFrequently: true });
      const check = () => {
        if (attempt !== this.#attempt) return;
        if (this.video.readyState >= 2 && this.video.videoWidth && this.video.videoHeight) {
          const scale = Math.min(1, 960 / Math.max(this.video.videoWidth, this.video.videoHeight));
          const width = Math.round(this.video.videoWidth * scale);
          const height = Math.round(this.video.videoHeight * scale);
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          graphics.drawImage(this.video, 0, 0, canvas.width, canvas.height);
          const frame = graphics.getImageData(0, 0, canvas.width, canvas.height);
          const code = globalThis.jsQR(frame.data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data;
          if (/^sbw1[gu]:/.test(code ?? "")) {
            this.stop();
            onCode(code);
            return;
          }
        }
        this.#timer = setTimeout(check, 125);
      };
      stream.getVideoTracks()[0].addEventListener("ended", () => {
        if (attempt === this.#attempt) {
          this.stop();
          onError();
        }
      });
      check();
    } catch {
      if (attempt === this.#attempt) {
        this.stop();
        onError();
      }
    }
  }

  stop() {
    this.#attempt++;
    clearTimeout(this.#timer);
    this.#stream?.getTracks().forEach(track => track.stop());
    this.#stream = null;
    this.video.srcObject = null;
  }
}
