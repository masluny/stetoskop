# Progi zapisane przed otwarciem zestawów testowych

Godziny wpisów poprawiono 30.12.2026 o 16:40 według czasów zapisu plików; wcześniej część była wpisana na oko. Kolejność wpisów i ich treść są bez zmian.

Zapisano 30.12.2026, 14:40. W tym momencie znane były tylko wyniki na zestawach kalibracyjnych (łopatka, most).
Zestawy `*-test.json` nie były jeszcze oceniane ani oglądane. Zmiana progów po ich otwarciu nie jest dozwolona:
jeśli któryś warunek nie przejdzie, README ma to powiedzieć.

## Reguła alarmu
Alarm, gdy ln B > T, gdzie B to stosunek wiarygodności „uszkodzony” do „zdrowy”.
T = większa z liczb: ln 20 oraz 99. percentyl ln B na 2000 symulowanych zdrowych pomiarach z ziaren kalibracyjnych.
T jest liczone osobno dla obiektu i zapisane w `dane/progi.json` przed oceną testu.

## Warunki
| Co | Łopatka | Tarcza | Most |
|---|---|---|---|
| Fałszywe alarmy na 2000 nowych zdrowych pomiarach | ≤ 2% | ≤ 2% | ≤ 2% |
| Pęknięcie wykrywane w 90% przypadków (a90) | ≤ 3 mm | ≤ 10 mm | ≤ 35% wysokości dźwigara |
| Typ trafiony wśród wykrytych | ≥ 85% | ≥ 85% | ≥ 80% |
| Prawda w podanym obszarze 90% | 80–97% | 80–97% | 80–97% |
| Mediana błędu miejsca pęknięcia | ≤ 5 mm | ≤ 15° po dwóch magnesach | ≤ 2 m, licząc stronę lustrzaną jako tę samą |
| Wielkość w podanym przedziale 90% | 80–97% | 80–97% | 80–97% |

## Metody bazowe
1. próg na największej zmianie pojedynczej częstotliwości (po odjęciu temperatury), 2. odległość Mahalanobisa,
3. do lokalizacji: największe podobieństwo wzoru zmian (Cawley i Adams 1979, dziś MDLAC).
Porównanie przy tym samym odsetku fałszywych alarmów (1%). Jeśli prosta metoda wygra, README to napisze.

## Obejrzenie testu
Jeden raz, po zapisaniu tego pliku i `dane/progi.json`. Jeśli po teście coś poprawię w metodzie, stary wynik zostaje w README,
a nowy liczę na świeżym zestawie z innych ziaren.

## Aneks z 30.12.2026, ok. 15:00, przed otwarciem testu tarczy
Testy łopatki i mostu są już otwarte, test tarczy jeszcze nie.

1. Warunek „mediana błędu kąta ≤ 15° po dwóch magnesach” był błędnie postawiony. Pęknięcie i magnes działają na parę
   tonów przez fazę 2nθ, a ta nie zmienia się po obrocie o 180° dla żadnego n. Kątów θ i θ+180° nie da się rozróżnić
   żadną liczbą pojedynczych magnesów (w pierwszym rzędzie). Pierwotny warunek zostaje i będzie zgłoszony tak, jak wypadnie.
   Obok niego podaję błąd liczony z dokładnością do strony przeciwnej, z tym samym progiem 15°.
2. Procedura dla tarczy zmieniła się na podstawie kalibracji: magnes 20 g, paszport zdrowej tarczy z magnesem
   pod 4 kątami, dodatkowa para tonów 5,65 kHz, tolerancja ustawienia magnesu 2°.
3. Dodatkowe zestawy łopatki (pęknięcia 0,25–2 mm oraz łopatka odbiegająca od rysunku) nie mają progów: służą do
   pokazania, gdzie metoda się kończy.

