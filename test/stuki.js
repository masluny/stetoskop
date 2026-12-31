/* Syntetyczne nagranie stukania w płaskownik na sznurku: prawdziwe tony z dane/plaskownik-prawda.json,
   amplitudy z postaci drgań, zanik stali, szum pokoju, brzęczenie sieci i stuk śrubki. Zapis do WAV. */
const { PI, exp, sin, floor, min, abs } = Math;

// tony: częstotliwości [Hz]; ksztalt(i, x, y): ugięcie w tonie i, w skali 0–1
function nagranie(r, tony, ksztalt, { fs = 48000, ile = 10, szum = 1.5e-3, dT = 0, co = 1.6 } = {}) {
  const x = new Float32Array(floor(fs * (0.6 + ile * co)));
  for (let i = 0; i < x.length; i++)
    x[i] = szum * r.n() + 8e-4 * sin((2 * PI * 50 * i) / fs) + 5e-4 * sin((2 * PI * 150 * i) / fs + 1);
  const dr = 1 - 2.5e-4 * dT + 2e-5 * r.n(); // cała sesja: temperatura i zegar
  for (let q = 0; q < ile; q++) {
    const t0 = floor(fs * (0.4 + q * co + 0.15 * r.u()));
    const px = r.u() < 0.5 ? 0.04 * r.u() : 1 - 0.04 * r.u(), // stukamy w końce, raz bliżej jednego, raz drugiego boku
      py = r.u();
    const sila = 0.5 * exp(0.3 * r.n());
    tony.forEach((f0, i) => {
      const f = f0 * dr * (1 + 4e-6 * r.n()),
        w = 2 * PI * f,
        d = 0.6 + 6e-4 * w; // zanik: sznurek i promieniowanie
      const A = (sila * ksztalt(i, px, py) * (0.25 + 0.75 * abs(ksztalt(i, 0.98, 0.3)))) / (1 + (f / 7000) ** 2);
      const kon = min(x.length - t0, floor((fs * 9) / d));
      const ph = 0.2 * r.u();
      for (let n = 0; n < kon; n++)
        x[t0 + n] += 0.12 * A * min(1, n / 15) * exp((-d * n) / fs) * sin((w * n) / fs + ph);
    });
    for (let n = 0; n < fs * 0.003; n++) x[t0 + n] += 0.15 * sila * r.n() * exp(-n / (fs * 0.0006));
  }
  return { x, fs };
}
function wav({ x, fs }, bit = 16, kan = 1) {
  const b = bit / 8,
    B = Buffer.alloc(44 + x.length * b * kan);
  B.write('RIFF', 0);
  B.writeUInt32LE(B.length - 8, 4);
  B.write('WAVEfmt ', 8);
  B.writeUInt32LE(16, 16);
  B.writeUInt16LE(bit === 32 ? 3 : 1, 20);
  B.writeUInt16LE(kan, 22);
  B.writeUInt32LE(fs, 24);
  B.writeUInt32LE(fs * b * kan, 28);
  B.writeUInt16LE(b * kan, 32);
  B.writeUInt16LE(bit, 34);
  B.write('data', 36);
  B.writeUInt32LE(x.length * b * kan, 40);
  for (let i = 0; i < x.length; i++)
    for (let k = 0; k < kan; k++) {
      const v = Math.max(-1, min(1, x[i])),
        o = 44 + (i * kan + k) * b;
      if (bit === 8) B.writeUInt8(Math.round(v * 127) + 128, o);
      else if (bit === 16) B.writeInt16LE(Math.round(v * 32767), o);
      else if (bit === 24) B.writeIntLE(Math.round(v * 8388607), o, 3);
      else B.writeFloatLE(v, o);
    }
  return B;
}
// ugięcie płaskownika w tonie i, w punkcie (px, py) podanym ułamkami długości i szerokości
function ksztalty(B) {
  const X = B.model.X,
    nw = X.length / 3,
    nm = B.nm;
  const [L, W] = [0, 1].map((c) => Math.max(...Array.from({ length: nw }, (_, i) => X[3 * i + c])));
  const max = Array.from({ length: nm }, (_, k) =>
    Math.max(...Array.from({ length: nw }, (_2, i) => Math.hypot(...[0, 1, 2].map((c) => B.U[(3 * i + c) * nm + k])))),
  );
  return (i, px, py) => {
    let w = 0,
      d = Infinity;
    for (let q = 0; q < nw; q++) {
      const r = Math.hypot(X[3 * q] - px * L, X[3 * q + 1] - py * W);
      if (r < d) [w, d] = [q, r];
    }
    const k = i + 6;
    // stukamy z góry, ale śrubka zawsze trochę zsuwa się w bok, więc słychać też drgania w płaszczyźnie
    return (B.U[(3 * w + 2) * nm + k] + 0.12 * B.U[(3 * w + 1) * nm + k]) / max[k];
  };
}
module.exports = { nagranie, wav, ksztalty };
