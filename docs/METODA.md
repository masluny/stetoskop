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

## 7a. Blachy i belki
W cudzym modelu blacha to sama powierzchnia z podaną grubością h, a belka to linia z polem i momentami przekroju (`silnik/cienkie.js`). Oprócz przemieszczeń potrzebne są wtedy obroty węzłów.

**Siły z obrotów.** W każdym elemencie powłoki program liczy siły w płaszczyźnie N = h·D·sym∇u i momenty M = h³/12·D·sym∇(θ × n). Energia jest sprawdzana tak samo jak w bryłach. Obrót węzła wokół normalnej prawie nic nie kosztuje, więc solwery zostawiają go byle jakim, a na zakrzywionej blasze zaburza on zginanie. Tam, gdzie powierzchnia jest gładka, program zastępuje go obrotem wynikającym z przemieszczeń (½ rot u).

**Szczelina na wylot.** Z każdego miejsca program idzie po prostej wzdłuż rozwiniętej powierzchni, przez granice elementów i łagodne zagięcia, aż do końca szczeliny, krawędzi blachy albo ostrego styku. Dla szczeliny o długości 2c uwolniona energia odpowiada podatnościom:

| Obciążenie | Podatność |
|---|---|
| rozciąganie N (Griffith) | 2πc²/(E·h) |
| zginanie M (Sih, Paris, Erdogan) | 24πc²/(E·h³) · g, gdzie g maleje od 1 (gruba płyta) do (1+ν)/(3+ν) (cienka) |
| skręcanie, szczelina wewnątrz | 24πc²/(E·h³) / (1 + c/(0,4(1+ν)h)) |

Ostatni wzór wyprowadziłem przy tej okazji. Jednorodny moment skręcający spełnia warunki brzegowe szczeliny w cienkiej płycie, więc ulga bierze się tylko z pasa o szerokości 0,63h wzdłuż jej brzegów, jak w skręcaniu cienkiego paska. Rośnie z długością szczeliny, a nie z jej kwadratem. Z poprzednim wzorem przewidywane zmiany tonów były na panelu do strojenia 5 razy za duże, a korelacja z solverem bryłowym wynosiła 0,75. Z tym wychodzi 0,98 i skala 1,0 bez żadnej dopasowanej stałej.

**Ubytek** to koło, z którego zniknęła połowa grubości, z ulgą dla otoczenia według Eshelby'ego. **Belka** ma pęknięcie od jednego z czterech boków; podatności na rozciąganie i zginanie pochodzą z całek F₁² i F₂² (Tada, Paris, Irwin), a prawdziwy przekrój zastępuje prostokąt o tym samym polu i momentach.

**Tony, które się zamieniają.** Skrętny i zginający ton potrafią leżeć 2% od siebie, a w prawdziwej sztuce, o wymiarach innych o 1%, w odwrotnej kolejności. Dla takich par program sprawdza oba przypisania i waży je zgodnością ze zdrową częścią.

## 7b. Ciężarki: jak rozróżnić miejsca, które brzmią tak samo
Uszkodzenie w miejscu i w jego lustrzanym odbiciu przesuwa tony jednakowo, ale inaczej zmienia kształty drgań. Ciężarek m w punkcie p obniża ton i o ok. ½·m·|φᵢ(p)|², więc słyszy właśnie kształt (`silnik/magnes.js`). Porównywana jest ta sama część z tym samym ciężarkiem, gdy była zdrowa i teraz.

Pierwsza wersja zakładała, że ciężarek można zdjąć i przykleić znowu w zaznaczonym miejscu. Nie działała: przesunięcie o 0,3 mm zmieniało tony na małym wsporniku o ok. 2·10⁻³, a szukany efekt to 3·10⁻⁴. Dlatego ciężarki klei się raz, na zdrowej części, i zdejmuje dopiero przy badaniu. Każdy zestaw jest wtedy dokładnie taki sam jak przedtem. Jeśli pomiary z ciężarkami do niczego nie pasują, program zakłada, że któryś odpadł, i ich nie używa.

Miejsca wybiera symulacja: losuje uszkodzenia, sprawdza, z czym by je pomylono, i szuka punktów, które takich pomyłek zostawiają najmniej. Szansę pomylenia dwóch miejsc ogranicza exp(−d²/8), gdzie d to różnica przewidywań w jednostkach błędu. Tonom, które z ciężarkiem zbliżają się do siebie na mniej niż 3,5%, program w tym pomiarze prawie nie ufa, bo zaczynają się mieszać.

## 8. Tony bez uderzania
Pudełko (`pudelko/`, `silnik/oma.js`) słucha drgań od wiatru i ruchu.
1. **Zegar.** Częstotliwość próbkowania ADXL355 różni się między egzemplarzami o ±1,4% i zmienia z temperaturą do ±1,2%. Prosta poprowadzona przez znaczniki czasu z komputera mierzy ją z dokładnością ok. 0,001%.
2. **Ton.** Częstotliwość, tłumienie, moc i tło dopasowane największą wiarygodnością do nieuśrednionego widma (metoda Whittle'a). Błąd z 9 minut to ok. 0,15%, blisko granicy teoretycznej.
3. **Odrzucanie.** Ton węższy niż rozdzielczość zapisu to maszyna, nie konstrukcja. Ton niepewny zostaje pusty.
4. Dalej działa ten sam monitoring co w punkcie 5.

## 9. Tony z nagrania stukania
`stetoskop nagrania` i przycisk „Wczytaj nagrania” zamieniają dźwięk na tabelę tonów (`silnik/nagrania.js`).
1. **Ton.** W każdym stuknięciu program dopasowuje gasnące sinusoidy bezpośrednio do przebiegu, a nie do widma.
2. **Które tony są ważne.** Znane są tony z modelu, więc szuka ich, a nie wszystkiego, co słychać. Przypisanie rosnących list tonów robi programowanie dynamiczne, z karą za tony brakujące i ciche.
3. **Odrzucanie.** Ton, który między sesjami skacze 5 razy bardziej niż pozostałe, nie należy do części. Dwa tony modelu, z których słychać tylko jeden, wypadają oba.
4. Płaskownik nie potrzebuje cudzego modelu: `silnik/plaskownik.js` liczy jego drgania na jednej warstwie kostek 20-węzłowych. Zwykła teoria cienkiej płyty zawyżała ton skrętny o 4% i zamieniała kolejność tonów.