## Aneks z 30.12.2026, ok. 15:21, po otwarciu testów, przed nowym zestawem `test2`
Przy sprawdzaniu strony wyszedł błąd, którego test nie złapał, bo losował temperatury bliskie tym z kampanii zdrowej:
przy −15 °C zdrowa tarcza dawała 100% fałszywych alarmów, a zdrowy most 62%.
Poprawki: tarcza uczy się współczynnika temperaturowego osobno dla każdego tonu, a poza zakresem temperatur
z kampanii niepewność rośnie z odległością od tego zakresu. Nowy test `test/temperatura.js` pilnuje zakresu −15…40 °C.

Zgodnie z regułą wyżej: wyniki z pierwszych zestawów testowych zostają w README, a wyniki po poprawce liczę raz
na nowym zestawie `test2` (ziarna od 600000, po 160 przypadków). Warunki i reguła alarmu bez zmian; z tej samej reguły (99. percentyl na kalibracji) T dla mostu wyszło teraz 5,05 zamiast 9,01.

Uwaga z 30.12.2026, 16:16: pierwsze przeliczenie `test2` brało szum i zdrowe próby z ziaren kalibracyjnych (przeoczenie w `ocena*.js`).
Wyniki w README pochodzą z powtórzenia na nowych ziarnach szumu (17e6). Uszkodzenia te same, metoda i progi niezmienione;
różnice między oboma przebiegami to 1–6 przypadków w każdej kategorii.

## KW51: prawdziwy most, prawdziwa pogoda. Zapisano 30.12.2026, ok. 16:26, przed otwarciem `dane/kw51/reszta.json`
Znany jest tylko okres 1.10.2018–28.02.2019 (`trening.json`). Na nim wybrano cechy pogody, w tym stan zamarznięcia gruntu,
i próg (1,25 × najgorszy wynik z walidacji krzyżowej na ciągłych blokach). Decyzja zapada codziennie z okna 7 dni.
Z literatury wiadomo tylko tyle, że remont (wzmocnienie połączeń) trwał od 15.05 do 27.09.2019. Tony i ich zmiany w tym czasie nie były oglądane.

| Warunek | Próg |
|---|---|
| Fałszywe alarmy na zdrowym moście, 1.03–14.05.2019 (okres cieplejszy niż trening) | ≤ 5% dni |
| Trwały alarm (3 dni z rzędu) od startu remontu | w ciągu 21 dni |
| Alarm po remoncie, od 4.10.2019 | ≥ 95% dni |
| Data zmiany oszacowana z danych do 30.06 | obszar 90% styka się z 15.05–15.06 |

Metody bazowe: ta sama procedura bez pogody oraz tylko z bieżącą temperaturą.

**Pogoda prawdziwa, uszkodzenie symulowane.** Wiadukt ze strony dostaje zamiast symulowanego szumu tygodniowe średnie tonów KW51
sprzed remontu (8 tonów, prawdziwa temperatura). Próg alarmu wiaduktu (5,05) bez zmian. Warunek: fałszywe alarmy ≤ 5%,
prawda w obszarze 90% w 80–97% wykrytych przypadków.

### KW51: wynik (ok. 16:27) i poprawki po otwarciu (30.12.2026, ok. 16:34)
Pierwsze i jedyne „ślepe” uruchomienie: 0 z 75 fałszywych alarmów, trwały alarm 20.05 (6 dni od startu remontu), alarm w 104 z 104 dni po remoncie,
data zmiany 18.05. Wszystkie cztery warunki spełnione. Metody bazowe też wykryły remont, 9 i 10 dni od startu.

Po obejrzeniu wykresu znalazłem dwa błędy w oszacowaniach, nie w wykrywaniu:
1. reszty były przycinane do 6 odchyleń od zera, więc duże zmiany tonów wychodziły zaniżone (np. 0,96% zamiast 2,07%); teraz przycina się je względem mediany okna,
2. data zmiany zakładała skok; teraz model dopuszcza narastanie do 45 dni.
Po poprawkach decyzje się nie zmieniły (0/75, 20.05, 104/104), data to 17.05, a metody bazowe alarmują po 8 dniach. To już nie jest wynik ślepy.
Oszacowane zmiany, do +2,6%, zgadzają się z zakresem 0,3–2,7% podawanym w literaturze dla tego remontu.

