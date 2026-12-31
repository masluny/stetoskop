#!/bin/sh
# Całe strojenie wyszukiwania w cudzych modelach, od danych solvera prawdy do poziomów przedziałów. Ok. 5 minut na 5 rdzeniach.
# Dane: prawda/generuj_nowe.py kal|kal-magnes. Części testowe nie są tu ani czytane, ani liczone.
set -e
cd "$(dirname "$0")/.."
for r in blacha belka; do node badania/dopasuj-obcy.js $r zapisz | tail -1; done
for c in wspornik plyta panel ceownik rama; do node badania/ocena-obcy.js kal $c 1000 & [ "$c" = ceownik ] && wait; done; wait
for c in wspornik plyta panel ceownik rama; do node badania/ocena-magnes.js kal-magnes $c pary & [ "$c" = ceownik ] && wait; done; wait
for r in bryla blacha belka; do node badania/dopasuj-magnes.js $r zapisz | tail -1; done
node badania/kalibruj-obcy.js
for c in wspornik plyta panel ceownik rama; do node badania/ocena-magnes.js kal-magnes $c zapisz | grep -A3 razem; done
node badania/kalibruj-obcy.js
