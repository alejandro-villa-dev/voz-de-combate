// «Huella de voz»: reconocimiento de órdenes por el sonido de la voz del jugador, sin servicios
// externos ni librerías. Módulo puro (sin APIs del navegador): se prueba con Node.
//
// 1. El audio (16 kHz) se corta en tramas de 25 ms cada 10 ms y cada trama se resume en 20 bandas
//    de frecuencia en escala mel (como oye el oído): es la «huella» de ese instante.
// 2. Un segmentador detecta cuándo alguien empieza y termina de hablar cerca del micrófono.
// 3. En la prueba de voz se guardan 3 huellas de cada orden dicha por el jugador.
// 4. En el juego, cada palabra detectada se compara con esas huellas (DTW: alinea las dos
//    secuencias aunque se digan más rápido o más lento). Si se parece lo suficiente a una orden,
//    y bastante más que a las otras, se ejecuta; si no (TV, ruido, otras palabras), se ignora.

export const SR = 16000;
export const FRAME = 400; // 25 ms
export const HOP = 160; // 10 ms
const NFFT = 512;
export const BANDS = 20;

// ---------- Tramas → huella (log-mel) ----------
const hamming = Float32Array.from({ length: FRAME }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));

const mel = (f) => 2595 * Math.log10(1 + f / 700);
const imel = (m) => 700 * (10 ** (m / 2595) - 1);
const MEL_FILTERS = (() => {
  const lo = mel(100);
  const hi = mel(7000);
  const pts = Array.from({ length: BANDS + 2 }, (_, i) => imel(lo + ((hi - lo) * i) / (BANDS + 1)));
  const bin = pts.map((f) => Math.floor(((NFFT + 1) * f) / SR));
  return Array.from({ length: BANDS }, (_, b) => {
    const w = new Float32Array(NFFT / 2 + 1);
    for (let k = bin[b]; k < bin[b + 1]; k++) w[k] = (k - bin[b]) / Math.max(1, bin[b + 1] - bin[b]);
    for (let k = bin[b + 1]; k < bin[b + 2]; k++) w[k] = (bin[b + 2] - k) / Math.max(1, bin[b + 2] - bin[b + 1]);
    return w;
  });
})();

