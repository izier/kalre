export interface ExpectedItem { labels: string[]; grams?: number }
export interface FoodCase {
  id: string;
  group: 'catalog' | 'natural' | 'held-out' | 'ordering' | 'synthetic-image';
  language?: 'id' | 'en';
  text?: string;
  image?: string;
  expectedKind: 'meal' | 'menu' | 'other';
  expectedItems?: ExpectedItem[];
  kcal?: number;
  proteinG?: number;
  exact?: boolean;
  catalog?: boolean;
  clarify?: boolean;
}

// Expected values below were recorded from the published rows separately from the catalog.
// Each scenario uses an explicit edible weight. Energies round per item and protein rounds to 0.1 g.
// https://repository.kemkes.go.id/book/777
const weighed = [
  ['klepon', '80 g klepon', 'Klepon', 80, 172, 3],
  ['ketoprak', 'ketoprak 180 gram', 'Ketoprak', 180, 275, 14.2],
  ['kandangan', '250 g Ketupat Kandangan', 'Ketupat Kandangan', 250, 273, 5.5],
  ['mi-bakso', '200 g mie bakso', 'Mi bakso', 200, 228, 10.6],
  ['nasi-gurih', '150 g nasi gurih medan', 'Nasi gurih', 150, 285, 7.1],
  ['nasi-minyak', '120 g nasi minyak', 'Nasi minyak', 120, 248, 4.2],
  ['nasi-rames', 'nasi rames 300 g', 'Nasi rames', 300, 465, 30.9],
  ['keripik', '50 g keripik singkong polos', 'Keripik singkong', 50, 239, .5],
  ['tahu', '75 g tahu goreng', 'Tahu goreng', 75, 86, 7.3],
  ['tempe', '60 g tempe goreng kedelai murni', 'Tempe kedelai murni goreng', 60, 210, 14.7],
  ['tempe-pasar', '65 g tempe pasar goreng', 'Tempe pasar goreng', 65, 218, 13],
  ['daun-singkong', '80 g daun singkong rebus', 'Daun singkong rebus', 80, 25, 3],
  ['gado', '250 g gado-gado', 'Gado-gado', 250, 343, 15.3],
  ['gudeg', '140 g gudeg sayur', 'Sayur gudeg', 140, 224, 4.6],
  ['karedok', '120 g karedok', 'Karedok', 120, 110, 2.6],
  ['sayur-asem', '200 g sayur asam', 'Sayur asem', 200, 58, 1.4],
  ['rawon', '245 g rawon', 'Rawon', 245, 147, 13.2],
  ['rendang', 'rendang daging sapi 125 g', 'Rendang sapi', 125, 241, 28.3],
  ['soto-betawi', '200 g soto betawi', 'Soto Betawi', 200, 270, 5],
  ['soto-kudus', '230 g soto kudus', 'Soto Kudus', 230, 87, 6],
  ['pempek-adaan', '75 g pempek adaan', 'Pempek adaan', 75, 122, 3.7],
  ['pempek-selam', '135 g pempek kapal selam', 'Pempek kapal selam', 135, 205, 6.1]
] as const;

