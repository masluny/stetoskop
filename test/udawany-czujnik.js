// Udaje czujnik_adxl355.py: ten sam strumień, tylko szybciej niż w rzeczywistości. Za pierwszym razem pada w połowie.
const fs = require('fs');
const { zapis } = require('../pudelko/symulator.js');
const znak = process.argv[2];
const pierwszy = !fs.existsSync(znak);
if (pierwszy) fs.writeFileSync(znak, '');
let t = 100,
  nr = 0,
  z = null,
  i = 0;
function porcja() {
  if (!z || i + 16 > z.K[0].length) {
    z = zapis(300 + nr++, 8192, 125, { ruch: 3 });
    i = 0;
    if (pierwszy && nr > 3) {
      process.stderr.write('udawana awaria\n');
      process.exit(3);
    }
  }
  const b = Buffer.alloc(15 + 12 * 16);
  b[0] = 0x50;
  b[1] = 16;
  b.writeFloatLE(19.25, 3);
  b.writeDoubleLE((t += 16 / 126.1), 7);
  for (let k = 0; k < 16; k++, i++)
    for (let o = 0; o < 3; o++) b.writeInt32LE(Math.round(z.K[o][i] / 3.9), 15 + 12 * k + 4 * o);
  return b;
}
(function pisz() {
  let wolne = true;
  for (let k = 0; k < 64 && wolne; k++) wolne = process.stdout.write(porcja());
  if (wolne) setTimeout(pisz, 1);
  else process.stdout.once('drain', pisz);
})();
process.stdout.on('error', () => process.exit(0));
