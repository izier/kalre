export interface FoodServing {
  units: readonly string[];
  grams: number;
  label: { id: string; en: string };
  countable?: boolean;
}

interface IndonesianFood {
  code: string;
  page: number;
  names: readonly [indonesian: string, english: string, ...aliases: string[]];
  preparation: { id: string; en: string };
  // TKPI order per 100 g edible portion. An omitted fiber value means the source cell is blank.
  per100g: readonly [kcal: number, protein: number, fat: number, carbs: number, fiber?: number];
  servings?: readonly FoodServing[];
}

// Kemenkes, TKPI 2017. Page numbers are PDF page numbers, including front matter.
// https://repository.kemkes.go.id/book/777
export const indonesianFoods: readonly IndonesianFood[] = [
  { code: 'AP058', page: 19, names: ['Klepon', 'Klepon rice cakes', 'kelepon'],
    preparation: { id: 'Kue berisi gula merah dengan kelapa.', en: 'Palm sugar-filled rice cakes with grated coconut.' },
    per100g: [215, 3.7, 3.7, 41.8, 1],
    servings: [
      { units: ['butir', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 20, label: { id: 'butir', en: 'piece' }, countable: true },
      { units: ['porsi', 'serving', 'servings', 'bungkus', 'pack'], grams: 100, label: { id: 'porsi', en: 'serving' } }
    ] },
  { code: 'AP060', page: 19, names: ['Ketoprak', 'Ketoprak with peanut sauce'],
    preparation: { id: 'Hidangan ketupat, tahu, bihun, tauge, dan saus kacang.', en: 'Rice cake, tofu, vermicelli, sprouts and peanut sauce.' },
    per100g: [153, 7.9, 7.7, 13, 2.9],
    servings: [{ units: ['porsi', 'piring', 'bungkus', 'serving', 'servings', 'plate'], grams: 250, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'AP061', page: 19, names: ['Ketupat Kandangan', 'Kandangan rice cake dish'],
    preparation: { id: 'Sajian ketupat Kandangan dengan kuah santan.', en: 'Kandangan rice cake dish with coconut gravy.' },
    per100g: [109, 2.2, 5.2, 13.4],
    servings: [{ units: ['porsi', 'piring', 'serving', 'servings', 'plate'], grams: 250, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'AP086', page: 20, names: ['Mi bakso', 'Meatball noodles', 'mie bakso'],
    preparation: { id: 'Sajian mi bakso, bukan bakso tanpa mi.', en: 'Prepared meatball noodles.' },
    per100g: [114, 5.3, 3, 16.4, .1],
    servings: [{ units: ['mangkok', 'mangkuk', 'porsi', 'bowl', 'bowls', 'serving', 'servings'], grams: 350, label: { id: 'mangkok', en: 'bowl' } }] },
  { code: 'AP090', page: 20, names: ['Nasi gurih', 'Nasi gurih coconut rice', 'nasi gurih medan'],
    preparation: { id: 'Nasi gurih dimasak dengan santan.', en: 'Nasi gurih cooked with coconut milk.' },
    per100g: [190, 4.7, 7.5, 26, .7],
    servings: [
      { units: ['centong', 'scoop', 'scoops'], grams: 100, label: { id: 'centong', en: 'scoop' } },
      { units: ['porsi', 'piring', 'bungkus', 'serving', 'servings', 'plate'], grams: 200, label: { id: 'porsi', en: 'serving' } }
    ] },
  { code: 'AP091', page: 20, names: ['Nasi minyak', 'Nasi minyak seasoned rice'],
    preparation: { id: 'Nasi berbumbu dengan minyak atau samin.', en: 'Seasoned rice prepared with oil or ghee.' },
    per100g: [207, 3.5, 5, 37.1, .8],
    servings: [{ units: ['porsi', 'piring', 'serving', 'servings', 'plate'], grams: 200, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'AP092', page: 20, names: ['Nasi rames', 'Nasi rames mixed rice', 'nasi ramas', 'nasi campur rames'],
    preparation: { id: 'Sajian nasi campur dalam tabel. Lauk tiap penjual bisa berbeda.', en: 'The published mixed-rice dish. Vendor sides vary.' },
    per100g: [155, 10.3, 4.2, 19.1],
    servings: [{ units: ['porsi', 'piring', 'bungkus', 'serving', 'servings', 'plate'], grams: 300, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'BP037', page: 24, names: ['Keripik singkong', 'Cassava chips', 'keripik singkong polos'],
    preparation: { id: 'Keripik singkong varian polos.', en: 'Plain cassava chips.' },
    per100g: [478, .9, 20.7, 72, 2],
    servings: [
      { units: ['genggam', 'handful', 'cup'], grams: 25, label: { id: 'genggam', en: 'handful' } },
      { units: ['bungkus', 'bks', 'porsi', 'pack', 'bag', 'serving'], grams: 50, label: { id: 'bungkus', en: 'pack' } }
    ] },
  { code: 'CP062', page: 32, names: ['Tahu goreng', 'Fried tofu'],
    preparation: { id: 'Tahu goreng tanpa isian yang dicatat terpisah.', en: 'Fried tofu entry without a separate filling.' },
    per100g: [115, 9.7, 8.5, 2.5, .1],
    servings: [{ units: ['potong', 'ptg', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 55, label: { id: 'potong', en: 'piece' }, countable: true }] },
  { code: 'CP076', page: 32, names: ['Tempe kedelai murni goreng', 'Fried pure soybean tempeh', 'tempe goreng kedelai murni', 'tempe goreng'],
    preparation: { id: 'Tempe dari kedelai murni, digoreng.', en: 'Fried tempeh made from soybeans.' },
    per100g: [350, 24.5, 26.6, 10.4, 4.2],
    servings: [{ units: ['potong', 'ptg', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 40, label: { id: 'potong', en: 'piece' }, countable: true }] },
  { code: 'CP083', page: 33, names: ['Tempe pasar goreng', 'Fried market tempeh'],
    preparation: { id: 'Tempe pasar yang digoreng.', en: 'Fried market-style tempeh.' },
    per100g: [336, 20, 28, 7.8, 3.4],
    servings: [{ units: ['potong', 'ptg', 'pcs', 'pc', 'piece', 'pieces'], grams: 40, label: { id: 'potong', en: 'piece' }, countable: true }] },
  { code: 'DP008', page: 41, names: ['Daun singkong rebus', 'Boiled cassava leaves', 'sayur daun singkong'],
    preparation: { id: 'Daun singkong direbus, tanpa kuah santan dalam entri ini.', en: 'Boiled cassava leaves without coconut gravy in this entry.' },
    per100g: [31, 3.7, .6, 4.8, 1.6],
    servings: [{ units: ['porsi', 'sendok sayur', 'centong', 'serving', 'cup'], grams: 60, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'DP031', page: 42, names: ['Gado-gado', 'Gado-gado salad'],
    preparation: { id: 'Sajian gado-gado dalam tabel. Takaran saus dan pelengkap bisa berbeda.', en: 'The published gado-gado dish. Sauce and sides vary.' },
    per100g: [137, 6.1, 3.2, 21, 1.1],
    servings: [{ units: ['porsi', 'piring', 'bungkus', 'serving', 'servings', 'plate'], grams: 250, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'DP032', page: 42, names: ['Sayur gudeg', 'Gudeg jackfruit dish', 'gudeg sayur', 'gudeg'],
    preparation: { id: 'Sayur gudeg. Catat nasi dan lauk terpisah.', en: 'Gudeg jackfruit dish. Log separate rice and sides separately.' },
    per100g: [160, 3.3, 9.2, 16, 2.3],
    servings: [{ units: ['porsi', 'sendok sayur', 'serving', 'cup'], grams: 120, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'DP037', page: 42, names: ['Karedok', 'Karedok salad', 'sayur karedok'],
    preparation: { id: 'Sayuran mentah dengan bumbu kacang.', en: 'Raw vegetables with peanut dressing.' },
    per100g: [92, 2.2, 3.3, 14.1, 1.4],
    servings: [{ units: ['porsi', 'piring', 'serving', 'servings', 'plate'], grams: 200, label: { id: 'porsi', en: 'serving' } }] },
  { code: 'DP047', page: 42, names: ['Sayur asem', 'Sayur asem vegetable soup', 'sayur asam'],
    preparation: { id: 'Sayur berkuah asam.', en: 'Vegetables in a sour broth.' },
    per100g: [29, .7, .6, 5, .6],
    servings: [
      { units: ['sendok sayur', 'centong', 'cup'], grams: 100, label: { id: 'sendok sayur', en: 'ladle' } },
      { units: ['mangkok', 'mangkuk', 'porsi', 'bowl', 'serving'], grams: 200, label: { id: 'mangkok', en: 'bowl' } }
    ] },
  { code: 'FP061', page: 54, names: ['Rawon', 'Rawon beef soup', 'nasi rawon tanpa nasi'],
    preparation: { id: 'Rawon sapi dengan kuah, tanpa nasi dalam entri ini.', en: 'Rawon beef soup. Separate rice is outside this entry.' },
    per100g: [60, 5.4, 2.5, 4],
    servings: [{ units: ['mangkok', 'mangkuk', 'porsi', 'bowl', 'serving'], grams: 250, label: { id: 'mangkok', en: 'bowl' } }] },
  { code: 'FP062', page: 54, names: ['Rendang sapi', 'Beef rendang', 'rendang daging sapi', 'rendang'],
    preparation: { id: 'Rendang sapi matang. Catat nasi dan lauk lain terpisah.', en: 'Prepared beef rendang. Log rice and other sides separately.' },
    per100g: [193, 22.6, 7.9, 7.8, 0],
    servings: [
      { units: ['potong', 'ptg', 'pcs', 'pc', 'piece', 'pieces'], grams: 50, label: { id: 'potong', en: 'piece' }, countable: true },
      { units: ['porsi', 'serving', 'servings'], grams: 80, label: { id: 'porsi', en: 'serving' } }
    ] },
  { code: 'FP076', page: 55, names: ['Soto Betawi', 'Soto Betawi soup'],
    preparation: { id: 'Soto Betawi siap saji. Variasi kuah dan lauk memengaruhi nilai.', en: 'Prepared Soto Betawi. Broth and sides vary.' },
    per100g: [135, 2.5, 8.8, 11.5, .5],
    servings: [{ units: ['mangkok', 'mangkuk', 'porsi', 'bowl', 'serving'], grams: 250, label: { id: 'mangkok', en: 'bowl' } }] },
  { code: 'FP078', page: 55, names: ['Soto Kudus', 'Soto Kudus soup'],
    preparation: { id: 'Soto Kudus berkuah.', en: 'Soto Kudus soup with broth.' },
    per100g: [38, 2.6, 2.3, 1.8, .2],
    servings: [{ units: ['mangkok', 'mangkuk', 'porsi', 'bowl', 'serving'], grams: 250, label: { id: 'mangkok', en: 'bowl' } }] },
  { code: 'GP077', page: 62, names: ['Pempek adaan', 'Pempek adaan fish cake'],
    preparation: { id: 'Pempek adaan siap saji.', en: 'Prepared pempek adaan fish cake.' },
    per100g: [162, 4.9, 3, 27.8],
    servings: [{ units: ['buah', 'biji', 'potong', 'ptg', 'pcs', 'pc', 'piece', 'pieces'], grams: 55, label: { id: 'buah', en: 'piece' }, countable: true }] },
  { code: 'GP079', page: 63, names: ['Pempek kapal selam', 'Pempek kapal selam with egg'],
    preparation: { id: 'Pempek kapal selam berisi telur.', en: 'Egg-filled pempek kapal selam.' },
    per100g: [152, 4.5, 2.3, 28.2],
    servings: [{ units: ['buah', 'porsi', 'pcs', 'pc', 'piece', 'serving'], grams: 140, label: { id: 'buah', en: 'piece' }, countable: true }] }
];
