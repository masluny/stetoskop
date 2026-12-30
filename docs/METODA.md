# Jak działa Stetoskop

## 1. Od pęknięcia do zmiany tonu
Zdrowa konstrukcja jest liczona raz, jako cienka powłoka (`silnik/powloka.js`). Zostaje z niej kilkadziesiąt kształtów drgań φ, ich częstotliwości i siły wewnętrzne s, które każdy kształt wywołuje w każdym miejscu.

Szczelina o długości a dodaje konstrukcji podatność C(a), znaną z mechaniki pękania. Podatności się sumują:

    K'⁻¹ = K⁻¹ + K⁻¹ sᵀ C s K⁻¹

W bazie kształtów drgań to macierz 30–44 × 30–44. Jedna hipoteza kosztuje ułamek milisekundy i nie wymaga nowej siatki. Ubytek zmienia sztywność i masę, luz zmienia podpory, wygięcie zmienia geometrię (`silnik/model.js`, `silnik/hipotezy.js`).

## 2. Od tonów do rozkładu prawdopodobieństwa
`silnik/wnioski.js` porównuje pomiar z tysiącami hipotez (rodzaj, miejsce, wielkość). Wiarygodność uwzględnia:
- szum i pogodę, poznane na zdrowym obiekcie: regresja na temperaturze i kowariancja reszt,
- błąd samego modelu, oszacowany na zestawie kalibracyjnym: wspólna skala, błąd względny tonu, błąd wspólny.

Alarm zapada, gdy stosunek wiarygodności „uszkodzony” do „zdrowy” przekracza próg ustalony na kalibracji.

## 3. Uczciwe przedziały
Obszar „90%” liczony wprost z modelu trafiał rzadziej, bo model nie zna wszystkich swoich błędów. Dlatego poziom jest kalibrowany konforemnie (`badania/kalibruj-przedzialy.js`): na osobnym zestawie sprawdzamy, jak szeroki zbiór trzeba było podać, żeby objął prawdę, i bierzemy taki kwantyl, który obejmuje ją w co najmniej 90% nowych, podobnych przypadków.

## 4. Czego nie da się usłyszeć
Jeśli konstrukcja ma symetrię g, uszkodzenia w x i g·x dają identyczne tony. Dokładnie, nie w przybliżeniu.
- **Most:** oba końce są nierozróżnialne.
- **Tarcza:** uszkodzenie działa na parę tonów o n średnicach węzłowych jak wektor d·e^{i2nθ}. Kąt widać dopiero względem znanego wektora, który dodaje magnes. Faza 2nθ nie zmienia się po obrocie o 180°, więc strony przeciwne pozostają nierozróżnialne przy dowolnej liczbie magnesów.

`silnik/nastepny.js` i `silnik/tarcza.js` symulują możliwe dodatkowe pomiary i wybierają ten, który średnio najbardziej zmniejsza niepewność co do miejsca (oczekiwany zysk informacji w bitach).

## 5. Monitoring bez modelu
`silnik/monitor.js` nie wie nic o konstrukcji. Potrzebuje tonów i temperatury z okresu, gdy była zdrowa.
1. Odporna regresja log f na temperaturę bieżącą, wygładzoną (3, 12 i 48 h) i na stan zamarznięcia gruntu. Ten ostatni rośnie z nagromadzonym mrozem i znika z opóźnieniem. Bez niego styczeń 2019 na moście KW51 wyglądałby jak uszkodzenie.
2. Średnia reszt z 7 dni, wybielona kowariancją między tonami.
3. Próg z walidacji krzyżowej na ciągłych blokach okresu zdrowego, z zapasem 25%.
4. Poza zakresem temperatur lub mrozu z okresu nauki niepewność rośnie, zamiast udawać, że regresja nadal działa.
5. Początek zmiany: rozkład po dniach, z możliwością narastania do 45 dni.

## 6. Dwa niezależne modele
Dane testowe liczy `prawda/` (Python, bryły 3D, szczelina jako rzeczywista nieciągłość siatki). Wnioskowanie (JavaScript, powłoki, mechanika pękania) nigdy go nie widzi. Jeśli oba się mylą tak samo, test tego nie wykryje, dlatego są jeszcze prawdziwe pomiary: mosty Z24 i KW51 oraz cztery nacięte belki.

## 7. Dowolna bryła z cudzego programu
Tu nie ma powłok ani znanej geometrii, jest tylko siatka i postacie drgań z obcego solwera (`silnik/bryly.js`, `silnik/obcy.js`).

**Naprężenia z przemieszczeń.** Dla każdego elementu program sam liczy odkształcenia z kształtu drgań, więc nie potrzebuje pliku z naprężeniami. Przy okazji sprawdza plik: energia odkształcenia podzielona przez kinetyczną musi dać kwadrat częstotliwości, którą podał solwer. Na modelach z CalculiX-a zgadza się to do 0,02–0,13%. Nastran domyślnie skupia masę w węzłach, więc program próbuje obu wersji.

**Jeden wzór na każde pęknięcie.** Płaska szczelina o polu A i długości czoła P (bez krawędzi na powierzchni) otwiera się o objętość C·σ, gdzie

    C = 3,395 · (1−ν²)/E · A²/P · 1,2

Czynnik 3,395 wynika ze ścisłego rozwiązania dla pęknięcia kołowego. Ten sam wzór daje znane wyniki dla pęknięcia przelotowego (różnica 2%) i półkolistego na powierzchni. Zależność od A²/P podali Budiansky i O'Connell w 1976 roku. Czynnik 1,2 to wpływ swobodnej powierzchni.

Na zestawie do strojenia wzór bez żadnych dopasowanych stałych przewidywał zmiany tonów z medianą skali 1,0 (płyta) i 1,2 (wspornik) oraz korelacją 0,98.

**Kształt szczeliny z samej bryły.** W ok. 600 miejscach na powierzchni i 6 ustawieniach program prowadzi półkole o promieniu a i przycina je ściankami. W cienkiej ściance pęknięcie samo staje się przelotowe. Razem ok. 40 tysięcy hipotez, z ubytkami, których podatność pochodzi z rozwiązania Eshelby'ego dla kuli.

**Bezpieczniki.** Jest osobna hipoteza „wszystkie tony przesunęły się tak samo” (temperatura, inny materiał). Jeśli żadna hipoteza nie tłumaczy pomiaru na poziomie 99,9%, program mówi, że wzór nie pasuje do jednego uszkodzenia.

## 8. Tony bez uderzania
Pudełko (`pudelko/`, `silnik/oma.js`) słucha drgań od wiatru i ruchu.
1. **Zegar.** Częstotliwość próbkowania ADXL355 różni się między egzemplarzami o ±1,4% i zmienia z temperaturą do ±1,2%. Prosta poprowadzona przez znaczniki czasu z komputera mierzy ją z dokładnością ok. 0,001%.
2. **Ton.** Częstotliwość, tłumienie, moc i tło dopasowane największą wiarygodnością do nieuśrednionego widma (metoda Whittle'a). Błąd z 9 minut to ok. 0,15%, blisko granicy teoretycznej.
3. **Odrzucanie.** Ton węższy niż rozdzielczość zapisu to maszyna, nie konstrukcja. Ton niepewny zostaje pusty.
4. Dalej działa ten sam monitoring co w punkcie 5.
