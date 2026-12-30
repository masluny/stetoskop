// Plik tworzy badania/kalibruj-obcy.js. Błąd modelu i poziomy przedziałów dla obcych brył, ze wspornika i płyty.
const ObcyDane = {
  prog: 3,
  blad: {
    ogolna: {
      b: 1,
      tau: 0,
      r1: 0.03,
      r2: 0,
    },
    pekniecie: {
      b: 1.3901,
      tau: 0.6495,
      r1: 0.5641,
      r2: 0.0975,
      n: 105,
    },
    ubytek: {
      b: 1.4603,
      tau: 0.3879,
      r1: 0.3265,
      r2: 0.3933,
      n: 75,
    },
  },
  przedzialy: {
    pekniecie: {
      miejsce: 0.9558,
      wielkosc: 0.9783,
      n: 87,
    },
    ubytek: {
      miejsce: 0.9892,
      wielkosc: 0.9897,
      n: 73,
    },
  },
};
if (typeof module !== 'undefined') module.exports = ObcyDane;
