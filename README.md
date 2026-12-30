# Stetoskop

Wykrywa uszkodzenia konstrukcji ze zmian częstotliwości drgań: co się stało, gdzie, jak duże to jest i na ile jest tego pewny. Gdy z samych tonów nie da się wskazać miejsca, mówi to wprost i dobiera pomiar, który to rozstrzygnie.

**To prototyp badawczy. Nie służy do decyzji o bezpieczeństwie samolotu, samochodu ani budowli i nie spełnia żadnej normy badań.**

## Uruchomienie
Potrzebny jest Node.js 18 albo nowszy. Nic więcej się nie instaluje i wszystko działa bez internetu.
```
npm pack                                # tworzy stetoskop-3.0.0.tgz
npm install -g ./stetoskop-3.0.0.tgz    # polecenie „stetoskop” w całym systemie
stetoskop otwórz                        # strona w przeglądarce
```
Bez instalacji, prosto z tego katalogu: `node stetoskop.js otwórz`.

| Polecenie | Co robi |
|---|---|
| `stetoskop otwórz` | uruchamia stronę na tym komputerze |
| `stetoskop monitor pomiary.csv --zdrowe-do 2024-05-01` | czy tony zmieniły się bardziej, niż tłumaczy to pogoda |
| `stetoskop model część.bdf część.op2 --pomiary tony.csv` | co, gdzie i jak duże jest uszkodzenie w części policzonej w innym programie |
| `stetoskop pudełko próba` | czujnik na Raspberry Pi, próba bez sprzętu; instalacja: [`pudelko/CZYTAJ.md`](pudelko/CZYTAJ.md) |

Kod wyjścia: 0 bez zmian, 2 wykryto zmianę, 1 błąd. `--json` daje wynik do odczytania w Pythonie albo MATLAB-ie.

### Własny model
| Program | Model | Drgania | Sprawdzone na |
|---|---|---|---|
| Nastran (MSC, NX, MYSTRAN) | BDF | OP2 albo F06 | plikach z MSC Nastrana i MYSTRANA |
| Ansys | CDB (`CDWRITE,DB`) | RST | jednej prawdziwej parze z Ansysa |
| CalculiX | INP | FRD | 6 modelach z CalculiX-a |

Tylko elementy bryłowe (czworościany, kostki, graniastosłupy, ostrosłupy) i materiały izotropowe. Powłok i belek program jeszcze nie czyta. Najlepiej policzyć 15–25 tonów. Program najpierw sprawdza, czy pliki do siebie pasują: z kształtu drgań odtwarza energię i porównuje częstotliwości.

`tony.csv`, po wierszu na sesję pomiarową:
```
stan;temperatura;ton 1;ton 2;ton 3;ton 4
zdrowy;20,1;812,41;1240,08;1533,90;2210,55
teraz;22,4;811,02;1239,77;1531,20;2209,81
```

## Co jest na stronie
- **Badanie**: łopatka sprężarki, tarcza hamulcowa, wiadukt. Ukrywasz uszkodzenie, program zna tylko tony i sam wybiera następny pomiar.
- **Most Z24**: prawdziwe pomiary mostu niszczonego etapami w 1998 roku.
- **Monitoring**: 15 miesięcy prawdziwego mostu KW51 albo Twój plik CSV.
- **Własny model**: Twoja część z Ansysa, Nastrana albo CalculiX-a.
- **Twój przedmiot**: stukanie w kubek do mikrofonu, przed przyklejeniem plasteliny i po nim.
- **Wyniki**: skuteczność, porównanie z prostszymi metodami, ograniczenia.

## Układ projektu
| Katalog | Co zawiera |
|---|---|
| `silnik/` | obliczenia bez interfejsu: solver powłok, elementy bryłowe, odczyt cudzych plików, model uszkodzeń, wnioskowanie, monitoring, analiza dźwięku i drgań. Działa w przeglądarce i w Node |
| `strona/` | interfejs, scena 3D (WebGL2), wątek obliczeniowy, dane strony |
| `polecenia/` | wiersz poleceń i mały serwer strony |
| `pudelko/` | czujnik na Raspberry Pi: sterownik, usługa, strona stanu, instalator |
| `prawda/` | niezależny solver bryłowy w Pythonie i generator danych |
| `badania/` | kalibracja, zamknięte testy, KW51, Z24, raport |
| `dane/` | zestawy, wyniki, prawdziwe pomiary, modele z obcych solwerów |
| `docs/` | `METODA.md` jak to działa, `HISTORIA.md` wszystkie testy po kolei |
| `narzedzia/` | CalculiX i MYSTRAN do testów; pobiera je `pobierz.py` |
| `PROGI.md` | warunki zapisane przed każdym testem, z aneksami |

Do paczki trafiają tylko `silnik/`, `strona/`, `polecenia/` i `pudelko/`.

## Testy
```
npm test             # wszystkie, 4 naraz
npm run test:szybkie # bez najwolniejszych
```
Solver bryłowy wymaga Pythona z numpy i scipy (zmienna `PYTHON`). Bez niego ten jeden test jest pomijany.