/** FFT real (radix 2, en el lugar). Devuelve la potencia de cada bin 0..N/2. */
function powerSpectrum(frame) {
  const re = new Float32Array(NFFT);
  const im = new Float32Array(NFFT);
  for (let i = 0; i < FRAME; i++) re[i] = frame[i] * hamming[i];
  for (let i = 1, j = 0; i < NFFT; i++) {
    let bit = NFFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= NFFT; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < NFFT; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(ang * k);
        const s = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * c - im[b] * s;
        const ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
  const p = new Float32Array(NFFT / 2 + 1);
  for (let k = 0; k <= NFFT / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
  return p;
}

/** Energía de la trama en dB (volumen). */
export function frameDb(frame) {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return 10 * Math.log10(s / frame.length + 1e-10);
}

/**
 * Huella de una trama: 20 bandas log-mel, con la media restada (así gritar o hablar bajito
 * da casi la misma huella: importa la forma del sonido, no el volumen).
 */
export function frameFeatures(frame) {
  const p = powerSpectrum(frame);
  const f = new Float32Array(BANDS);
  let mean = 0;
  for (let b = 0; b < BANDS; b++) {
    let e = 0;
    const w = MEL_FILTERS[b];
    for (let k = 0; k < w.length; k++) if (w[k]) e += w[k] * p[k];
    f[b] = Math.log(e + 1e-8);
    mean += f[b];
  }
  mean /= BANDS;
  for (let b = 0; b < BANDS; b++) f[b] -= mean;
  return f;
}

// ---------- Comparación (DTW) ----------
function frameDist(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

/**
 * Distancia DTW normalizada entre dos secuencias de huellas.
 * Con openEnd, «a» puede ser el comienzo de «b» (palabra aún sin terminar): permite decidir antes.
 */
export function dtw(a, b, { openEnd = false } = {}) {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return Infinity;
  let prev = new Float32Array(m + 1).fill(Infinity);
  let cur = new Float32Array(m + 1).fill(Infinity);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    cur.fill(Infinity);
    for (let j = 1; j <= m; j++) {
      const c = frameDist(a[i - 1], b[j - 1]);
      cur[j] = c + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    [prev, cur] = [cur, prev];
  }
  if (!openEnd) return prev[m] / (n + m);
  let best = Infinity;
  for (let j = Math.max(1, Math.floor(n * 0.5)); j <= m; j++) best = Math.min(best, prev[j] / (n + j));
  return best;
}

// ---------- Segmentador: ¿cuándo habla alguien cerca del micrófono? ----------
export const SEG_DEFAULTS = {
  startDb: 9, // sobre el ruido de fondo para empezar
  stopDb: 5, // bajo esto (sobre el fondo) cuenta como silencio
  startFrames: 3, // 30 ms seguidos para empezar
  stopFrames: 18, // 180 ms de silencio para terminar (la «z» o la «qu» de «izquierda» no la cortan)
  preroll: 8, // 80 ms antes del inicio (no perder la «p» de «pium»)
  maxFrames: 120, // 1,2 s máximo por palabra
  minFrames: 12, // menos de 120 ms no es una palabra
  nearDb: 11, // con la voz calibrada: ignora lo que llegue >11 dB bajo tu voz (TV, voces lejanas)
  dropDb: 10, // la palabra termina cuando la voz cae 10 dB bajo su máximo (aunque la TV siga)
  trimDb: 12, // la huella se recorta a las tramas a menos de 12 dB del máximo (sin bordes de fondo)
};

export class Segmenter {
  constructor(opts = {}) {
    this.cfg = { ...SEG_DEFAULTS, ...opts };
    this.noiseDb = -60;
    this.voiceDb = null; // volumen típico de la voz del jugador (se calibra)
    this.frames = 0;
    this.ring = []; // preroll
    this.active = null;
    this.loudRun = 0;
  }

  /** Umbral para empezar a escuchar (sobre el fondo y, si está calibrada, cerca de tu voz). */
  startThreshold() {
    const byNoise = this.noiseDb + this.cfg.startDb;
    return this.voiceDb == null ? byNoise : Math.max(byNoise, this.voiceDb - this.cfg.nearDb);
  }

  /**
   * Procesa una trama. Devuelve { type: 'start'|'frame'|'end', ... } o null.
   * @param {number} db energía de la trama
   * @param {Float32Array} feat huella de la trama
   */
  push(db, feat) {
    this.frames++;
    const warm = this.frames < 30;
    const item = { db, feat };
    if (!this.active) {
      const loud = !warm && db > this.startThreshold();
      this.loudRun = loud ? this.loudRun + 1 : 0;
      if (!loud) this.noiseDb += (db - this.noiseDb) * (warm ? 0.2 : 0.03);
      this.ring.push(item);
      if (this.ring.length > this.cfg.preroll + this.cfg.startFrames) this.ring.shift();
      if (this.loudRun >= this.cfg.startFrames) {
        this.active = { items: [...this.ring], quiet: 0, peak: db, lastLoud: this.ring.length };
        this.ring = [];
        this.loudRun = 0;
        return { type: 'start' };
      }
      return null;
    }
    const s = this.active;
    s.items.push(item);
    s.peak = Math.max(s.peak, db);
    const quietThr = Math.max(this.noiseDb + this.cfg.stopDb, s.peak - this.cfg.dropDb);
    if (db < quietThr) s.quiet++;
    else {
      s.lastLoud = s.items.length;
      // Solo la voz fuerte (cerca del máximo) reinicia la cuenta de silencio; un golpe suelto de
      // la TV o de fondo apenas la descuenta, así la palabra termina aunque la película siga.
      s.quiet = db >= s.peak - this.cfg.dropDb / 2 ? 0 : Math.max(0, s.quiet - 2);
    }
    if (s.quiet >= this.cfg.stopFrames || s.items.length >= this.cfg.maxFrames) {
      this.active = null;
      const items = trim(s.items.slice(0, Math.min(s.items.length, s.lastLoud + 3)), s.peak - this.cfg.trimDb);
      if (items.length < this.cfg.minFrames) return { type: 'end', segment: null };
      return { type: 'end', segment: { feats: items.map((x) => x.feat), peakDb: s.peak, frames: items.length } };
    }
    return { type: 'frame', feats: trim(s.items, s.peak - this.cfg.trimDb).map((x) => x.feat) };
  }
}

/** Recorta los bordes de una palabra: solo desde la primera hasta la última trama con voz clara. */
function trim(items, minDb) {
  let a = 0;
  let b = items.length - 1;
  while (a < b && items[a].db < minDb) a++;
  while (b > a && items[b].db < minDb) b--;
  return items.slice(Math.max(0, a - 1), b + 2);
}

// ---------- Modelo: huellas por orden ----------
export const MODEL_DEFAULTS = {
  acceptFactor: 2.6, // acepta hasta 2,6× la distancia típica entre tus propias repeticiones
  minAccept: 2.8, // piso del umbral (con muestras casi idénticas)
  maxAccept: 3.2, // techo: muestras muy distintas entre sí no deben volver la orden «cualquier cosa»
  margin: 1.2, // la mejor orden debe ganarle por un 20 % a la segunda (y a lo que no es orden)
  earlyFrac: 0.6, // decide mientras hablas si ya se oyó el 60 % de la palabra…
  earlyFactor: 2.4, // …y se parece bastante
  earlyMargin: 1.3, // …y con más ventaja (es una decisión anticipada)
};

export class KeywordModel {
  constructor(opts = {}) {
    this.cfg = { ...MODEL_DEFAULTS, ...opts };
    this.templates = {}; // cmd → [feats[]]
    this.reject = []; // huellas de cosas que NO son órdenes (ruido, TV)
    this.spreadCache = {};
  }

  add(cmd, feats) {
    (this.templates[cmd] ??= []).push(feats);
    if (this.templates[cmd].length > 5) this.templates[cmd].shift();
    delete this.spreadCache[cmd];
  }

  /** Reemplaza todas las muestras de una orden (reentrenamiento). */
  set(cmd, list) {
    this.templates[cmd] = list.slice(-5);
    delete this.spreadCache[cmd];
  }

  addReject(feats) {
    this.reject.push(feats);
    if (this.reject.length > 8) this.reject.shift();
  }

  count(cmd) {
    return this.templates[cmd]?.length ?? 0;
  }

  commands() {
    return Object.keys(this.templates).filter((c) => this.count(c) > 0);
  }

  /** Distancia típica entre las repeticiones de una orden (cuánto varía tu forma de decirla). */
  spread(cmd) {
    if (this.spreadCache[cmd] != null) return this.spreadCache[cmd];
    const t = this.templates[cmd] ?? [];
    if (t.length < 2) return this.cfg.minAccept / this.cfg.acceptFactor;
    let s = 0;
    let n = 0;
    for (let i = 0; i < t.length; i++) {
      for (let j = i + 1; j < t.length; j++) {
        s += dtw(t[i], t[j]);
        n++;
      }
    }
    this.spreadCache[cmd] = s / n;
    return s / n;
  }

  /**
   * ¿Qué orden es? Devuelve { cmd, dist, margin } o { cmd: null, ... } si no se parece a ninguna.
   * @param {Float32Array[]} feats
   * @param {boolean} [partial] palabra aún sin terminar (decisión temprana)
   */
  classify(feats, partial = false) {
    const scores = [];
    for (const cmd of this.commands()) {
      const t = this.templates[cmd];
      const avgLen = t.reduce((s, x) => s + x.length, 0) / t.length;
      if (partial && feats.length < avgLen * this.cfg.earlyFrac) continue;
      const best = Math.min(...t.map((x) => dtw(feats, x, { openEnd: partial })));
      scores.push({ cmd, dist: best, spread: this.spread(cmd) });
    }
    if (!scores.length) return { cmd: null, dist: Infinity, margin: 0 };
    scores.sort((a, b) => a.dist - b.dist);
    const top = scores[0];
    // El rival es la mejor palabra de OTRA orden («pium» y «fuego» disparan igual: no compiten)
    const orderOf = (k) => k.split('.')[0];
    const second = scores.find((s) => orderOf(s.cmd) !== orderOf(top.cmd))?.dist ?? Infinity;
    const rejectDist = this.reject.length ? Math.min(...this.reject.map((x) => dtw(feats, x, { openEnd: partial }))) : Infinity;
    const rival = Math.min(second, rejectDist);
    const margin = rival / top.dist;
    const factor = partial ? this.cfg.earlyFactor : this.cfg.acceptFactor;
    const need = partial ? this.cfg.earlyMargin : this.cfg.margin;
    const floor = this.cfg.minAccept * (partial ? 0.95 : 1);
    const accept = Math.max(floor, Math.min(top.spread * factor, this.cfg.maxAccept));
    const ok = top.dist <= accept && margin >= need;
    return { cmd: ok ? top.cmd : null, best: top.cmd, dist: top.dist, accept, margin };
  }

  /** ¿Las muestras de una orden son coherentes entre sí? (descarta muestras con TV o ruido) */
  consistentSet(cands, k = 3) {
    if (cands.length < k) return null;
    let best = null;
    const idx = [...cands.keys()];
    const combos = (arr, r, start = 0, acc = []) =>
      acc.length === r ? [acc] : arr.slice(start).flatMap((v, i) => combos(arr, r, start + i + 1, [...acc, v]));
    for (const c of combos(idx, k)) {
      let worst = 0;
      for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) worst = Math.max(worst, dtw(cands[c[i]], cands[c[j]]));
      if (!best || worst < best.worst) best = { set: c.map((i) => cands[i]), worst };
    }
    return best;
  }

  toJSON() {
    const pack = (feats) => feats.map((f) => Array.from(f, (v) => Math.round(v * 20) / 20)); // 0,05 basta
    return {
      v: 1,
      templates: Object.fromEntries(Object.entries(this.templates).map(([c, t]) => [c, t.map(pack)])),
      reject: this.reject.map(pack),
    };
  }

  static fromJSON(o, opts) {
    const m = new KeywordModel(opts);
    if (!o || o.v !== 1) return m;
    const unpack = (feats) => feats.map((f) => Float32Array.from(f));
    for (const [c, t] of Object.entries(o.templates ?? {})) m.templates[c] = t.map(unpack);
    m.reject = (o.reject ?? []).map(unpack);
    return m;
  }
}

/** Convierte audio (Float32 a 16 kHz) en eventos del segmentador, trama a trama. */
export function* framesOf(samples) {
  for (let i = 0; i + FRAME <= samples.length; i += HOP) {
    const fr = samples.subarray(i, i + FRAME);
    yield { db: frameDb(fr), feat: frameFeatures(fr) };
  }
}
