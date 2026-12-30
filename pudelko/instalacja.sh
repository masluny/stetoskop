#!/usr/bin/env bash
# Instalacja pudełka na Raspberry Pi OS (Bookworm lub nowszy). Uruchom jako zwykły użytkownik: bash instalacja.sh stetoskop-3.0.0.tgz
set -euo pipefail

paczka="${1:-}"
[ -f "$paczka" ] || { echo "Podaj plik paczki, np. bash instalacja.sh stetoskop-3.0.0.tgz"; exit 1; }
[ "$(id -u)" -ne 0 ] || { echo "Uruchom bez sudo. O hasło zapytam, gdy będzie potrzebne."; exit 1; }
paczka="$(readlink -f "$paczka")"
katalog="$HOME/stetoskop"

echo "1/5 Pakiety systemowe"
sudo apt-get update -qq
sudo apt-get install -y -qq nodejs npm python3-spidev
wersja="$(node -p 'process.versions.node.split(".")[0]')"
[ "$wersja" -ge 18 ] || { echo "Potrzebny jest Node.js 18 albo nowszy, a jest $wersja."; exit 1; }

echo "2/5 Magistrala SPI"
sudo raspi-config nonint do_spi 0
sudo usermod -aG spi "$USER"

echo "3/5 Program"
mkdir -p "$katalog"
cd "$katalog"
[ -f package.json ] || echo '{"name":"moje-pudelko","version":"1.0.0","private":true}' > package.json
npm install --no-audit --no-fund "$paczka"
program="$katalog/node_modules/.bin/stetoskop"
[ -f pudelko.json ] || "$program" pudelko przygotuj --konfig pudelko.json

echo "4/5 Usługa"
sudo tee /etc/systemd/system/stetoskop.service > /dev/null <<JEDNOSTKA
[Unit]
Description=Stetoskop: czujnik drgań
After=network-online.target time-sync.target
Wants=network-online.target

[Service]
User=$USER
SupplementaryGroups=spi
WorkingDirectory=$katalog
ExecStart=$program pudelko start --konfig $katalog/pudelko.json
Restart=always
RestartSec=10
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
JEDNOSTKA
sudo systemctl daemon-reload

echo "5/5 Czujnik"
czujnik="$katalog/node_modules/stetoskop/pudelko/czujnik_adxl355.py"
if [ ! -e /dev/spidev0.0 ]; then
  echo "SPI ruszy dopiero po restarcie. Zrób: sudo systemctl enable stetoskop && sudo reboot"
  exit 0
fi
if sg spi -c "python3 '$czujnik' --sprawdz"; then
  sudo systemctl enable --now stetoskop
  echo "Gotowe. Stan: http://localhost:8794   Dziennik: journalctl -u stetoskop -f"
else
  echo "Czujnik nie odpowiada. Sprawdź przewody (tabela w CZYTAJ.md) i uruchom ten skrypt jeszcze raz."
  exit 1
fi