<!--w-->
## Wyniki
Uszkodzenia policzone modelem bryłowym, nieużywanym do wnioskowania. Warunki i progi zapisane przed testem: `PROGI.md`. Wcześniejsze testy i poprawki: `docs/HISTORIA.md`.

### Najnowszy zamknięty test (test3)
| | Łopatka | Tarcza | Most |
|---|---|---|---|
| Fałszywe alarmy (próg ≤ 2%) | 0,35% | 0,00% | 0,65% |
| Pęknięcie wykrywane w 90% przypadków (≤ 3 mm, ≤ 10 mm, ≤ 35%) | 1,6 mm | wykryte wszystkie 75 od 3,1 mm | 25% wysokości |
| Typ trafiony (≥ 85%, ≥ 85%, ≥ 80%) | 100% (151/151) | 100% (149/149) | 86% (102/118) |
| Prawda w obszarze 90% (80–97%) | 91% (81/89) | 88% (111/126) | 96% (113/118) |
| Mediana błędu miejsca pęknięcia (≤ 5 mm, ≤ 15°, ≤ 2 m) | 1,4 mm | 2° bez rozróżniania stron przeciwnych | 0,4 m bez rozróżniania końców |
| Wielkość w przedziale 90% (80–97%) | 95% (143/151); same pęknięcia 89% (47/53) | 92% (137/149); same pęknięcia 84% (63/75) | 89% (105/118); same pęknięcia 93% (57/61) |
| Wykryte ze 160 przy 1% fałszywych alarmów: Stetoskop / Mahalanobis / zwykły próg | 154 / 151 / 127 | 153 / 150 / 149 | 123 / 103 / 44 |

Osobno dla każdego rodzaju:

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

Jeden dodatkowy pomiar wybrany przez program (most, prawda bryłowa): właściwy koniec mostu w 60 z 64 przypadków (wcześniej: rzut monetą), pewnie, ale błędnie: 1; mediana błędu miejsca 8,1 → 0,5 m.

Pęknięcie w łopatce wykrywane w 90% przypadków przy pomiarze 3 razy gorszym: 2,3 mm, 10 razy gorszym: 4,0 mm. Łopatka odbiegająca od rysunku (grubość do ±4–5%, skręt ±2°): wykryte 36 z 36 pęknięć, mediana błędu 1,4 mm.

### Cudzy model (Nastran, CalculiX)
Trzy części, których program nie widział: korbowód, dźwignia i wał. Model dostał z MYSTRANA i CalculiX-a, a uszkodzenia policzył osobny solver dla sztuk odbiegających od rysunku o ok. 1%. Strojenie na dwóch innych częściach. Test otwarty raz.

| Warunek zapisany przed testem | Wynik | |
|---|---|---|
| zgodność pliku ≤ 3% dla każdej części | 0,00% 0,55% 0,13% | spełniony |
| fałszywe alarmy ≤ 2% | 0/3000 (0,0%) | spełniony |
| pęknięcia ≥ 0,12 L wykryte ≥ 90% | 45/45 (100,0%) | spełniony |
| rodzaj ≥ 80% | 136/157 (86,6%) | spełniony |
| miejsce pęknięć 80–97% | 83/92 (90,2%) | spełniony |
| miejsce ubytków 80–97% | 61/65 (93,8%) | spełniony |
| obszar: mediana ≤ 10% powierzchni | 3,9% | spełniony |
| najbliższa z trzech plam: mediana ≤ 25% L | 13,7% (pierwsza plama: 23,5%) | spełniony |
| wielkość pęknięć 80–97% | 89/92 (96,7%) | spełniony |
| wielkość ubytków 80–97% | 60/65 (92,3%) | spełniony |

| Część | Wykryte | Rodzaj trafiony | Prawda w obszarze 90% |
|---|---|---|---|
| Korbowód | 90% (63/70) | 86% (54/63) | 86% (54/63) |
| Dźwignia | 74% (52/70) | 94% (49/52) | 96% (50/52) |
| Wał | 60% (42/70) | 79% (33/42) | 95% (40/42) |

Wykrywanie zależy od wielkości: pęknięcia mniejsze niż 6% wymiaru części (L) wykrywa w 26% (11/43), większe niż 12% w 100% (45/45). Pierwsze wskazane miejsce bywa odbiciem prawdziwego po drugiej stronie części, dlatego program podaje kilka.

### Prawdziwy most, prawdziwa pogoda (KW51)
Most kolejowy w Leuven, tony co godzinę od października 2018 do stycznia 2020. Nauka do końca lutego 2019, reszta otwarta raz, po zapisaniu progów.

| Warunek | Próg | Wynik |
|---|---|---|
| Fałszywe alarmy, marzec–14 maja | ≤ 5% dni | 0 z 75 dni |
| Trwały alarm od startu remontu (15 maja) | ≤ 21 dni | 6 dni |
| Alarm po remoncie | ≥ 95% dni | 104 z 104 dni |
| Początek zmiany | 15.05–15.06 | 2019-05-17 |

