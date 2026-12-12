// AudioWorklet de la huella de voz: recibe el micrófono a la frecuencia del equipo (44,1 o 48 kHz),
// lo baja a 16 kHz promediando (filtro paso bajo simple) y lo envía en trozos de 20 ms.
// Corre en el hilo de audio, así el juego no se traba.

class Down16k extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;
    this.acc = 0;
    this.n = 0;
    this.out = new Float32Array(320);
    this.k = 0;
  }

  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i];
      this.n++;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        this.out[this.k++] = this.acc / this.n;
        this.acc = 0;
        this.n = 0;
        if (this.k === this.out.length) {
          this.port.postMessage(this.out.slice());
          this.k = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('vdc-down16k', Down16k);
