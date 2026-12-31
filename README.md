<h1 align="center">Stetoskop</h1>
<p align="center"><b>Finds cracks by listening.</b><br>Every part rings at its own set of tones. A crack shifts them by a fraction of a percent, each by a different amount.<br>Stetoskop reads that pattern and says what broke, where, how big it is, and how sure it is.</p>

<p align="center">
  <a href="https://masluny.github.io/stetoskop/"><b>Live demo</b></a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#does-it-work">Does it work?</a> ·
  <a href="README.pl.md">Po polsku</a>
</p>

<p align="center">
  <a href="https://github.com/masluny/stetoskop/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/masluny/stetoskop/actions/workflows/tests.yml/badge.svg"></a>
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-b80416">
  <a href="LICENSE.md"><img alt="License: PolyForm Noncommercial 1.0.0" src="https://img.shields.io/badge/license-noncommercial-b80416"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/own-model-dark.webp">
  <img alt="A stiffened fuselage panel in 3D. Dye marks the crack found near one corner; bars below show how much each tone dropped." src="docs/img/own-model-light.webp">
</picture>

<p align="center"><sub>A panel meshed in CalculiX. The program knows only its tones, before and after. The real crack is 83 mm long and lies 15 mm from the marked node.</sub></p>

> **Research prototype.** It is not certified, meets no inspection standard and must not be used for safety decisions about aircraft, cars or buildings. The interface is in Polish.

## What it does

| | |
|---|---|
| **Your own part** | Reads a finite-element model with its mode shapes from Nastran (BDF + OP2/F06), Ansys (CDB + RST) or CalculiX (INP + FRD): solids, sheet metal and, from Nastran, beams. Then it needs only the measured tones. |
| **A bar from the hardware store** | Give it the size of a steel bar and recordings of taps from your phone. It builds the model itself. |
| **A bridge, all year round** | Learns how weather moves the tones, then raises an alarm when something else does. Tested on 15 months of a real railway bridge. |
| **A sensor box** | Software for a Raspberry Pi with an accelerometer that measures hourly and sends an alarm to your phone. Not yet run on real hardware. |

Everything runs in the browser or in Node.js, offline, with no dependencies. Your files never leave your computer.

## Try it

