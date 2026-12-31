# Próba na metalu

Pierwsza próba na prawdziwej, celowo uszkodzonej części. Program ma podać miejsce i długość nacięcia, zanim zmierzysz je suwmiarką. Nie potrzeba Ansysa ani Nastrana: model płaskownika program robi sam z wymiarów.

## Co przygotować
- Płaskownik stalowy **300 × 30 × 5 mm**, prosty, bez otworów. Inne wymiary też są dobre, jeśli długość to co najmniej 3 szerokości, a szerokość co najmniej 3 grubości.
- Piłka do metalu, suwmiarka, cienki sznurek, śrubka M5 albo mała łyżeczka do stukania, termometr pokojowy.
- Telefon z dyktafonem albo komputer z mikrofonem. **Ten sam przez całą próbę**: zegary dwóch urządzeń różnią się bardziej niż tony po małym nacięciu.
- Dwa jednakowe ciężarki po **5 g** (np. magnesy neodymowe albo nakrętki M8) i klej szybkoschnący. Bez nich próba też ma sens, ale program poda wtedy kilka symetrycznych miejsc.

Zmierz płaskownik suwmiarką i wpisz prawdziwe wymiary, np. `299,6x30,1x4,95`.

## Jak nagrywać
1. Powieś płaskownik na dwóch pętlach ze sznurka, ok. 65 mm od każdego końca. Ma wisieć swobodnie i niczego nie dotykać.
2. Połóż telefon 10–20 cm od końca. Wyłącz odszumianie, jeśli dyktafon je ma.
3. Jedna sesja to **10 stuknięć w szeroką stronę, blisko końców i bliżej jednego boku**, co 2 sekundy. Pozwól dźwiękowi wybrzmieć.
4. Nazwij plik: stan, numer, temperatura, ewentualnie ciężarki: `zdrowy 1 20,5C.m4a`, `zdrowy 6 20,6C w14+3.m4a`, `teraz 1 21C.m4a`.

## Przebieg
Zamień wymiary i numery węzłów na swoje. Wszystkie nagrania trzymaj w jednym katalogu, np. `nagrania/`.

1. **Miejsca ciężarków.** `stetoskop model plaskownik:300x30x5:stal --paszport` poda dwa węzły i współrzędne w milimetrach od narożnika. Zaznacz je i zapisz, który narożnik jest zerem.
2. **Zdrowy płaskownik:** 4 sesje bez ciężarków, przyklejasz pierwszy, 4 sesje, przyklejasz drugi, 4 sesje. Ciężarków już nie ruszaj.
3. **Próba zerowa.** Bez żadnej zmiany nagraj jeszcze 3 sesje i nazwij je „teraz”. Włóż je do osobnego katalogu razem z kopią sesji zdrowych i puść polecenia z punktu 6. Program ma powiedzieć „bez uszkodzenia”.
4. **Nacięcie.** Natnij płaskownik piłką **od wąskiego boku, prostopadle do długości, na wylot przez całą grubość**, na 4 mm. Miejsce wybierz sam, byle dalej niż 40 mm od końców i nie dokładnie w połowie. Nie zapisuj go w nazwach plików.
5. **Uszkodzony:** 3 sesje z oboma ciężarkami. Zdejmij drugi (ostrożnie podważ), 3 sesje. Zdejmij pierwszy, 3 sesje.
6. **Wynik:**
   ```
   stetoskop nagrania nagrania/ --model plaskownik:300x30x5:stal --ciezarek 5 --zapisz tony.csv
   stetoskop model plaskownik:300x30x5:stal --pomiary tony.csv --ciezarek 5 --blad 0,02
   ```
   To samo robi strona: zakładka **Własny model → Płaskownik bez plików**, potem „Wczytaj nagrania”.
7. Zapisz wynik, dopiero potem zmierz nacięcie. Pogłębiaj je do 6 i 8 mm i powtarzaj punkty 5–6, już bez ciężarków.

## Warunki zapisane przed próbą
Te same progi są w `PROGI.md`. Liczy się pierwszy przebieg, bez poprawiania programu po drodze.

| Co | Próg |
|---|---|
| Próba zerowa | brak alarmu |
| Nacięcie 4 mm | wykryte, rodzaj „pęknięcie” |
| Położenie wzdłuż płaskownika, bez ciężarków | jedna z trzech plam do 10 mm od prawdy albo od jej lustrzanego odbicia |
| Położenie z ciężarkami | pierwsza plama do 10 mm od prawdy, we właściwej połowie |
| Długość nacięcia | w podanym przedziale albo błąd do 2 mm |

## Czego się spodziewać
Na dźwiękach syntetycznych, o tonach z osobnego solvera bryłowego, cała droga działa (`test/nagrania.js`, `test/magnes.js`): tony wychodzą z błędem 0,004%, nacięcia 4, 6 i 8 mm trafiają na właściwą długość z dokładnością do 3 mm, a z ciężarkami także we właściwą połowę. Prawdziwe nagranie będzie gorsze: dojdzie sznurek, pokój i dyktafon. Szerokość nacięcia piłką (ok. 1 mm) też nie jest idealną szczeliną.

Jeśli coś nie wyjdzie, najwięcej mówi wiersz „Powtarzalność między sesjami”. Powyżej 0,05% winne jest zwykle zawieszenie albo ruszany telefon.