## Trzeci test (`test3`), zapisane 30.12.2026, 16:37, przed jego wygenerowaniem do końca i przed otwarciem
Zmiana metody: poziomy podawanych obszarów i przedziałów są kalibrowane konforemnie na nowym zestawie `kalibracja2`
(łopatka 240, tarcza 180, most 180 przypadków, ziarna od 200000). Rozkłady prawdopodobieństwa, progi alarmu i dobór pomiarów bez zmian.
Do tego szybszy solver modów (Lanczos), zgodny z poprzednim do 1e-11.

`test3`: po 160 nowych przypadków, ziarna od 900000, szum od 23e6. Otwierany raz.
Warunki jak na początku tego pliku, z dwiema zmianami, które je zaostrzają lub naprawiają:
- „prawda w obszarze 90%” i „wielkość w przedziale 90%”: 80–97% ma zachodzić także **osobno dla każdego rodzaju uszkodzenia z co najmniej 20 wykryciami**
  (wcześniej liczyła się tylko suma, która przykryła za wąskie przedziały dla pęknięć tarczy i ubytków łopatki). Górna granica 100%, bo kalibracja konforemna gwarantuje tylko „co najmniej”,
- kąt na tarczy: ≤ 15° z dokładnością do strony przeciwnej.

Poziomy zapisane w `dane/przedzialy.json` o 16:46, przed otwarciem `test3`. Tuż przed tym poprawiona miara: poziom liczy masę komórek
lepszych od prawdziwej, bez niej samej (poprzednia wersja dawała obszary szersze, niż trzeba).

Po otwarciu `test3` dla tarczy (16:53): poziomy obszaru rozdzielone na 1, 2 i 3 magnesy (z tego samego zestawu `kalibracja2`). Dla dwóch magnesów,
których dotyczy warunek, poziom i wyniki są identyczne. Po jednym magnesie obszar dla ubytków trafiał wcześniej w 36 z 51 przypadków, teraz w 47 z 51.
Ta jedna liczba nie jest już ślepa.

### Wynik `test3` (otwarcie: łopatka i tarcza 16:47–16:53, most 17:02)
Wszystkie warunki spełnione, także osobno dla każdego rodzaju z co najmniej 20 wykryciami. Najsłabsze: miejsce ubytku na łopatce 83%, wielkość pęknięcia na tarczy 84%.
Poza warunkiem: ubytek w wiadukcie miał 19 wykryć (warunek liczy się od 20), a wielkość trafiła w 15 z 19, czyli 79%.
Po otwarciu KW51 i `test3` w monitoringu doszły dwa zabezpieczenia: najmniejszy rozrzut z zaokrąglenia odczytu i próg nie niższy niż 2,5. Decyzje na KW51 się nie zmieniły.

## Import obcych modeli (30.12.2026 21:27, przed wygenerowaniem zestawu `obce-*-test`)
Strojenie: tylko `wspornik` i `plyta` (180 uszkodzeń, ziarna od 1000 i 2000). Z nich pochodzą `dane/blad-obcy.json` i `dane/przedzialy-obcy.json`.
Test: trzy części, których program nie widział: `korbowod`, `dzwignia` (utwierdzona), `wal` (drążony, prawie symetryczny), po 70 uszkodzeń, ziarna od 5000, 6000 i 7000.
Model dostaje program z MYSTRANA (OP2) i CalculiX-a (FRD), a prawdę liczy solver bryłowy na innej siatce, dla sztuki odbiegającej od rysunku o ok. 1–1,5%.
Tony: 10 najniższych, błąd 0,01% na ton i sesję, 5 sesji zdrowych i 3 bieżące. L = pierwiastek sześcienny z objętości części.