The quickest way is the [live demo](https://masluny.github.io/stetoskop/): open **Własny model** (your own model) and press one of the two **Przykład** (example) buttons, then **Szukaj uszkodzenia** (find the damage).

On your computer, with Node.js 18 or newer:

```sh
git clone https://github.com/masluny/stetoskop.git
cd stetoskop
node stetoskop.js open
```

From the command line:

```sh
# a part modelled elsewhere, tones measured before and after
node stetoskop.js model part.bdf part.op2 --pomiary tones.csv

# a steel bar 300 × 30 × 5 mm and a folder of tap recordings
node stetoskop.js nagrania recordings/ --model plaskownik:300x30x5:stal --zapisz tones.csv
node stetoskop.js model plaskownik:300x30x5:stal --pomiary tones.csv

# continuous monitoring from a log with time, temperature and tones
node stetoskop.js monitor log.csv --zdrowe-do 2024-05-01
```

`tones.csv` has one row per session. The first column says `healthy` or `now`:

```
state;temperature;tone 1;tone 2;tone 3;tone 4
healthy;20.1;812.41;1240.08;1533.90;2210.55
now;22.4;811.02;1239.77;1531.20;2209.81
```

The exit code is 0 for no change, 2 for a detected change and 1 for an error. `--json` prints machine-readable output.

## How it works

1. **One healthy model.** The mode shapes of the healthy part give the stress every tone causes at every point.
2. **Tens of thousands of what-ifs.** Fracture mechanics says how much each possible crack softens the part, so its effect on every tone takes microseconds instead of a new mesh.
3. **Probability, not a guess.** The measured shifts are compared with every hypothesis, including measurement noise, temperature and the known error of the model itself.
4. **Two glued weights break ties.** A crack and its mirror image sound identical. Two small weights, glued on while the part is healthy, make them sound different.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/blade-dark.webp">
  <img alt="A compressor blade with the probable crack position marked on its leading edge" src="docs/img/blade-light.webp">
</picture>

## Does it work?

Damage for the tests is computed by a separate program: a different language, different theory and mesh, and a real gap in the mesh instead of a formula. Pass conditions were written down in [`PROGI.md`](PROGI.md) before each test set existed, and each set was opened once.

<!--t-->
| Sealed test | Damage found | True spot inside the “90%” region | False alarms |
|---|---|---|---|
| Compressor blade, brake disc, viaduct (built in) | 87% (418 of 480) | 92% (305 of 333) | 20 of 6000 |
| Three solid parts imported from Nastran and CalculiX | 75% (157 of 210) | 92% (144 of 157) | 0 of 3000 |
| Three sheet-metal parts imported from Nastran | 96% (202 of 210) | 83% (168 of 202) | 0 of 3000 |
| A space frame of beams imported from Nastran | 92% (92 of 100) | 88% (81 of 92) | 1 of 1000 |

The damage ranges from barely audible to large, so 100% found is not expected. With two glued weights the first spot named was right in 80% (206 of 259) instead of 66% (172 of 259), and the area to inspect shrank from 3.2% to 1.7% of the surface.

Of the 20 conditions registered for the newest tests, 18 were met. Missed: the size of lost material in sheet metal was inside the stated range in 62/79 (78.5%) instead of 80%; two weights shrank the area to inspect 1.9 times instead of twice. All results, including the first attempts, are in [`README.pl.md`](README.pl.md) and [`PROGI.md`](PROGI.md).
<!--/t-->

**On real structures:**
- **KW51 railway bridge**, 15 months of hourly data: no false alarm in 75 healthy days, permanent alarm 6 days after retrofitting began, start of the change dated to 17 May (work began on 15 May).
- **Z24 bridge**, damaged on purpose in 1998: it finds the lowered pier at 43–45 m (it was at 44 m) or its mirror image. It misses spalled concrete and cut tendons, which barely change the tones.
- **Four sawn steel beams** from two papers: all four located, up to a mirror image. Depth is right in two and overestimated in two.

<img alt="Fifteen months of tones from a real railway bridge, with the weather removed; everything turns red when the retrofit starts" src="docs/img/kw51.webp">

## What it cannot do yet

- Nobody has tried it on a real part that was cracked on purpose for this project. The protocol for that trial, with its pass conditions, is ready: [`docs/PROBA.md`](docs/PROBA.md).
- It looks for one damage at a time: a crack or lost material. A loose bolt shows up as "does not fit any single damage".
- In sheet metal it often confuses thinning with a crack, and very long cracks, after which a flap of metal rings on its own, are located poorly.
- Composites, gaps and contact are not supported. Sheets from Ansys are read according to the documentation, without a real file to check against.
- Small cracks stay silent. In solid parts, cracks smaller than 6% of the part's size were found in 11 of 43 cases.

## Repository

| Folder | Contents |
|---|---|
| [`silnik/`](silnik) | the engine: file readers, elements, damage models, inference, monitoring, sound analysis; runs in the browser and in Node |
| [`strona/`](strona) | the web page: interface, 3D scene (WebGL2), worker |
| [`polecenia/`](polecenia), [`pudelko/`](pudelko) | command line and the Raspberry Pi sensor box |
| [`prawda/`](prawda) | the independent solid solver in Python that produces the test damage |
| [`badania/`](badania), [`dane/`](dane) | calibration, sealed tests, measurements and results |
| [`docs/METODA.md`](docs/METODA.md) | how it works in detail, with formulas (in Polish) |

`npm test` runs 25 tests in about two minutes. The solid solver needs Python with numpy and scipy; without them that one test is skipped.

## License

Copyright © 2026 Kacper Kotowski. Free for noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): use it, read and change the code, share it. Selling it or using it for anything commercial needs permission; [open an issue](https://github.com/masluny/stetoskop/issues) to ask.

Third-party material keeps its own license, listed in [`LICENCJE.md`](LICENCJE.md). The KW51 measurements are by K. Maes and G. Lombaert, KU Leuven, [CC BY-NC-SA 4.0](https://doi.org/10.5281/zenodo.3745914).
