# Stetoskop

[English](README.md) · **[Działająca strona](https://masluny.github.io/stetoskop/)**

Wykrywa uszkodzenia konstrukcji ze zmian częstotliwości drgań: co się stało, gdzie, jak duże to jest i na ile jest tego pewny. Gdy z samych tonów nie da się wskazać miejsca, mówi to wprost i dobiera pomiar, który to rozstrzygnie.

**To prototyp badawczy. Nie służy do decyzji o bezpieczeństwie samolotu, samochodu ani budowli i nie spełnia żadnej normy badań.**

## Uruchomienie
Potrzebny jest Node.js 18 albo nowszy. Nic więcej się nie instaluje i wszystko działa bez internetu.
```
npm pack                                # tworzy stetoskop-3.1.0.tgz
npm install -g ./stetoskop-3.1.0.tgz    # polecenie „stetoskop” w całym systemie
stetoskop otwórz                        # strona w przeglądarce
```
Bez instalacji, prosto z tego katalogu: `node stetoskop.js otwórz`.

| Polecenie | Co robi |
|---|---|
| `stetoskop otwórz` | uruchamia stronę na tym komputerze |
| `stetoskop monitor pomiary.csv --zdrowe-do 2024-05-01` | czy tony zmieniły się bardziej, niż tłumaczy to pogoda |
| `stetoskop model część.bdf część.op2 --pomiary tony.csv` | co, gdzie i jak duże jest uszkodzenie w części policzonej w innym programie |
| `stetoskop model plaskownik:300x30x5:stal --paszport` | gdzie na zdrowej części przykleić ciężarki, żeby później rozróżnić podobne miejsca |
| `stetoskop nagrania nagrania/ --model plaskownik:300x30x5:stal` | nagrania stukania na tabelę tonów; cała próba: [`docs/PROBA.md`](docs/PROBA.md) |
| `stetoskop pudełko próba` | czujnik na Raspberry Pi, próba bez sprzętu; instalacja: [`pudelko/CZYTAJ.md`](pudelko/CZYTAJ.md) |

Kod wyjścia: 0 bez zmian, 2 wykryto zmianę, 1 błąd. `--json` daje wynik do odczytania w Pythonie albo MATLAB-ie.

### Własny model
| Program | Model | Drgania | Sprawdzone na |
|---|---|---|---|
| Nastran (MSC, NX, MYSTRAN) | BDF: bryły, blachy, belki | OP2 albo F06 | plikach z MSC Nastrana i 12 modelach z MYSTRANA |
| Ansys | CDB (`CDWRITE,DB`): bryły, blachy | RST | jednej prawdziwej parze z brył; blachy tylko według dokumentacji |
| CalculiX | INP: bryły, blachy S3–S8R | FRD | 6 modelach z CalculiX-a |
| Płaskownik bez plików | `plaskownik:300x30x5:stal` | liczy sam | solverze bryłowym |

Materiały izotropowe, bez kompozytów. Masy skupione i sprężyny z Nastrana wchodzą do obliczeń, a sztywne połączenia nie przeszkadzają. Najlepiej policzyć 15–25 tonów. Program najpierw sprawdza, czy pliki do siebie pasują: z kształtu drgań odtwarza energię i porównuje częstotliwości.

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
- **Własny model**: Twoja część z Ansysa, Nastrana albo CalculiX-a, albo zwykły płaskownik z podanych wymiarów. Tony z tabeli albo wprost z nagrań stukania.
- **Twój przedmiot**: stukanie w kubek do mikrofonu, przed przyklejeniem plasteliny i po nim.
- **Wyniki**: skuteczność, porównanie z prostszymi metodami, ograniczenia.

## Układ projektu
| Katalog | Co zawiera |
|---|---|
| `silnik/` | obliczenia bez interfejsu: solver powłok, elementy brył, blach i belek, odczyt cudzych plików i nagrań, model uszkodzeń, wnioskowanie, monitoring, analiza dźwięku i drgań. Działa w przeglądarce i w Node |
| `strona/` | interfejs, scena 3D (WebGL2), wątek obliczeniowy, dane strony |
| `polecenia/` | wiersz poleceń i mały serwer strony |
| `pudelko/` | czujnik na Raspberry Pi: sterownik, usługa, strona stanu, instalator |
| `prawda/` | niezależny solver bryłowy w Pythonie i generator danych |
| `badania/` | kalibracja, zamknięte testy, KW51, Z24, raport |
| `dane/` | zestawy, wyniki, prawdziwe pomiary, modele z obcych solwerów |
| `docs/` | `METODA.md` jak to działa, `HISTORIA.md` wszystkie testy po kolei, `PROBA.md` próba na metalu krok po kroku |
| `narzedzia/` | CalculiX i MYSTRAN do testów; pobiera je `pobierz.py` |
| `PROGI.md` | warunki zapisane przed każdym testem, z aneksami |

Do paczki trafiają tylko `silnik/`, `strona/`, `polecenia/` i `pudelko/`.

## Testy
```
npm test             # wszystkie, 4 naraz
npm run test:szybkie # bez najwolniejszych
```
Solver bryłowy wymaga Pythona z numpy i scipy (zmienna `PYTHON`). Bez niego ten jeden test jest pomijany. GitHub puszcza wszystko przy każdej zmianie na Linuksie (także ARM, jak w Raspberry Pi), Windowsie i macOS.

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

### Blachy i belki (Nastran)
Fragment kadłuba z podłużnicami, dźwigar skrzynkowy, skręcona łopata wentylatora i przestrzenny stojak z prętów. Program dostał powłoki i belki z MYSTRANA, a uszkodzenia policzył solver bryłowy z prawdziwą szczeliną w blasze. Strojenie na trzech innych częściach. Test otwarty raz.

| Warunek zapisany przed testem | Wynik | |
|---|---|---|
| Blachy: fałszywe alarmy ≤ 2% | 0/3000 (0,0%) | spełniony |
| Blachy: pęknięcia ≥ 0,05 L wykryte ≥ 90% | 80/81 (98,8%) | spełniony |
| Blachy: rodzaj ≥ 80% | 162/202 (80,2%) | spełniony |
| Blachy: miejsce pęknięć w obszarze „90%” ≥ 80% | 102/123 (82,9%) | spełniony |
| Blachy: wielkość pęknięć w przedziale „90%” ≥ 80% | 117/123 (95,1%) | spełniony |
| Blachy: miejsce ubytków w obszarze „90%” ≥ 80% | 66/79 (83,5%) | spełniony |
| Blachy: wielkość ubytków w przedziale „90%” ≥ 80% | 62/79 (78,5%) | **nie spełniony** |
| Blachy: mediana obszaru ≤ 10% | 3,8% | spełniony |
| Blachy: najbliższa z trzech plam: mediana ≤ 15,0% L | 6,4% (pierwsza: 9,7%) | spełniony |
| Belki: fałszywe alarmy ≤ 2% | 1/1000 (0,1%) | spełniony |
| Belki: pęknięcia na ≥ 20% wysokości wykryte ≥ 90% | 48/50 (96,0%) | spełniony |
| Belki: miejsce pęknięć w obszarze „90%” ≥ 80% | 81/92 (88,0%) | spełniony |
| Belki: wielkość pęknięć w przedziale „90%” ≥ 80% | 82/92 (89,1%) | spełniony |
| Belki: mediana obszaru ≤ 10% | 1,6% | spełniony |
| Belki: najbliższa z trzech plam: mediana ≤ 5,0% L | 0,5% (pierwsza: 0,7%) | spełniony |

| Część | Wykryte | Rodzaj trafiony | Prawda w obszarze 90% | Obszar do obejrzenia |
|---|---|---|---|---|
| Kadłub | 96% (67/70) | 85% (57/67) | 81% (54/67) | 3,6% |
| Skrzynka | 96% (67/70) | 75% (50/67) | 73% (49/67) | 5,2% |
| Łopata wentylatora | 97% (68/70) | 81% (55/68) | 96% (65/68) | 3,3% |
| Stojak z prętów | 92% (92/100) | szuka tylko pęknięć | 88% (81/92) | 1,6% |

### Ciężarki, które rozróżniają podobne miejsca
Dwa ciężarki po ok. 1,5% masy części, przyklejone na zdrowej sztuce tam, gdzie wskazał program. W pierwszym teście jeden warunek z czterech nie przeszedł (prawda w obszarze „90%”: 79% (206/262)), a na korbowodzie drugi ciężarek szkodził. Po poprawce powstał nowy zestaw uszkodzeń, też otwarty raz:

| Warunek zapisany przed testem | Wynik | |
|---|---|---|
| Ciężarki po poprawce: pierwsze miejsce trafione w ≥ 75% | 206/259 (79,5%), bez ciężarków 172/259 (66,4%) | spełniony |
| Ciężarki po poprawce: o ≥ 10 punktów częściej niż bez | +13,1 pkt | spełniony |
| Ciężarki po poprawce: mediana obszaru ≥ 2 razy mniejsza | 3,2% → 2,8% → 1,7% | **nie spełniony** |
| Ciężarki po poprawce: prawda w obszarze „90%” ≥ 80% | 212/259 (81,9%) | spełniony |
| Ciężarki po poprawce: na żadnej części nie gorzej niż bez | żadna | spełniony |

| Część | Pierwsze miejsce trafione: bez, z jednym, z dwoma | Obszar do obejrzenia: bez, z jednym, z dwoma |
|---|---|---|
| Korbowód | 16 → 25 → 24 z 44 | 2,2% → 1,5% → 1,2% |
| Dźwignia | 33 → 33 → 35 z 43 | 2,9% → 2,3% → 1,2% |
| Wał | 15 → 24 → 25 z 33 | 4,9% → 3,9% → 3,1% |
| Kadłub | 30 → 36 → 38 z 48 | 2,0% → 2,4% → 1,3% |
| Skrzynka | 39 → 42 → 41 z 43 | 5,7% → 2,9% → 1,7% |
| Łopata wentylatora | 39 → 44 → 43 z 48 | 3,9% → 4,4% → 2,5% |
| Stojak z prętów | 47 → 47 → 47 z 47 | 1,6% → 0,8% → 1,2% |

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
- Rodzaj uszkodzenia w cudzym modelu: mały ubytek na korbowodzie program myli z pęknięciem w 8 z 20 przypadków, a ubytek grubości blachy w 36 z 79.
- Pręty z dwoma ciężarkami: obszar „90%” obejmował prawdę tylko w 70% (33/47), czyli jest za wąski.
- Bardzo długie pęknięcia blachy, po których jej płat drga osobno: program je słyszy, ale miejsce wskazuje słabo.
<!--/w-->

### Prawdziwe pomiary uszkodzeń
**Most Z24** (tony z publikacji Brinckera i Andersena, 2002). Model dopasowano tylko do stanu początkowego.
- Filar w x = 44 m opuszczony o 80 i 95 mm: program wskazuje rysy przy 43–45 m albo lustrzanie przy 13–14 m. Trafne; strony z samych tonów nie da się rozróżnić.
- Opuszczenie o 20 mm: brak alarmu. O 40 mm: słyszy zmianę podparcia.
- Przechył fundamentu, osuwisko, przecięte przeguby: „osłabione podparcie”. Rodzaj się zgadza.
- Odspojenie betonu i przecięte cięgna: nierozpoznane. To poważne uszkodzenia, których tony prawie nie zdradzają.

**Cztery nacięte belki stalowe** (dwie publikacje): miejsce trafione we wszystkich, z dokładnością do odbicia lustrzanego. Głębokość trafiona w dwóch, w dwóch zawyżona (1,5 mm zamiast 1 mm, 3,4 mm zamiast 3 mm).

## Ograniczenia
- Łopatka, tarcza, wiadukt i części z testów cudzych modeli są symulowane. Prawdziwe są pomiary Z24, KW51 i belek.
- KW51 był remontowany, nie uszkadzany: to dowód, że program słyszy zmianę, nie że rozpoznaje jej rodzaj.
- Tryb z mikrofonem i zamianę nagrań na tony sprawdzono wyłącznie na dźwiękach syntetycznych.
- Pudełko nie było jeszcze podłączone do prawdziwego czujnika ani uruchomione na Raspberry Pi. Sprawdzono je na udawanym układzie i udawanym moście.
- Z Ansysem sprawdzono tylko odczyt plików, bez szukania uszkodzeń: nie miałem prawdziwego modelu z pęknięciem. Odczyt blach z Ansysa powstał z dokumentacji i sprawdza go tylko zgodność energii.
- CalculiX usztywnia zagięcia i styki blach. W profilach skrzynkowych zgodność plików spada wtedy do ok. 7%; przy gładkich panelach z żebrami jest ok. 1%.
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
