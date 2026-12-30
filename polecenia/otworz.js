// stetoskop otwórz: uruchamia stronę na tym komputerze i otwiera ją w przeglądarce
const { spawn } = require('child_process');
const { serwer, sluchaj } = require('./serwer.js');

function przegladarka(adres) {
  const [cmd, ...arg] =
    process.platform === 'darwin'
      ? ['open', adres]
      : process.platform === 'win32'
        ? ['cmd', '/c', 'start', '', adres]
        : ['xdg-open', adres];
  const p = spawn(cmd, arg, { stdio: 'ignore', detached: true });
  p.on('error', () => {}); // bez przeglądarki (np. serwer): adres i tak jest wypisany
  p.unref();
}

module.exports = async function otworz(op) {
  const port = op.liczba('port', 8793);
  if (!(port >= 0 && port < 65536)) throw Error('Zły numer portu: ' + port);
  const s = serwer();
  const zajety = await sluchaj(s, port);
  const adres = `http://localhost:${zajety}/`;
  console.log(`Stetoskop działa: ${adres}\nZakończ: Ctrl+C`);
  if (!op.jest('bez-przegladarki')) przegladarka(adres);
  return null; // program działa dalej
};
