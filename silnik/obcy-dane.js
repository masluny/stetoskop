// Plik tworzy badania/kalibruj-obcy.js. Błąd modelu i poziomy przedziałów dla obcych modeli, z części do strojenia.
// Klucze bez przyrostka: bryły, P: blachy, B: belki.
const ObcyDane = {
  "prog": 3,
  "blad": {
    "ogolna": {
      "b": 1,
      "tau": 0,
      "r1": 0.03,
      "r2": 0
    },
    "pekniecie": {
      "b": 1.3901,
      "tau": 0.6495,
      "r1": 0.5641,
      "r2": 0.0975,
      "n": 105
    },
    "ubytek": {
      "b": 1.4603,
      "tau": 0.3879,
      "r1": 0.3265,
      "r2": 0.3933,
      "n": 75
    },
    "magnes": {
      "b": 1.3642,
      "tau": 0.8737,
      "w1": 0.7162,
      "w2": 0.0878
    },
    "pekniecieP": {
      "b": 0.9826,
      "tau": 0.2967,
      "r1": 0.3014,
      "r2": 0.1138,
      "r3": 54.6967,
      "n": 158
    },
    "ubytekP": {
      "b": 0.902,
      "tau": 0.3098,
      "r1": 0.4234,
      "r2": 0.3955,
      "r3": 0.7711,
      "n": 102
    },
    "pekniecieB": {
      "b": 0.7782,
      "tau": 0.0649,
      "r1": 0.2991,
      "r2": 0.1197,
      "n": 130
    },
    "magnesP": {
      "b": 0.7578,
      "tau": 0.3097,
      "w1": 0.8276,
      "w2": 0.19
    },
    "magnesB": {
      "b": 0.7402,
      "tau": 0.1437,
      "w1": 0.4961,
      "w2": 0.0166
    }
  },
  "przedzialy": {
    "pekniecie": {
      "miejsce": 0.9574,
      "wielkosc": 0.9783,
      "n": 87,
      "magnes": [
        0.9821,
        0.9948
      ]
    },
    "ubytek": {
      "miejsce": 0.9892,
      "wielkosc": 0.9897,
      "n": 73,
      "magnes": [
        0.9995,
        0.9995
      ]
    },
    "pekniecieP": {
      "miejsce": 0.9376,
      "wielkosc": 0.8467,
      "n": 148,
      "magnes": [
        0.9979,
        0.9995
      ]
    },
    "ubytekP": {
      "miejsce": 0.9906,
      "wielkosc": 0.942,
      "n": 102,
      "magnes": [
        0.9995,
        0.9995
      ]
    },
    "pekniecieB": {
      "miejsce": 0.7958,
      "wielkosc": 0.5965,
      "n": 122,
      "magnes": [
        0.7032,
        0.868
      ]
    }
  }
};
if (typeof module !== 'undefined') module.exports = ObcyDane;
