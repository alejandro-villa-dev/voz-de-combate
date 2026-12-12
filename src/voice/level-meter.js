// Medidor de niveles para el diagnóstico de la prueba de voz: ruido de fondo y pico de la voz.
// Módulo puro: recibe el volumen (RMS) de cada instante con su hora.

export class LevelMeter {
  constructor({ blockMs = 250, blocks = 20 } = {}) {
    this.blockMs = blockMs;
    this.blocks = blocks;
    this.means = [];
    this.sum = 0;
    this.n = 0;
    this.blockStart = null;
    this.floor = 0;
    this.peak = 0;
    this.lastT = null;
  }

  /**
   * Fondo: volumen medio de cada ¼ s y, de los últimos 5 s, la mediana. Así es «lo que suena
   * la mayor parte del tiempo»: con una película hablando, el fondo es la película (no sus
   * pausas); las órdenes del jugador son cortas y no lo inflan. Pico: sube al instante y se
   * apaga en ~1 s.
   */
  push(rms, t) {
    if (this.blockStart == null) this.blockStart = t;
    const dt = this.lastT == null ? 0 : t - this.lastT;
    this.lastT = t;
    this.peak = Math.max(rms, this.peak * Math.exp(-dt / 400));
    this.sum += rms * rms;
    this.n++;
    if (t - this.blockStart >= this.blockMs) {
      this.means.push(Math.sqrt(this.sum / this.n));
      if (this.means.length > this.blocks) this.means.shift();
      const sorted = [...this.means].sort((a, b) => a - b);
      this.floor = sorted[Math.floor((sorted.length - 1) / 2)];
      this.sum = 0;
      this.n = 0;
      this.blockStart = t;
    }
  }

  levels() {
    return { floor: this.floor, peak: this.peak };
  }
}
