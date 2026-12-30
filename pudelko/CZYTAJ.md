# Pudełko z czujnikiem

Raspberry Pi z akcelerometrem przykręcone do mostu, budynku albo maszyny. Co godzinę nagrywa 9 minut drgań, wyciąga z nich tony, przez 60 dni uczy się pogody, a potem codziennie sprawdza, czy coś się zmieniło. Alarm wysyła na telefon.

**Prototyp. Nie był jeszcze podłączony do prawdziwego czujnika.** Sprawdzono go na udawanym układzie ADXL355 i udawanym moście. Nie zastępuje przeglądów i nie służy do decyzji o bezpieczeństwie.

## Co kupić
| Część | Po co |
|---|---|
| Raspberry Pi 4 albo 5 z kartą microSD i zasilaczem | liczy i wysyła alarmy |
| [EVAL-ADXL355-PMDZ](https://www.analog.com/eval-adxl355-pmdz) (Analog Devices) | dokładny akcelerometr: szum 22,5 µg/√Hz. MPU-6050 i podobne szumią kilkanaście razy bardziej i mostu nie usłyszą |
| 6 przewodów żeńsko-żeńskich, najwyżej 20 cm | połączenie; dłuższe psują SPI |
| Termometr DS18B20 z rezystorem 4,7 kΩ (opcjonalnie) | temperatura konstrukcji zamiast temperatury układu |
| Obudowa IP65 i cztery śruby albo klej epoksydowy | czujnik musi być sztywno związany z konstrukcją |

## Podłączenie
Wyłącz zasilanie. Numery pinów Pi to numery fizyczne na złączu 40-pinowym.

| Płytka ADXL355 (złącze P1) | Raspberry Pi |
|---|---|
| 1 CS | 24 (GPIO 8, CE0) |
| 2 MOSI | 19 (GPIO 10) |
| 3 MISO | 21 (GPIO 9) |
| 4 SCLK | 23 (GPIO 11) |
| 5 DGND | 25 (masa) |
| 6 VDD | 17 (3,3 V, **nie 5 V**) |

DS18B20: zasilanie do pinu 1 (3,3 V), masa do pinu 9, dane do pinu 7 (GPIO 4), rezystor 4,7 kΩ między danymi a 3,3 V.

## Uruchomienie
Skopiuj na Pi paczkę `stetoskop-3.0.0.tgz` (powstaje poleceniem `npm pack`), a potem na Pi:
```
tar -xzf stetoskop-3.0.0.tgz package/pudelko/instalacja.sh
bash package/pudelko/instalacja.sh stetoskop-3.0.0.tgz
```
Skrypt włącza SPI, instaluje program, tworzy `~/stetoskop/pudelko.json` i usługę, która startuje razem z Pi. O hasło administratora pyta systemowe `sudo`. Na końcu sprawdza czujnik: leżący płasko powinien pokazać ok. 1 g na jednej osi.

Potem ustaw w `pudelko.json` nazwę i adres alarmu, i zrestartuj: `sudo systemctl restart stetoskop`.

## Alarm na telefon
W polu `alarm.adres` podaj adres, na który program ma wysłać zwykłe zapytanie POST z tekstem. Najprościej: aplikacja [ntfy](https://ntfy.sh) i własny, trudny do zgadnięcia temat, np. `https://ntfy.sh/most-7f3k9q2x`. Uwaga: kto zna temat, ten czyta wiadomości. Z `"format": "json"` przyjdzie JSON, dobry do własnego serwera.

Przychodzą trzy rodzaje wiadomości: **alarm** (tony zmieniły się trwale), **czujnik** (przekręcił się o ponad 1,5° albo milczy od 3 godzin) i **uwaga**. Gdy nie ma internetu, czekają na dysku.

## Strona stanu
`http://localhost:8794` na samym Pi. Żeby zajrzeć z telefonu w tej samej sieci, ustaw `"strona": {"adres": "0.0.0.0"}`. Strona jest tylko do odczytu, ale nie ma hasła, więc nie wystawiaj jej do internetu.

## Ważniejsze ustawienia
| Pole | Domyślnie | Znaczenie |
|---|---|---|
| `co_minut` | 60 | odstęp między pomiarami |
| `probek` | 65536 | długość zapisu; potęga dwójki, 65536 to 8,7 min przy 125 Hz |
| `nauka_dni` | 60 | ile dni uczy się zdrowej konstrukcji. Najlepiej, żeby trafiły się w nich i ciepłe, i zimne dni |
| `zdrowe_do` | brak | konkretna data zamiast liczby dni |
| `pasmo` | 0,5–40 Hz | gdzie szukać tonów. Dla maszyn zwiększ też próbkowanie w `czujnik` (`--hz`) i polu `hz` |
| `temperatura` | `czujnik` | `1wire`, jeśli masz DS18B20 |

## Sprawdź bez sprzętu
```
stetoskop pudełko próba
```
Udawany most, 120 dni w kilkanaście sekund. W 80. dniu trzy tony spadają o 0,6%.

## Dlaczego to nie jest proste
- **Zegar czujnika kłamie.** ADXL355 ma ±1,4% różnicy między egzemplarzami i do ±1,2% z temperaturą. Bez poprawki każdy mróz wyglądałby jak uszkodzenie wszystkich tonów naraz. Program mierzy prawdziwe próbkowanie zegarem Pi.
- **Silnik to nie konstrukcja.** Praca maszyny daje ton ostry jak igła, a drgania własne mają szerokość. Program pomija te pierwsze.
- **Odklejony czujnik zmienia tony tak samo jak pęknięcie.** Dlatego pilnuje kierunku grawitacji.