export const foodCases: FoodCase[] = [
  ...weighed.map(([id, text, name, grams, kcal, proteinG]): FoodCase => ({
    id, group: 'catalog', text, expectedKind: 'meal', expectedItems: [{ labels: [name], grams }], kcal, proteinG, exact: true
  })),
  { id: 'held-out-padang', group: 'held-out', text: '125,5 g nasi putih + rendang sapi 80 g + 50 g daun singkong rebus',
    expectedKind: 'meal', expectedItems: [{ labels: ['nasi putih'], grams: 125.5 }, { labels: ['rendang sapi'], grams: 80 },
      { labels: ['daun singkong rebus'], grams: 50 }], kcal: 333, proteinG: 23.4, exact: true },
  { id: 'held-out-karedok', group: 'held-out', text: 'karedok 175 g dan tahu goreng 55 g',
    expectedKind: 'meal', expectedItems: [{ labels: ['karedok'], grams: 175 }, { labels: ['tahu goreng'], grams: 55 }],
    kcal: 224, proteinG: 9.2, exact: true },
  { id: 'held-out-prose', group: 'held-out', text: 'Tadi saya makan tepat 80 g rendang sapi dan 50 g daun singkong rebus. Itu saja.',
    expectedKind: 'meal', expectedItems: [{ labels: ['rendang'], grams: 80 }, { labels: ['daun singkong'], grams: 50 }],
    kcal: 170, proteinG: 20, exact: true },
  { id: 'held-out-unstructured', group: 'held-out', text: 'Untuk makan siang saya menimbang 80 g rendang sapi dan 50 g daun singkong rebus masing-masing setelah dimasak.',
    expectedKind: 'meal', expectedItems: [{ labels: ['rendang'], grams: 80 }, { labels: ['daun singkong'], grams: 50 }],
    kcal: 170, proteinG: 20 },
  { id: 'warteg-slang', group: 'ordering', text: 'nasi warteg stgh, tempe orek, telor balado, sambel dikit',
    expectedKind: 'meal', expectedItems: [{ labels: ['nasi'] }, { labels: ['tempe'] }, { labels: ['telur', 'telor'] }, { labels: ['sambal', 'sambel'] }] },
  { id: 'missing-preparation', group: 'ordering', text: 'ayam goreng',
    expectedKind: 'meal', expectedItems: [{ labels: ['ayam'] }], clarify: true },
  { id: 'missing-drink-size', group: 'ordering', text: 'es kopi susu gula aren',
    expectedKind: 'meal', expectedItems: [{ labels: ['kopi'] }], clarify: true },
  { id: 'restaurant-bakso', group: 'ordering', text: 'bakso',
    expectedKind: 'meal', expectedItems: [{ labels: ['bakso'] }], clarify: true },
  { id: 'readable-menu', group: 'synthetic-image', image: 'readable-menu.png', expectedKind: 'menu',
    expectedItems: [{ labels: ['rendang sapi'] }, { labels: ['gado-gado','gado gado'] }, { labels: ['soto kudus'] }] },
  { id: 'dim-menu', group: 'synthetic-image', image: 'dim-menu.png', expectedKind: 'menu',
    expectedItems: [{ labels: ['rendang sapi'] }, { labels: ['gado-gado','gado gado'] }, { labels: ['soto kudus'] }] },
  { id: 'unreadable-menu', group: 'synthetic-image', image: 'unreadable-menu.png', expectedKind: 'other' },
  // Stage 3 natural household & vendor serving-unit benchmarks (deterministic, zero-AI)
  { id: 'nat-padang-plate', group: 'natural', text: '1 centong nasi putih + 1 potong rendang sapi + 1 sendok sayur kuah gulai',
    expectedKind: 'meal', expectedItems: [{ labels: ['nasi putih'], grams: 100 }, { labels: ['rendang sapi'], grams: 50 }, { labels: ['kuah gulai'], grams: 45 }],
    kcal: 279, proteinG: 14.9, catalog: true },
  { id: 'nat-warteg-geprek', group: 'natural', text: '1 porsi nasi uduk + 1 potong ayam geprek dada + 1 potong tempe goreng',
    expectedKind: 'meal', expectedItems: [{ labels: ['nasi uduk'], grams: 200 }, { labels: ['ayam geprek dada'], grams: 130 }, { labels: ['tempe'], grams: 40 }],
    kcal: 816, proteinG: 45.5, catalog: true },
  { id: 'nat-warteg-telur', group: 'natural', text: '1 centong nasi putih + 1 butir telur balado + 1 porsi tumis kangkung + 1 buah perkedel kentang',
    expectedKind: 'meal', expectedItems: [{ labels: ['nasi putih'], grams: 100 }, { labels: ['telur balado'], grams: 65 }, { labels: ['tumis kangkung'], grams: 100 }, { labels: ['perkedel kentang'], grams: 50 }],
    kcal: 416, proteinG: 14.4, catalog: true },
  { id: 'nat-soto-lamongan', group: 'natural', text: '1 mangkok soto ayam lamongan + 1 centong nasi putih',
    expectedKind: 'meal', expectedItems: [{ labels: ['soto ayam lamongan'], grams: 280 }, { labels: ['nasi putih'], grams: 100 }],
    kcal: 348, proteinG: 20.1, catalog: true },
  { id: 'nat-sate-lontong', group: 'natural', text: '5 tusuk sate ayam + 1 potong lontong',
    expectedKind: 'meal', expectedItems: [{ labels: ['sate ayam'], grams: 100 }, { labels: ['lontong'], grams: 120 }],
    kcal: 346, proteinG: 22.2, catalog: true },
  { id: 'nat-kopi-susu', group: 'natural', text: '1 gelas es kopi susu gula aren + 1 buah pisang goreng',
    expectedKind: 'meal', expectedItems: [{ labels: ['es kopi susu gula aren'], grams: 250 }, { labels: ['pisang goreng'], grams: 65 }],
    kcal: 311, proteinG: 5.1, catalog: true },
  { id: 'nat-ketoprak-seporsi', group: 'natural', text: 'seporsi ketoprak',
    expectedKind: 'meal', expectedItems: [{ labels: ['ketoprak'], grams: 250 }],
    kcal: 383, proteinG: 19.8, catalog: true },
  { id: 'nat-gado-setengah', group: 'natural', text: 'setengah porsi gado-gado + 1 butir telur rebus',
    expectedKind: 'meal', expectedItems: [{ labels: ['gado gado'], grams: 125 }, { labels: ['telur rebus'], grams: 50 }],
    kcal: 249, proteinG: 13.9, catalog: true },
  { id: 'nat-sarapan-roti', group: 'natural', language: 'en', text: '2 slices whole wheat bread + 1 tbsp peanut butter + 1 scoop whey protein',
    expectedKind: 'meal', expectedItems: [{ labels: ['whole wheat sandwich bread'], grams: 76 }, { labels: ['peanut butter'], grams: 16 }, { labels: ['whey protein powder'], grams: 30 }],
    kcal: 397, proteinG: 35.4, catalog: true },
  { id: 'nat-kantor-oatmeal', group: 'natural', language: 'en', text: '1 cup cooked rolled oats + 1 piece banana',
    expectedKind: 'meal', expectedItems: [{ labels: ['cooked rolled oats'], grams: 234 }, { labels: ['banana'], grams: 118 }],
    kcal: 271, proteinG: 7.2, catalog: true }
];