Warunki (łącznie dla trzech części, liczone raz):
- zgodność pliku: mediana różnicy częstotliwości z energii i z pliku ≤ 3% dla każdej części,
- fałszywe alarmy ≤ 2% (3000 zdrowych pomiarów),
- pęknięcia o promieniu ≥ 0,12 L wykryte w ≥ 90% przypadków,
- rodzaj trafiony ≥ 80% wykrytych,
- prawdziwe miejsce w podanym obszarze „90%” w 80–97% przypadków, osobno dla pęknięć i ubytków; mediana obszaru ≤ 10% powierzchni,
- najbliższa z trzech najbardziej prawdopodobnych plam: mediana odległości ≤ 25% L,
- wielkość w podanym przedziale „90%” w 80–97% przypadków, osobno dla pęknięć i ubytków.

### Wynik testu importu (otwarty raz, 21:36)
Wszystkie 10 warunków spełnione (`node badania/podsumuj-obcy.js`). Najsłabsze: rodzaj ubytków na korbowodzie (12 z 20) i na wale (15 z 22), miejsce ubytków na korbowodzie 16 z 20, obszar pęknięć na wale 13% powierzchni, bo wał jest prawie symetryczny.

## Import 2: blachy, belki i ciężarki (31.12.2026 12:31, przed wygenerowaniem zestawów testowych)
Strojenie (`badania/strojenie.sh`): blachy na `panel` i `ceownik` (260 uszkodzeń), belki na `rama` (130), ciężarki na tych trzech oraz `wspornik` i `plyta` (po 70).
Testy, otwierane raz:
- blachy: `kadlub`, `skrzynka`, `wirnik`, po 70 uszkodzeń, ziarna od 45000, 46000 i 47000. Program dostaje powłoki z MYSTRANA, prawdę liczą bryły z prawdziwą szczeliną,
- belki: `stojak` (przestrzenny, utwierdzony), 100 pęknięć, ziarna od 48000,
- ciężarki: wszystkie siedem części testowych, po 50 nowych uszkodzeń, ziarna od 51000 do 57000 co tysiąc. Dwa ciężarki po ok. 1,5% masy części, przyklejone raz, z błędem
  trafienia we wskazane miejsce 0,7 mm. Bryły (`korbowod`, `dzwignia`, `wal`) były już w poprzednim teście, ale uszkodzenia są nowe, a na tych częściach nic nie strojono.

Kształty części, ich częstotliwości i zgodność plików były znane przy pisaniu programu; uszkodzenia i wyniki nie.
L dla blach to pierwiastek z pola blachy, dla belek łączna długość prętów. Szum pomiaru jak poprzednio.

| Warunek | Blachy | Belki |
|---|---|---|
| Fałszywe alarmy | ≤ 2% z 3000 | ≤ 2% z 1000 |
| Wykryte w ≥ 90% | pęknięcia o długości ≥ 0,05 L | pęknięcia na ≥ 20% wysokości przekroju |
| Rodzaj trafiony | ≥ 80% | nie dotyczy |
| Prawda w obszarze „90%” | ≥ 80%, osobno pęknięcia i ubytki | ≥ 80% |
| Mediana obszaru | ≤ 10% powierzchni | ≤ 10% długości |
| Najbliższa z trzech plam, mediana odległości | ≤ 15% L | ≤ 5% L |
| Wielkość w przedziale „90%” | ≥ 80%, osobno pęknięcia i ubytki | ≥ 80% |

Ciężarki, łącznie dla brył i blach wśród wykrytych: pierwsze wskazane miejsce nie dalej niż 25% L od prawdziwego w ≥ 75% przypadków i co najmniej o 10 punktów procentowych częściej niż bez ciężarków;
mediana obszaru co najmniej 2 razy mniejsza niż bez nich; prawda w obszarze „90%” w ≥ 80% przypadków. Belki podaję osobno, bez warunku.

