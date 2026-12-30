# Historia testów

Każdy zestaw był otwierany raz. Po każdej zmianie metody powstawał nowy, z innych ziaren. Szczegóły i godziny: `PROGI.md`.

## test: pierwszy
| | Łopatka | Tarcza | Most |
|---|---|---|---|
| Fałszywe alarmy (próg ≤ 2%) | 0,20% | 0,10% | 0,95% |
| Pęknięcie wykrywane w 90% przypadków (≤ 3 mm, ≤ 10 mm, ≤ 35%) | 1,6 mm | wykryte wszystkie 87 od 3,0 mm | 27% wysokości |
| Typ trafiony (≥ 85%, ≥ 85%, ≥ 80%) | 99% (153/154) | 100% (145/145) | 91% (106/116) |
| Prawda w obszarze 90% (80–97%) | 92% (94/102) | 91% (116/127) | 97% (112/116) |
| Mediana błędu miejsca pęknięcia (≤ 5 mm, ≤ 15°, ≤ 2 m) | 1,4 mm | 65° **nie spełnia**; 2° bez rozróżniania stron przeciwnych | 0,4 m bez rozróżniania końców |
| Wielkość w przedziale 90% (80–97%) | 90% (138/154); same pęknięcia 94% (60/64) | 81% (117/145); same pęknięcia 79% (69/87) | 91% (105/116); same pęknięcia 91% (61/67) |
| Wykryte ze 160 przy 1% fałszywych alarmów: Stetoskop / Mahalanobis / zwykły próg | 156 / 156 / 131 | 146 / 146 / 148 | 117 / 103 / 55 |

Losował temperatury bliskie kampanii zdrowej i nie wykrył błędu: przy −15 °C zdrowa tarcza dawała 100% fałszywych alarmów, zdrowy most 62%.

## test2: po poprawce temperatury
| | Łopatka | Tarcza | Most |
|---|---|---|---|
| Fałszywe alarmy (próg ≤ 2%) | 0,30% | 0,00% | 1,10% |
| Pęknięcie wykrywane w 90% przypadków (≤ 3 mm, ≤ 10 mm, ≤ 35%) | 1,6 mm | wykryte wszystkie 78 od 3,1 mm | 29% wysokości |
| Typ trafiony (≥ 85%, ≥ 85%, ≥ 80%) | 100% (156/156) | 100% (146/146) | 92% (98/107) |
| Prawda w obszarze 90% (80–97%) | 88% (84/96) | 95% (120/126) | 95% (102/107) |
| Mediana błędu miejsca pęknięcia (≤ 5 mm, ≤ 15°, ≤ 2 m) | 1,4 mm | 96° **nie spełnia**; 2° bez rozróżniania stron przeciwnych | 0,4 m bez rozróżniania końców |
| Wielkość w przedziale 90% (80–97%) | 92% (143/156); same pęknięcia 98% (61/62) | 82% (119/146); same pęknięcia 76% (59/78) | 96% (103/107); same pęknięcia 95% (55/58) |
| Wykryte ze 160 przy 1% fałszywych alarmów: Stetoskop / Mahalanobis / zwykły próg | 157 / 155 / 133 | 147 / 145 / 144 | 104 / 92 / 43 |

Pokazał, że przedziały dla pęknięć tarczy i ubytków łopatki są za wąskie, choć suma mieściła się w warunku:

| Rodzaj | Prawda w obszarze 90% | Wielkość w przedziale 90% |
|---|---|---|
| Łopatka, pęknięcie | 97% (60/62) | 98% (61/62) |
| Łopatka, ubytek | 71% (24/34) **nie spełnia** | 79% (27/34) **nie spełnia** |
| Łopatka, luz | nie dotyczy | 96% (26/27) |
| Łopatka, wygięcie | nie dotyczy | 88% (29/33) |
| Tarcza, pęknięcie | 92% (72/78) | 76% (59/78) **nie spełnia** |
| Tarcza, ubytek | 100% (48/48) | 85% (41/48) |
| Tarcza, zwichrowanie | nie dotyczy | 95% (19/20) |
| Most, pęknięcie | 91% (53/58) | 95% (55/58) |
| Most, ubytek (poniżej 20 wykryć, poza warunkiem) | 100% (18/18) | 94% (17/18) |
| Most, luz | 100% (31/31) | 100% (31/31) |

## test3: po kalibracji konforemnej przedziałów
| | Łopatka | Tarcza | Most |
|---|---|---|---|
| Fałszywe alarmy (próg ≤ 2%) | 0,35% | 0,00% | 0,65% |
| Pęknięcie wykrywane w 90% przypadków (≤ 3 mm, ≤ 10 mm, ≤ 35%) | 1,6 mm | wykryte wszystkie 75 od 3,1 mm | 25% wysokości |
| Typ trafiony (≥ 85%, ≥ 85%, ≥ 80%) | 100% (151/151) | 100% (149/149) | 86% (102/118) |
| Prawda w obszarze 90% (80–97%) | 91% (81/89) | 88% (111/126) | 96% (113/118) |
| Mediana błędu miejsca pęknięcia (≤ 5 mm, ≤ 15°, ≤ 2 m) | 1,4 mm | 2° bez rozróżniania stron przeciwnych | 0,4 m bez rozróżniania końców |
| Wielkość w przedziale 90% (80–97%) | 95% (143/151); same pęknięcia 89% (47/53) | 92% (137/149); same pęknięcia 84% (63/75) | 89% (105/118); same pęknięcia 93% (57/61) |
| Wykryte ze 160 przy 1% fałszywych alarmów: Stetoskop / Mahalanobis / zwykły próg | 154 / 151 / 127 | 153 / 150 / 149 | 123 / 103 / 44 |

| Rodzaj | Prawda w obszarze 90% | Wielkość w przedziale 90% |
|---|---|---|
| Łopatka, pęknięcie | 96% (51/53) | 89% (47/53) |
| Łopatka, ubytek | 83% (30/36) | 97% (35/36) |
| Łopatka, luz | nie dotyczy | 97% (28/29) |
| Łopatka, wygięcie | nie dotyczy | 100% (33/33) |
| Tarcza, pęknięcie | 88% (66/75) | 84% (63/75) |
| Tarcza, ubytek | 88% (45/51) | 100% (51/51) |
| Tarcza, zwichrowanie | nie dotyczy | 100% (23/23) |
| Most, pęknięcie | 92% (56/61) | 93% (57/61) |
| Most, ubytek (poniżej 20 wykryć, poza warunkiem) | 100% (19/19) | 79% (15/19) **poniżej 80%** |
| Most, luz | 100% (38/38) | 87% (33/38) |