Remont wykryłyby też prostsze metody (po 8 i 8 dniach). Przewaga jest w małych zmianach: wspólne przesunięcie tonów słychać od 0,13%, z samą bieżącą temperaturą od 0,26%, bez pogody od 0,62%.

Wiadukt ze strony z szumem i pogodą wziętymi z KW51 zamiast symulowanych: fałszywe alarmy 2,8%, wykryte 143 z 160 uszkodzeń, prawda w obszarze 90% w 94% (135/143).

### Co nie wychodzi
- Kąt pęknięcia na tarczy: miejsca θ i θ+180° brzmią tak samo przy dowolnej liczbie magnesów, więc program zawsze podaje dwa.
- Samo wykrywanie w warunkach laboratoryjnych: prostsze metody są równie dobre. Przewagę model ma na moście i tam, gdzie pytamy „co i gdzie”.
- W samym wskazaniu miejsca klasyczne porównanie wzorców (Cawley i Adams, MDLAC) jest na łopatce tak samo dokładne.
- Rodzaj uszkodzenia w cudzym modelu: mały ubytek na korbowodzie program myli z pęknięciem w 8 z 20 przypadków.
<!--/w-->

### Prawdziwe pomiary uszkodzeń
**Most Z24** (tony z publikacji Brinckera i Andersena, 2002). Model dopasowano tylko do stanu początkowego.
- Filar w x = 44 m opuszczony o 80 i 95 mm: program wskazuje rysy przy 43–45 m albo lustrzanie przy 13–14 m. Trafne; strony z samych tonów nie da się rozróżnić.
- Opuszczenie o 20 mm: brak alarmu. O 40 mm: słyszy zmianę podparcia.
- Przechył fundamentu, osuwisko, przecięte przeguby: „osłabione podparcie”. Rodzaj się zgadza.
- Odspojenie betonu i przecięte cięgna: nierozpoznane. To poważne uszkodzenia, których tony prawie nie zdradzają.

**Cztery nacięte belki stalowe** (dwie publikacje): miejsce trafione we wszystkich, z dokładnością do odbicia lustrzanego. Głębokość trafiona w dwóch, w dwóch zawyżona (1,5 mm zamiast 1 mm, 3,4 mm zamiast 3 mm).

## Ograniczenia
- Łopatka, tarcza, wiadukt i części z testu cudzych modeli są symulowane. Prawdziwe są pomiary Z24, KW51 i belek.
- KW51 był remontowany, nie uszkadzany: to dowód, że program słyszy zmianę, nie że rozpoznaje jej rodzaj.
- Tryb z mikrofonem sprawdzono wyłącznie na dźwiękach syntetycznych.
- Pudełko nie było jeszcze podłączone do prawdziwego czujnika ani uruchomione na Raspberry Pi. Sprawdzono je na udawanym układzie i udawanym moście.
- Z Ansysem sprawdzono tylko odczyt plików, bez szukania uszkodzeń: nie miałem prawdziwego modelu z pęknięciem.
- W cudzym modelu program szuka jednego pęknięcia albo ubytku. Poluzowanej śruby nie rozpozna, ale zwykle zauważy, że wzór zmian nie pasuje.
- Założenia: jedno uszkodzenie naraz, szczelina otwarta, dostępny pomiar z czasu, gdy obiekt był zdrowy.
- Dokładność pomiaru łopatki i tarczy (0,010–0,015%) odpowiada laboratorium. Strona pozwala ją pogorszyć 3 i 10 razy.

## Licencja
Copyright © 2026 Kacper Kotowski. Stetoskop jest darmowy do użytku niekomercyjnego na licencji [PolyForm Noncommercial 1.0.0](LICENSE.md).

- **Wolno** go używać, czytać i zmieniać kod oraz udostępniać go dalej, także po zmianach, w każdym celu niekomercyjnym. Kto dostanie go od Ciebie, musi dostać też licencję i informację o autorze.
- **Nie wolno** go sprzedawać ani używać programu lub jego kodu, w całości czy w części, do niczego komercyjnego.

To skrót; wiążąca jest treść [LICENSE.md](LICENSE.md). O zgodę na użycie komercyjne zapytaj, [zakładając zgłoszenie](https://github.com/masluny/stetoskop/issues).

## Cudze dane
Pomiary KW51 (także w paczce): K. Maes, G. Lombaert, KU Leuven, [Zenodo 3745914](https://doi.org/10.5281/zenodo.3745914), **CC BY-NC-SA 4.0**. Obejmuje to `dane/kw51/` i `strona/dane/kw51.json`: trzeba podać autorów, nie wolno używać komercyjnie, a pochodne muszą mieć tę samą licencję. Źródła pozostałych pomiarów są w `dane/pomiary-rzeczywiste.json` i w zakładce Wyniki. Pełna lista cudzych materiałów z licencjami: [LICENCJE.md](LICENCJE.md).