Strojenie zakończone 12:42; parametry w `dane/blad-obcy.json` i `dane/przedzialy-obcy.json` są już ostateczne. Zestawy testowe powstają dopiero teraz.

### Wynik testów blach, belek i ciężarków (otwarte raz, 12:50–12:58)
17 z 19 warunków spełnionych (`node badania/podsumuj-import2.js`, `dane/wynik-import2.json`). Nie przeszły dwa, oba o włos:
- wielkość ubytków w blachach w przedziale „90%”: 62 z 79, czyli 78,5% zamiast ≥ 80%,
- prawda w obszarze „90%” przy dwóch ciężarkach: 206 z 262, czyli 78,6% zamiast ≥ 80%.
Najgorzej wypadł korbowód: drugi ciężarek pogorszył wynik (pierwsze miejsce trafione w 26 z 48 przypadków z jednym, w 17 z dwoma).
Blachy osobno: miejsce pęknięcia w obszarze tylko w 33 z 44 na kadłubie i 28 z 37 na skrzynce; rodzaj ubytku trafiony w 43 z 79.

### Poprawka i nowy test ciężarków (warunki zapisane 13:01, przed wygenerowaniem zestawu `test-magnes2`)
Przyczyna na korbowodzie: drugi ciężarek zbliża do siebie tony, które bez niego leżą dalej, i zaczynają się one mieszać z uszkodzeniem. Program nie ufał tonom bliższym niż 3,5%,
ale sprawdzał to tylko bez ciężarków. Teraz sprawdza każdy zestaw. Miejsca ciężarków, reszta metody i części do strojenia bez zmian; parametry przeliczone tym samym `strojenie.sh`.
Nowy zestaw: te same sześć części (bryły i blachy) i stojak, po 50 nowych uszkodzeń, ziarna od 71000 do 77000. Warunki dla ciężarków te same cztery co wyżej, a do tego:
na żadnej części dwa ciężarki nie mogą trafiać rzadziej niż żaden. Uwaga: przyczynę znalazłem, patrząc na zdrowy korbowód z ciężarkami, więc dla tej jednej części test jest mniej niezależny.
Warunku o wielkości ubytków nie powtarzam, bo nic w nim nie zmieniłem.

## Próba na metalu (zapisane 31.12.2026, przed jakimkolwiek prawdziwym nagraniem)
Płaskownik stalowy ok. 300 × 30 × 5 mm nacinany piłką od wąskiego boku, nagrywany telefonem albo komputerem. Przebieg: `docs/PROBA.md`. Liczy się pierwszy przebieg.
- próba zerowa (zdrowy płaskownik nagrany drugi raz): brak alarmu,
- nacięcie 4 mm: wykryte, rodzaj „pęknięcie”,
- bez ciężarków: jedna z trzech plam do 10 mm od prawdy wzdłuż płaskownika, z dokładnością do odbicia lustrzanego,
- z dwoma ciężarkami: pierwsza plama do 10 mm od prawdy, we właściwej połowie,
- długość: w podanym przedziale albo z błędem do 2 mm.

### Wynik testu `test-magnes2` (otwarty raz, 13:12)
Cztery z pięciu warunków spełnione: pierwsze miejsce trafione w 206 z 259 (79,5%, bez ciężarków 66,4%), prawda w obszarze w 212 z 259 (81,9%), na żadnej części nie gorzej niż bez ciężarków.
Korbowód: 16 → 25 → 24 z 44 zamiast wcześniejszego 15 → 26 → 17 z 48. Nie przeszła mediana obszaru: z 3,2% do 1,7%, czyli 1,9 raza zamiast 2.
Belki, bez warunku: z dwoma ciężarkami prawda leżała w podanym obszarze tylko w 33 z 47 przypadków. Obszar jest tam za wąski.
