/* Udawany most dla prób bez sprzętu: drgania modalne od losowego ruchu i wiatru, szum ADXL355 (22,5 µg/√Hz),
   zaokrąglenie do 3,9 µg, silnik buczący na stałej częstotliwości i zegar czujnika, który myli się o ponad 1% i pływa z temperaturą. */
const P = require('../silnik/pomiar.js');
const { PI, sqrt, exp, cos, sin, round } = Math;

const MOST = {
  f: [2.31, 3.42, 4.87, 6.95, 8.61, 11.4, 14.2],
  ksi: [0.012, 0.01, 0.011, 0.013, 0.012, 0.015, 0.014],
  moc: [28, 20, 34, 26, 22, 30, 24], // µg skutecznie, w spokojną noc
  os: [
    [0.1, 0.25, 1],
    [0.05, 1, 0.3],
    [0.15, 0.2, 1],
    [0.1, 0.8, 0.6],
    [0.1, 0.3, 1],
    [0.3, 1, 0.4],
    [0.2, 0.3, 1],
  ],
  alfa: [-5e-4, -4e-4, -6e-4, -5e-4, -5.5e-4, -4.5e-4, -5e-4], // zmiana log f na stopień
};
/* zapis n próbek; stan: { T, ruch (mnożnik drgań), zmiana: [przesunięcia log f], zegar (ułamek błędu) } */
function zapis(
  ziarno,
  n,
  hz,
  { T = 10, ruch = 1, zmiana = null, zegar = 0, silnik = 24.3, most = MOST, szum = 22.5 } = {},
) {
  const r = P.losowe(ziarno);
  const fs = hz * (1 + zegar);
  const K = [0, 1, 2].map(() => new Float64Array(n));
  most.f.forEach((f0, m) => {
    const f = f0 * exp(most.alfa[m] * (T - 10) + (zmiana ? zmiana[m] : 0));
    const w = (2 * PI * f) / fs,
      z = most.ksi[m];
    const a = exp(-z * w),
      wd = w * sqrt(1 - z * z);
    const c1 = 2 * a * cos(wd),
      c2 = -a * a;
    // przemieszczenie to proces AR(2), a czujnik widzi przyspieszenie: drugą różnicę, przeskalowaną do żądanej wielkości
    const D = new Float64Array(n);
    let y1 = 0,
      y2 = 0,
      a1 = 0,
      a2 = 0,
      e = 0;
    const rozbieg = Math.min(20000, Math.ceil(6 / (z * w)));
    for (let i = -rozbieg; i < n; i++) {
      const y = c1 * y1 + c2 * y2 + r.n();
      y2 = y1;
      y1 = y;
      const q = y - 2 * a1 + a2;
      a2 = a1;
      a1 = y;
      if (i >= 0) {
        D[i] = q;
        e += q * q;
      }
    }
    const s = (most.moc[m] * ruch) / sqrt(e / n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) K[k][i] += s * most.os[m][k] * D[i];
  });
  const sz = szum * sqrt(fs / 2) * 0.72; // filtr czujnika przepuszcza część pasma
  const fi = 2 * PI * r.u();
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const x = K[k][i] + sz * r.n() + 14 * sin((2 * PI * silnik * i) / fs + fi + k) + (k === 2 ? 1e6 : 0);
      K[k][i] = round(x / 3.9) * 3.9;
    }
  return { K, fs };
}
module.exports = { zapis, MOST };
