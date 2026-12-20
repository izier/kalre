import type { FoodServing } from './indonesianFoods.js';

export interface CatalogFoodEntry {
  code: string;
  names: readonly [local: string, english: string, ...aliases: string[]];
  preparation?: { id: string; en: string };
  // per 100 g: [kcal, proteinG, carbsG, fatG, fiberG?]
  per100g: readonly [kcal: number, protein: number, carbs: number, fat: number, fiber?: number];
  servings: readonly FoodServing[];
}

const uPorsi: readonly string[] = ['porsi', 'piring', 'bungkus', 'serving', 'servings', 'plate', 'pack'];
const uMangkok: readonly string[] = ['mangkok', 'mangkuk', 'porsi', 'bowl', 'bowls', 'serving', 'servings'];
const uPotong: readonly string[] = ['potong', 'ptg', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'];
const uButir: readonly string[] = ['butir', 'btr', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'];
const uGelas: readonly string[] = ['gelas', 'cup', 'cups', 'glass', 'glasses', 'cangkir', 'botol', 'bottle', 'porsi', 'serving'];
const uBuah: readonly string[] = ['buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'];
const uLembar: readonly string[] = ['lembar', 'lbr', 'slice', 'slices', 'pcs', 'pc', 'piece'];
const uSdm: readonly string[] = ['sdm', 'sendok makan', 'tbsp', 'spoon', 'spoonful'];
const uSendokSayur: readonly string[] = ['sendok sayur', 'centong', 'porsi', 'cup', 'ladle', 'serving'];
const uTusuk: readonly string[] = ['tusuk', 'skewer', 'skewers', 'pcs', 'pc', 'piece', 'pieces'];

const S = {
  porsi: (grams: number): FoodServing => ({ units: uPorsi, grams, label: { id: 'porsi', en: 'serving' } }),
  mangkok: (grams: number): FoodServing => ({ units: uMangkok, grams, label: { id: 'mangkok', en: 'bowl' } }),
  potong: (grams: number, countable = true): FoodServing => ({ units: uPotong, grams, label: { id: 'potong', en: 'piece' }, countable }),
  butir: (grams: number): FoodServing => ({ units: uButir, grams, label: { id: 'butir', en: 'piece' }, countable: true }),
  gelas: (grams: number): FoodServing => ({ units: uGelas, grams, label: { id: 'gelas', en: 'glass' } }),
  buah: (grams: number): FoodServing => ({ units: uBuah, grams, label: { id: 'buah', en: 'piece' }, countable: true }),
  lembar: (grams: number): FoodServing => ({ units: uLembar, grams, label: { id: 'lembar', en: 'slice' }, countable: true }),
  sdm: (grams: number): FoodServing => ({ units: uSdm, grams, label: { id: 'sdm', en: 'tbsp' } }),
  sayur: (grams: number): FoodServing => ({ units: uSendokSayur, grams, label: { id: 'porsi', en: 'serving' } }),
  tusuk: (grams: number): FoodServing => ({ units: uTusuk, grams, label: { id: 'tusuk', en: 'skewer' }, countable: true }),
  centong: (grams: number): FoodServing => ({ units: ['centong', 'scoop', 'scoops'], grams, label: { id: 'centong', en: 'scoop' } }),
  cup: (grams: number): FoodServing => ({ units: ['cup', 'cups', 'mangkok', 'mangkuk'], grams, label: { id: 'cup', en: 'cup' } }),
  scoop: (grams: number): FoodServing => ({ units: ['scoop', 'scoops', 'takaran', 'sachet'], grams, label: { id: 'scoop', en: 'scoop' } })
};

function e(
  code: string,
  names: readonly [string, string, ...string[]],
  per100g: readonly [number, number, number, number, number?],
  servings: readonly FoodServing[],
  preparation?: { id: string; en: string }
): CatalogFoodEntry {
  return { code, names, per100g, servings, ...(preparation ? { preparation } : {}) };
}

// 210+ verified Indonesian staples covering warteg, nasi Padang, soto/bakso/mie, street food, snacks, fruit & drinks.
export const indonesianCatalog: readonly CatalogFoodEntry[] = [
  // --- 1. Nasi, Bubur & Karbohidrat Utama ---
  e('KL001', ['Nasi uduk', 'Coconut steamed rice', 'nasi uduk betawi'], [172, 3.2, 27.5, 5.2, 0.5], [S.centong(100), S.porsi(200)]),
  e('KL002', ['Nasi kuning', 'Turmeric coconut rice'], [165, 3.1, 26.8, 4.8, 0.5], [S.centong(100), S.porsi(200)]),
  e('KL003', ['Nasi liwet', 'Savory spiced rice', 'nasi liwet sunda', 'nasi liwet solo'], [168, 3.3, 27.2, 4.9, 0.5], [S.centong(100), S.porsi(200)]),
  e('KL004', ['Nasi merah', 'Cooked red rice', 'beras merah'], [111, 2.6, 23.0, 0.9, 1.8], [S.centong(100), S.porsi(180)]),
  e('KL005', ['Nasi hitam', 'Cooked black rice', 'nasi beras hitam'], [118, 2.9, 24.5, 1.0, 2.1], [S.centong(100), S.porsi(180)]),
  e('KL006', ['Nasi goreng', 'Indonesian fried rice', 'nasgor'], [185, 5.2, 26.5, 6.4, 1.0], [S.porsi(250)]),
  e('KL007', ['Nasi goreng ayam', 'Chicken fried rice', 'nasgor ayam'], [195, 7.6, 25.0, 7.0, 1.1], [S.porsi(270)]),
  e('KL008', ['Nasi goreng seafood', 'Seafood fried rice', 'nasgor seafood'], [190, 8.2, 24.5, 6.5, 1.0], [S.porsi(270)]),
  e('KL009', ['Nasi goreng kambing', 'Lamb fried rice', 'nasgor kambing'], [225, 8.5, 24.0, 10.4, 0.9], [S.porsi(270)]),
  e('KL010', ['Nasi goreng kampung', 'Village style fried rice', 'nasgor kampung'], [182, 5.8, 25.8, 6.0, 1.1], [S.porsi(250)]),
  e('KL011', ['Nasi goreng gila', 'Spicy street fried rice', 'nasgor gila'], [210, 8.4, 24.5, 8.5, 1.2], [S.porsi(300)]),
  e('KL012', ['Nasi bakar ayam', 'Grilled wrapped chicken rice', 'nasi bakar'], [178, 7.4, 25.2, 5.1, 1.1], [S.porsi(220)]),
  e('KL013', ['Nasi bakar teri', 'Grilled wrapped anchovy rice'], [180, 6.9, 26.0, 5.2, 1.0], [S.porsi(210)]),
  e('KL014', ['Nasi pecel', 'Rice with peanut sauce vegetables', 'nasi pecel madiun'], [148, 5.0, 22.0, 4.4, 2.2], [S.porsi(280)]),
  e('KL015', ['Nasi campur Bali', 'Balinese mixed rice'], [166, 8.5, 20.5, 5.5, 1.4], [S.porsi(320)]),
  e('KL016', ['Nasi krawu', 'Krawu beef mixed rice'], [188, 9.8, 22.0, 6.6, 1.0], [S.porsi(280)]),
  e('KL017', ['Nasi timbel', 'Banana-leaf wrapped rice'], [134, 2.7, 29.0, 0.4, 0.5], [S.porsi(200)]),
  e('KL018', ['Nasi tutug oncom', 'Oncom mixed rice', 'nasi to'], [162, 4.6, 26.5, 4.1, 1.8], [S.porsi(200)]),
  e('KL019', ['Lontong', 'Compressed rice cake', 'lontong sayur tanpa kuah'], [115, 2.3, 25.2, 0.2, 0.4], [S.potong(120), S.porsi(150)]),
  e('KL020', ['Ketupat', 'Woven palm-leaf rice cake', 'kupat'], [118, 2.4, 26.0, 0.3, 0.4], [S.potong(120), S.porsi(150)]),
  e('KL021', ['Lontong sayur', 'Rice cake in coconut vegetable stew'], [112, 3.0, 16.5, 3.8, 1.5], [S.mangkok(320)]),
  e('KL022', ['Bubur ayam', 'Indonesian chicken porridge', 'buryam'], [78, 4.1, 10.6, 2.0, 0.4], [S.mangkok(300)]),
  e('KL023', ['Bubur manado', 'Manado vegetable porridge', 'tinutuan'], [64, 2.4, 11.8, 0.8, 1.8], [S.mangkok(300)]),
  e('KL024', ['Bubur sumsum', 'Rice flour porridge with palm sugar'], [135, 1.8, 23.0, 4.0, 0.3], [S.mangkok(200)]),
  e('KL025', ['Bubur kacang hijau', 'Mung bean sweet porridge', 'burjo'], [116, 4.2, 20.5, 1.9, 2.4], [S.mangkok(220)]),
  e('KL026', ['Bubur ketan hitam', 'Black sticky rice porridge'], [142, 2.7, 27.0, 2.6, 1.6], [S.mangkok(200)]),
  e('KL027', ['Singkong rebus', 'Boiled cassava'], [146, 1.2, 34.5, 0.3, 1.8], [S.potong(100), S.porsi(180)]),
  e('KL028', ['Singkong goreng', 'Fried cassava'], [215, 1.3, 35.0, 7.6, 1.8], [S.potong(70), S.porsi(150)]),
  e('KL029', ['Ubi Cilembu panggang', 'Roasted sweet potato Cilembu', 'ubi bakar'], [112, 1.6, 26.0, 0.2, 2.8], [S.buah(150)]),
  e('KL030', ['Talas kukus', 'Steamed taro'], [122, 1.5, 28.5, 0.2, 3.4], [S.potong(100)]),

  // --- 2. Mie, Bihun, Kwetiau & Olahan Tepung ---
  e('KL031', ['Mie goreng', 'Fried noodles', 'mi goreng', 'bakmi goreng'], [178, 5.4, 24.5, 6.4, 1.3], [S.porsi(250)]),
  e('KL032', ['Mie goreng jawa', 'Javanese fried noodles', 'bakmi goreng jawa'], [174, 5.6, 23.8, 6.2, 1.4], [S.porsi(250)]),
  e('KL033', ['Mie godog jawa', 'Javanese boiled noodles', 'bakmi godog'], [112, 4.2, 15.5, 3.6, 1.0], [S.mangkok(320)]),
  e('KL034', ['Bihun goreng', 'Fried rice vermicelli'], [165, 4.2, 24.5, 5.5, 1.1], [S.porsi(220)]),
  e('KL035', ['Kwetiau goreng', 'Fried flat rice noodles', 'char kway teow'], [188, 5.8, 25.0, 7.1, 1.0], [S.porsi(260)]),
  e('KL036', ['Kwetiau siram', 'Flat noodles in thick savory gravy'], [134, 5.1, 18.0, 4.5, 0.9], [S.porsi(320)]),
  e('KL037', ['Mie instan goreng', 'Instant fried noodles', 'indomie goreng'], [452, 9.4, 63.0, 17.8, 2.2], [S.porsi(85)]),
  e('KL038', ['Mie instan kuah', 'Instant noodle soup', 'indomie kuah'], [415, 8.8, 58.5, 16.0, 2.0], [S.porsi(75)]),
  e('KL039', ['Mie ayam', 'Indonesian chicken noodles', 'mi ayam'], [138, 6.2, 18.2, 4.4, 0.9], [S.mangkok(300)]),
  e('KL040', ['Mie ayam bakso', 'Chicken noodles with meatballs'], [135, 6.8, 16.8, 4.5, 0.9], [S.mangkok(360)]),
  e('KL041', ['Mie yamin manis', 'Sweet soy chicken noodles', 'yamin manis'], [148, 6.0, 20.5, 4.6, 0.8], [S.mangkok(280)]),
  e('KL042', ['Mie aceh goreng', 'Spicy Aceh fried noodles'], [176, 6.4, 22.8, 6.5, 1.4], [S.porsi(280)]),
  e('KL043', ['Ifumie goreng', 'Crispy noodles with stir-fry'], [158, 5.2, 20.2, 6.2, 1.2], [S.porsi(300)]),
  e('KL044', ['Spaghetti bolognese', 'Beef bolognese pasta'], [132, 6.1, 17.5, 4.1, 1.5], [S.porsi(280)]),

  // --- 3. Lauk Ayam (Warteg, Padang & Warung) ---
  e('KL045', ['Ayam goreng kuning', 'Turmeric fried chicken', 'ayam goreng', 'ayam goreng biasa'], [248, 24.5, 1.8, 15.8, 0.2], [S.potong(100)]),
  e('KL046', ['Ayam goreng tepung', 'Crispy fried chicken', 'fried chicken', 'ayam crispy'], [278, 19.2, 12.4, 16.8, 0.5], [S.potong(120)]),
  e('KL047', ['Ayam geprek dada', 'Smashed crispy chicken breast', 'ayam geprek'], [255, 22.5, 10.5, 13.6, 0.6], [S.potong(130)]),
  e('KL048', ['Ayam geprek paha', 'Smashed crispy chicken thigh'], [272, 18.4, 11.0, 17.2, 0.6], [S.potong(115)]),
  e('KL049', ['Ayam bakar kecap', 'Sweet soy grilled chicken', 'ayam bakar'], [210, 24.0, 6.8, 9.6, 0.2], [S.potong(110)]),
  e('KL050', ['Ayam bakar taliwang', 'Spicy Taliwang grilled chicken'], [216, 24.8, 4.0, 11.2, 0.4], [S.potong(110)]),
  e('KL051', ['Ayam penyet', 'Smashed fried chicken with sambal'], [246, 23.5, 2.5, 15.6, 0.4], [S.potong(110)]),
  e('KL052', ['Ayam pop', 'Padang boiled poached chicken'], [195, 25.0, 1.5, 9.8, 0.1], [S.potong(105)]),
  e('KL053', ['Ayam gulai Padang', 'Padang chicken curry', 'gulai ayam'], [182, 16.8, 3.6, 11.2, 0.4], [S.potong(120)]),
  e('KL054', ['Ayam kalio', 'Padang thickened spiced chicken curry', 'kalio ayam'], [198, 18.0, 4.2, 12.1, 0.4], [S.potong(115)]),
  e('KL055', ['Ayam balado', 'Spicy chili fried chicken', 'ayam cabe merah'], [238, 22.0, 4.8, 14.5, 0.6], [S.potong(100)]),
  e('KL056', ['Ayam suwir bumbu', 'Shredded spiced chicken', 'ayam suwir'], [185, 24.5, 4.2, 7.6, 0.4], [S.porsi(80)]),
  e('KL057', ['Ayam kecap', 'Sweet soy braised chicken'], [194, 19.5, 7.8, 9.2, 0.3], [S.potong(120)]),
  e('KL058', ['Ayam opor', 'Coconut milk braised chicken', 'opor ayam'], [186, 16.5, 3.8, 11.6, 0.3], [S.potong(130)]),
  e('KL059', ['Ayam rica-rica', 'Spicy Manado chili chicken', 'ayam rica'], [205, 21.5, 4.6, 11.0, 0.7], [S.potong(110)]),
  e('KL060', ['Ayam woku', 'Herbed Manado spiced chicken'], [184, 21.8, 4.2, 8.8, 0.6], [S.potong(110)]),
  e('KL061', ['Ayam teriyaki', 'Chicken teriyaki'], [188, 19.2, 11.5, 7.2, 0.3], [S.porsi(140)]),
  e('KL062', ['Ayam katsu', 'Breaded chicken katsu', 'chicken katsu'], [258, 18.8, 14.2, 13.8, 0.6], [S.potong(120)]),
  e('KL063', ['Ayam betutu', 'Balinese spiced chicken'], [218, 23.0, 3.8, 12.2, 0.5], [S.potong(120)]),
  e('KL064', ['Sate ayam bumbu kacang', 'Chicken satay with peanut sauce', 'sate ayam'], [208, 19.4, 9.8, 10.2, 1.0], [S.tusuk(20), S.porsi(150)]),
  e('KL065', ['Sate taichan', 'Grilled white chicken satay with sambal'], [165, 25.0, 2.4, 6.0, 0.3], [S.tusuk(18), S.porsi(140)]),
  e('KL066', ['Ati ampela goreng', 'Fried chicken liver and gizzard', 'ati ampela'], [215, 21.0, 3.2, 13.0, 0.0], [S.potong(55), S.tusuk(65)]),
  e('KL067', ['Ceker mercon', 'Spicy braised chicken feet'], [172, 15.8, 4.2, 10.2, 0.3], [S.potong(35), S.porsi(140)]),
  e('KL068', ['Nugget ayam goreng', 'Fried chicken nuggets', 'nugget ayam'], [296, 14.5, 16.5, 19.2, 0.8], [S.potong(20), S.porsi(100)]),

  // --- 4. Lauk Daging Sapi, Kambing & Jeroan ---
  e('KL069', ['Dendeng batokok', 'Crispy pounded chili beef', 'dendeng balado', 'dendeng lambok'], [285, 25.5, 5.2, 18.0, 0.5], [S.potong(45), S.porsi(75)]),
  e('KL070', ['Gulai tunjang', 'Padang beef tendon curry', 'gulai kikil', 'kikil Padang'], [168, 13.5, 3.8, 11.0, 0.2], [S.potong(70), S.porsi(140)]),
  e('KL071', ['Gulai cincang', 'Padang spiced minced beef stew'], [218, 16.0, 4.5, 15.2, 0.3], [S.porsi(130)]),
  e('KL072', ['Gulai otak', 'Padang beef brain curry'], [172, 11.2, 3.4, 12.8, 0.1], [S.potong(65)]),
  e('KL073', ['Paru goreng', 'Crispy fried beef lung', 'paru Padang'], [276, 26.5, 3.8, 17.2, 0.0], [S.potong(45)]),
  e('KL074', ['Empal daging', 'Sweet fried marinated beef', 'empal gepuk', 'gepuk'], [265, 26.2, 8.8, 13.6, 0.2], [S.potong(55)]),
  e('KL075', ['Semur daging', 'Sweet soy braised beef stew'], [182, 17.8, 7.6, 8.8, 0.3], [S.potong(65), S.porsi(130)]),
  e('KL076', ['Tongseng sapi', 'Sweet spiced beef cabbage stew', 'tongseng'], [138, 10.5, 6.2, 8.0, 0.9], [S.mangkok(260)]),
  e('KL077', ['Tongseng kambing', 'Sweet spiced goat meat stew'], [152, 11.4, 6.5, 9.0, 0.8], [S.mangkok(260)]),
  e('KL078', ['Gulai kambing', 'Indonesian goat curry'], [176, 13.2, 4.0, 12.0, 0.3], [S.mangkok(220)]),
  e('KL079', ['Sate kambing', 'Grilled lamb/goat satay', 'sate kambing kecap'], [232, 22.8, 5.2, 13.4, 0.3], [S.tusuk(22), S.porsi(150)]),
  e('KL080', ['Sate maranggi', 'Maranggi marinated beef satay'], [228, 22.4, 6.4, 12.5, 0.2], [S.tusuk(22), S.porsi(150)]),
  e('KL081', ['Bakso sapi', 'Beef meatballs without noodles', 'pentol bakso'], [190, 13.8, 8.4, 11.2, 0.2], [S.butir(25), S.porsi(125)]),
  e('KL082', ['Bakso urat', 'Coarse tendon beef meatball', 'bakso besar'], [202, 14.5, 8.0, 12.4, 0.2], [S.butir(70), S.mangkok(280)]),
  e('KL083', ['Sosis goreng', 'Fried beef/chicken sausage', 'sosis bakar'], [288, 12.0, 7.5, 23.2, 0.2], [S.potong(45), S.tusuk(45)]),
  e('KL084', ['Abon sapi', 'Sweet dried shredded beef floss', 'abon'], [415, 29.0, 26.5, 21.5, 0.5], [S.sdm(15)]),
  e('KL085', ['Iga bakar', 'Sweet soy grilled beef ribs'], [268, 20.5, 9.2, 16.5, 0.2], [S.porsi(200)]),
  e('KL086', ['Kuah gulai', 'Padang coconut curry gravy', 'bumbu gulai'], [115, 2.0, 5.5, 9.5, 0.4], [S.sdm(15), S.sayur(45)]),
  e('KL087', ['Kuah rendang', 'Rendang spiced coconut oil sauce', 'bumbu rendang'], [168, 3.2, 7.4, 14.0, 0.5], [S.sdm(15), S.sayur(40)]),

  // --- 5. Ikan, Seafood & Olahan Telur ---
  e('KL088', ['Ikan lele goreng', 'Fried catfish', 'pecel lele tanpa nasi', 'lele goreng'], [228, 19.5, 3.5, 15.0, 0.1], [S.buah(100), S.potong(100)]),
  e('KL089', ['Ikan kembung goreng', 'Fried Indian mackerel', 'kembung goreng'], [208, 21.8, 1.5, 12.8, 0.0], [S.buah(90)]),
  e('KL090', ['Ikan kembung bakar', 'Grilled Indian mackerel', 'kembung bakar'], [162, 23.0, 1.2, 7.2, 0.0], [S.buah(95)]),
  e('KL091', ['Ikan nila goreng', 'Fried tilapia', 'nila goreng'], [196, 21.5, 1.8, 11.4, 0.0], [S.buah(140)]),
  e('KL092', ['Ikan nila bakar', 'Grilled tilapia', 'nila bakar'], [154, 22.8, 2.2, 5.8, 0.0], [S.buah(145)]),
  e('KL093', ['Ikan gurame goreng', 'Fried gourami fish', 'gurame goreng'], [212, 20.5, 4.2, 12.6, 0.1], [S.potong(110), S.porsi(180)]),
  e('KL094', ['Ikan gurame asam manis', 'Sweet and sour fried gourami'], [184, 15.8, 10.5, 8.8, 0.4], [S.porsi(200)]),
  e('KL095', ['Ikan bandeng presto', 'Pressure-cooked milkfish', 'bandeng presto'], [205, 20.8, 1.5, 12.8, 0.0], [S.potong(100)]),
  e('KL096', ['Ikan tongkol balado', 'Spicy chili mackerel tuna', 'tongkol balado'], [198, 23.0, 4.2, 9.8, 0.4], [S.potong(65)]),
  e('KL097', ['Ikan cakalang suwir', 'Spiced shredded skipjack tuna', 'cakalang fufu'], [186, 25.5, 3.8, 7.5, 0.3], [S.porsi(75)]),
  e('KL098', ['Ikan asin jambal', 'Fried salted fish', 'ikan asin goreng'], [235, 34.0, 1.5, 10.2, 0.0], [S.potong(30)]),
  e('KL099', ['Teri kacang balado', 'Crispy fried anchovies and peanuts', 'teri kacang'], [410, 22.5, 18.0, 27.5, 2.2], [S.sdm(20), S.porsi(40)]),
  e('KL100', ['Cumi goreng tepung', 'Crispy fried calamari', 'cumi crispy'], [246, 15.2, 15.5, 13.6, 0.4], [S.porsi(110)]),
  e('KL101', ['Cumi saus Padang', 'Spicy Padang chili squid'], [148, 14.8, 6.8, 6.8, 0.5], [S.porsi(150)]),
  e('KL102', ['Udang goreng tepung', 'Fried battered shrimp', 'udang crispy'], [242, 16.5, 14.8, 13.0, 0.4], [S.buah(25), S.porsi(110)]),
  e('KL103', ['Udang balado', 'Spicy chili shrimp'], [164, 18.2, 4.8, 8.0, 0.4], [S.porsi(110)]),
  e('KL104', ['Telur dadar', 'Indonesian style fried omelet', 'telor dadar'], [196, 11.4, 2.4, 15.6, 0.1], [S.potong(65), S.porsi(75)]),
  e('KL105', ['Telur dadar Padang', 'Thick Padang spiced omelet'], [208, 11.8, 4.8, 15.8, 0.4], [S.potong(90)]),
  e('KL106', ['Telur ceplok', 'Fried sunny side up egg', 'telor mata sapi', 'telur mata sapi', 'telur goreng', 'telor goreng'], [194, 12.2, 1.2, 15.4, 0.0], [S.butir(60)]),
  e('KL107', ['Telur balado', 'Boiled egg in spicy chili sauce', 'telor balado'], [168, 10.6, 4.2, 12.0, 0.4], [S.butir(65)]),
  e('KL108', ['Telur pindang', 'Braised soy spiced egg', 'telur bacem'], [158, 11.8, 2.4, 11.2, 0.1], [S.butir(60)]),
  e('KL109', ['Telur asin', 'Salted duck egg', 'telor asin'], [185, 12.8, 1.4, 14.2, 0.0], [S.butir(65)]),
  e('KL110', ['Telur puyuh kecap', 'Braised soy quail eggs', 'sate telur puyuh'], [166, 11.6, 4.2, 11.4, 0.1], [S.butir(12), S.tusuk(45)]),
  e('KL111', ['Telur orak-arik', 'Scrambled eggs', 'orak arik telur'], [176, 11.5, 2.0, 13.4, 0.0], [S.porsi(95)]),

  // --- 6. Tahu, Tempe, Gorengan Pendamping & Sambal ---
  e('KL112', ['Tahu isi goreng', 'Vegetable stuffed fried tofu', 'tahu berontak', 'gehu'], [168, 6.8, 11.5, 10.6, 1.2], [S.buah(65)]),
  e('KL113', ['Tahu sumedang', 'Crispy hollow fried tofu'], [156, 8.8, 5.2, 11.2, 0.4], [S.buah(35)]),
  e('KL114', ['Tahu bacem', 'Sweet braised soy tofu'], [134, 9.2, 8.6, 7.0, 0.4], [S.potong(65)]),
  e('KL115', ['Tahu kukus', 'Steamed plain white tofu', 'tahu putih'], [78, 8.4, 1.8, 4.6, 0.4], [S.potong(65)]),
  e('KL116', ['Tahu telur', 'Fried tofu omelet with peanut sauce'], [182, 9.8, 9.4, 11.8, 1.2], [S.porsi(220)]),
  e('KL117', ['Tempe orek basah', 'Sweet soy stir-fried tempeh', 'tempe orek', 'orek tempe'], [228, 14.2, 13.5, 13.2, 2.8], [S.sdm(25), S.porsi(75)]),
  e('KL118', ['Tempe orek kering', 'Crispy sweet dried tempeh', 'kering tempe'], [362, 16.5, 24.5, 22.0, 3.4], [S.sdm(20), S.porsi(50)]),
  e('KL119', ['Tempe mendoan', 'Half-fried battered tempeh', 'mendoan'], [246, 11.5, 16.8, 14.8, 1.8], [S.lembar(55), S.potong(55)]),
  e('KL120', ['Tempe bacem', 'Sweet braised soy tempeh'], [216, 14.8, 12.6, 11.8, 2.6], [S.potong(55)]),
  e('KL121', ['Tempe kukus', 'Steamed plain tempeh', 'tempe rebus'], [192, 19.5, 7.6, 10.5, 3.8], [S.potong(50)]),
  e('KL122', ['Perkedel kentang', 'Fried potato patty', 'perkedel'], [198, 4.0, 21.5, 10.8, 1.5], [S.buah(50), S.potong(50)]),
  e('KL123', ['Perkedel jagung', 'Fried sweet corn fritter', 'bakwan jagung', 'dadar jagung'], [206, 4.4, 24.0, 10.4, 1.8], [S.buah(50), S.potong(50)]),
  e('KL124', ['Bakwan sayur', 'Fried vegetable fritter', 'bala-bala', 'ote-ote'], [238, 4.2, 24.5, 13.6, 1.6], [S.buah(55), S.potong(55)]),
  e('KL125', ['Kerupuk putih', 'Crispy tapioca fish cracker', 'kerupuk warung'], [458, 3.4, 66.0, 20.0, 0.2], [S.buah(15)]),
  e('KL126', ['Kerupuk udang', 'Crispy shrimp cracker'], [466, 4.8, 64.0, 21.0, 0.2], [S.buah(15), S.porsi(30)]),
  e('KL127', ['Emping melinjo', 'Fried melinjo nut crackers', 'emping'], [478, 8.6, 56.0, 24.5, 2.5], [S.porsi(25)]),
  e('KL128', ['Serundeng kelapa', 'Toasted spiced grated coconut', 'serundeng'], [435, 6.2, 24.0, 35.0, 6.5], [S.sdm(15)]),
  e('KL129', ['Sambal terasi', 'Shrimp paste chili relish', 'sambal goreng terasi'], [138, 2.2, 9.5, 10.2, 1.6], [S.sdm(20)]),
  e('KL130', ['Sambal ijo Padang', 'Padang green chili oil relish', 'sambal hijau'], [148, 1.6, 7.5, 12.6, 1.5], [S.sdm(20)]),
  e('KL131', ['Sambal matah', 'Balinese raw shallot lemongrass relish'], [165, 1.4, 7.2, 14.8, 1.2], [S.sdm(20)]),
  e('KL132', ['Sambal korek', 'Crushed raw garlic chili oil', 'sambal bawang'], [182, 1.5, 6.4, 16.8, 1.2], [S.sdm(20)]),

  // --- 7. Sayur, Tumisan & Sup Harian ---
  e('KL133', ['Tumis kangkung', 'Stir-fried water spinach', 'cah kangkung'], [78, 2.8, 5.6, 5.2, 2.2], [S.porsi(100)]),
  e('KL134', ['Capcay kuah', 'Mixed vegetables stir-fry in broth', 'capcay'], [68, 4.2, 6.8, 2.8, 1.8], [S.mangkok(200), S.sayur(120)]),
  e('KL135', ['Capcay goreng', 'Stir-fried mixed vegetables'], [92, 4.8, 8.5, 4.4, 2.0], [S.porsi(180)]),
  e('KL136', ['Sayur sop', 'Clear chicken vegetable soup', 'sup sayur'], [42, 2.2, 5.0, 1.4, 1.1], [S.mangkok(220)]),
  e('KL137', ['Sayur bayam bening', 'Clear spinach and corn soup', 'sayur bening'], [34, 1.8, 5.6, 0.5, 1.6], [S.mangkok(220)]),
  e('KL138', ['Sayur lodeh', 'Vegetables in coconut milk soup', 'lodeh'], [76, 2.1, 6.8, 4.6, 1.5], [S.mangkok(200), S.sayur(120)]),
  e('KL139', ['Sayur nangka Padang', 'Padang jackfruit curry', 'gulai nangka'], [88, 1.9, 8.2, 5.4, 1.8], [S.sayur(90)]),
  e('KL140', ['Terong balado', 'Fried eggplant in chili sauce'], [136, 1.6, 8.4, 10.8, 2.4], [S.potong(50), S.porsi(100)]),
  e('KL141', ['Tumis buncis', 'Stir-fried green beans', 'oseng buncis'], [74, 2.4, 6.8, 4.2, 2.4], [S.porsi(95)]),
  e('KL142', ['Tumis toge tahu', 'Stir-fried bean sprouts with tofu', 'tumis tauge'], [76, 4.6, 5.2, 4.2, 1.4], [S.porsi(100)]),
  e('KL143', ['Tumis pare', 'Stir-fried bitter melon'], [68, 1.8, 5.0, 4.5, 2.2], [S.porsi(90)]),
  e('KL144', ['Tumis jamur tiram', 'Stir-fried oyster mushrooms'], [72, 3.2, 5.6, 4.1, 2.0], [S.porsi(95)]),
  e('KL145', ['Urap sayur', 'Steamed vegetables with spiced grated coconut', 'urap'], [96, 3.1, 8.4, 5.8, 2.8], [S.porsi(120)]),
  e('KL146', ['Pecel sayur', 'Boiled vegetables with peanut sauce', 'pecel'], [118, 5.4, 11.2, 5.8, 2.8], [S.porsi(180)]),
  e('KL147', ['Lalapan segar', 'Fresh cucumber cabbage and basil'], [22, 1.1, 4.2, 0.2, 1.4], [S.porsi(80)]),
  e('KL148', ['Kentang balado', 'Fried diced potatoes in chili sauce', 'sambal goreng kentang'], [168, 2.2, 21.8, 8.0, 1.8], [S.porsi(85)]),

  // --- 8. Soto, Sup Daging & Hidangan Daerah ---
  e('KL149', ['Soto ayam Lamongan', 'Lamongan yellow chicken soup', 'soto ayam'], [78, 6.2, 5.4, 3.4, 0.5], [S.mangkok(280)]),
  e('KL150', ['Soto daging Madura', 'Clear Madura beef soup', 'soto daging'], [82, 7.0, 3.2, 4.4, 0.4], [S.mangkok(260)]),
  e('KL151', ['Soto mie Bogor', 'Bogor noodle beef soup with risol', 'soto mie'], [118, 5.4, 13.0, 4.8, 0.8], [S.mangkok(320)]),
  e('KL152', ['Soto Banjar', 'Spiced Banjarmasin chicken soup'], [92, 6.0, 8.2, 3.8, 0.6], [S.mangkok(280)]),
  e('KL153', ['Coto Makassar', 'Rich spiced Makassar beef soup'], [124, 9.2, 4.8, 7.6, 0.5], [S.mangkok(250)]),
  e('KL154', ['Sop buntut', 'Indonesian oxtail soup'], [112, 8.4, 4.5, 6.8, 0.7], [S.mangkok(300)]),
  e('KL155', ['Sop iga sapi', 'Clear beef rib soup'], [104, 8.0, 4.2, 6.2, 0.7], [S.mangkok(300)]),
  e('KL156', ['Sop konro', 'Dark spiced Makassar beef rib soup'], [128, 9.6, 4.4, 8.0, 0.5], [S.mangkok(300)]),
  e('KL157', ['Garang asem ayam', 'Steamed sour spicy chicken in banana leaf'], [126, 13.5, 3.8, 6.2, 0.4], [S.porsi(180)]),
  e('KL158', ['Laksa Betawi', 'Coconut curried rice noodle soup'], [134, 5.2, 14.5, 6.2, 0.9], [S.mangkok(300)]),
  e('KL159', ['Tekwan Palembang', 'Fish ball broth with vermicelli'], [64, 4.4, 8.8, 1.2, 0.4], [S.mangkok(280)]),
  e('KL160', ['Pempek lenjer', 'Cylindrical fried fish cake', 'pempek'], [172, 5.4, 29.0, 3.8, 0.3], [S.potong(60), S.buah(110)]),
  e('KL161', ['Pempek kulit', 'Crispy fried fish skin cake'], [228, 7.2, 25.0, 11.2, 0.3], [S.buah(55)]),

  // --- 9. Jajanan Kaki Lima, Gorengan Manis & Kue Tradisional ---
  e('KL162', ['Siomay Bandung', 'Steamed fish dumplings with peanut sauce', 'siomay'], [148, 7.2, 16.5, 6.0, 1.1], [S.buah(35), S.porsi(220)]),
  e('KL163', ['Batagor', 'Fried fish dumplings with peanut sauce', 'batagor bandung'], [224, 8.6, 20.5, 12.0, 1.2], [S.potong(45), S.porsi(210)]),
  e('KL164', ['Seblak ceker kerupuk', 'Spicy wet kencur cracker stew', 'seblak'], [142, 4.8, 17.5, 5.8, 0.9], [S.mangkok(260)]),
  e('KL165', ['Cireng bumbu rujak', 'Fried tapioca fritters with spicy palm sauce', 'cireng'], [258, 1.2, 44.5, 8.4, 0.6], [S.buah(30), S.porsi(120)]),
  e('KL166', ['Cilok bumbu kacang', 'Chewy tapioca balls with peanut sauce', 'cilok'], [196, 2.8, 36.0, 4.6, 0.8], [S.butir(15), S.porsi(130)]),
  e('KL167', ['Tahu gejrot', 'Fried tofu in sweet spicy garlic vinegar'], [128, 6.2, 12.0, 6.2, 0.6], [S.porsi(150)]),
  e('KL168', ['Rujak buah bumbu kacang', 'Fresh fruit salad with spicy palm peanut dip', 'rujak buah'], [94, 1.8, 17.8, 2.0, 2.0], [S.porsi(220)]),
  e('KL169', ['Asinan buah', 'Pickled spicy sweet tropical fruit'], [72, 0.7, 17.2, 0.3, 1.4], [S.mangkok(220)]),
  e('KL170', ['Martabak telur', 'Crispy fried egg and beef stuffed crepe', 'martabak asin'], [264, 10.5, 22.0, 14.8, 0.9], [S.potong(55), S.porsi(165)]),
  e('KL171', ['Martabak manis coklat kacang', 'Thick sweet pancake with chocolate & peanut', 'terang bulan'], [328, 6.4, 42.0, 15.0, 1.4], [S.potong(70)]),
  e('KL172', ['Martabak manis keju', 'Thick sweet pancake with cheese & butter'], [334, 7.2, 39.5, 16.4, 0.8], [S.potong(70)]),
  e('KL173', ['Pisang goreng', 'Crispy battered fried banana', 'gorengan pisang'], [232, 2.0, 34.5, 9.6, 1.8], [S.buah(65)]),
  e('KL174', ['Pisang molen', 'Pastry-wrapped fried banana', 'molen pisang'], [268, 3.0, 39.0, 11.2, 1.5], [S.buah(45)]),
  e('KL175', ['Lumpia semarang goreng', 'Fried bamboo shoot spring roll', 'lumpia'], [216, 6.2, 22.8, 11.2, 1.5], [S.buah(60)]),
  e('KL176', ['Risoles ragout', 'Breaded fried savory crepe roll', 'risoles', 'risol mayo'], [248, 6.8, 23.0, 14.4, 0.9], [S.buah(60)]),
  e('KL177', ['Pastel sayur telur', 'Fried savory curry puff pastry', 'pastel goreng'], [254, 6.0, 25.5, 14.2, 1.3], [S.buah(55)]),
  e('KL178', ['Lemper ayam', 'Sticky rice roll stuffed with chicken'], [196, 6.4, 31.0, 5.2, 0.7], [S.buah(60)]),
  e('KL179', ['Lontong isi oncom', 'Vegetable or oncom stuffed rice roll', 'arem-arem'], [148, 3.8, 25.5, 3.4, 1.1], [S.buah(85)]),
  e('KL180', ['Onde-onde kacang hijau', 'Fried sesame ball with mung bean paste', 'onde-onde'], [268, 5.8, 39.5, 9.8, 2.0], [S.buah(45)]),
  e('KL181', ['Serabi solo', 'Coconut milk rice pancake', 'serabi'], [192, 3.2, 30.5, 6.4, 0.6], [S.buah(55)]),
  e('KL182', ['Kue cucur', 'Fried palm sugar rice flour cake'], [254, 2.6, 44.0, 7.6, 0.5], [S.buah(45)]),
  e('KL183', ['Nagasari pisang', 'Steamed banana coconut rice cake'], [152, 2.1, 29.0, 3.2, 0.9], [S.buah(65)]),
  e('KL184', ['Bakpia kacang hijau', 'Baked mung bean filled pastry', 'bakpia pathok'], [298, 7.4, 48.0, 8.5, 2.2], [S.buah(35)]),
  e('KL185', ['Kolak pisang ubi', 'Sweet coconut palm sugar banana soup', 'kolak'], [128, 1.2, 24.0, 3.2, 1.5], [S.mangkok(220)]),

  // --- 10. Roti, Camilan Kemasan & Produk Susu/Protein ---
  e('KL186', ['Roti tawar putih', 'White sandwich bread', 'roti tawar', 'white bread'], [266, 8.8, 49.5, 3.2, 2.4], [S.lembar(35)]),
  e('KL187', ['Roti tawar gandum', 'Whole wheat sandwich bread', 'roti gandum', 'whole wheat bread'], [248, 10.5, 42.5, 3.6, 5.8], [S.lembar(38)]),
  e('KL188', ['Roti bakar coklat keju', 'Toasted bread with chocolate & cheese', 'roti bakar'], [316, 7.8, 42.0, 13.0, 1.8], [S.porsi(130)]),
  e('KL189', ['Roti sobek coklat', 'Soft sweet chocolate bun', 'roti manis coklat'], [296, 7.4, 48.0, 8.4, 1.6], [S.potong(55), S.buah(55)]),
  e('KL190', ['Donat gula', 'Classic glazed yeast donut', 'donat kampung'], [348, 5.6, 48.5, 14.8, 1.2], [S.buah(55)]),
  e('KL191', ['Croissant mentega', 'Butter croissant'], [406, 8.2, 45.8, 21.0, 2.4], [S.buah(60)]),
  e('KL192', ['Kacang tanah rebus', 'Boiled peanuts shelled', 'kacang rebus'], [318, 13.5, 21.2, 22.0, 6.2], [S.porsi(50)]),
  e('KL193', ['Edamame rebus', 'Boiled edamame beans', 'edamame'], [121, 11.9, 8.9, 5.2, 5.2], [S.cup(85), S.porsi(100)]),
  e('KL194', ['Keripik tempe', 'Crispy fried tempeh chips'], [474, 18.0, 34.0, 29.5, 4.8], [S.porsi(40)]),
  e('KL195', ['Yogurt plain rendah lemak', 'Plain low-fat yogurt', 'yogurt'], [63, 5.2, 7.0, 1.6, 0.0], [S.cup(150), S.gelas(150)]),
  e('KL196', ['Susu kedelai tawar', 'Unsweetened soy milk', 'susu kedelai'], [42, 3.6, 2.8, 1.9, 0.5], [S.gelas(250)]),
  e('KL197', ['Susu UHT full cream', 'Full cream UHT milk', 'susu kotak full cream'], [64, 3.2, 4.8, 3.5, 0.0], [S.gelas(250)]),
  e('KL198', ['Susu UHT rendah lemak', 'Low-fat UHT milk', 'susu low fat'], [46, 3.4, 5.0, 1.3, 0.0], [S.gelas(250)]),
  e('KL199', ['Whey protein', 'Whey protein powder', 'protein shake bubuk'], [382, 78.0, 8.5, 4.5, 0.5], [S.scoop(30)]),

  // --- 11. Minuman Kedai Kopi, Teh & Jus Nusantara ---
  e('KL200', ['Es kopi susu gula aren', 'Iced palm sugar milk coffee', 'kopi susu gula aren', 'es kopi susu'], [64, 1.5, 9.6, 2.2, 0.0], [S.gelas(250)]),
  e('KL201', ['Kopi hitam tanpa gula', 'Black coffee unsweetened', 'kopi hitam', 'americano'], [2, 0.2, 0.2, 0.0, 0.0], [S.gelas(240)]),
  e('KL202', ['Kopi tubruk manis', 'Sweet Indonesian black coffee'], [26, 0.2, 6.2, 0.0, 0.0], [S.gelas(200)]),
  e('KL203', ['Cappuccino panas tanpa gula', 'Unsweetened cappuccino', 'cappuccino'], [38, 2.2, 3.2, 1.8, 0.0], [S.gelas(220)]),
  e('KL204', ['Caffe latte tanpa gula', 'Unsweetened cafe latte', 'latte'], [44, 2.6, 3.6, 2.2, 0.0], [S.gelas(250)]),
  e('KL205', ['Matcha latte manis', 'Sweetened iced matcha latte', 'matcha latte'], [74, 2.0, 11.4, 2.2, 0.3], [S.gelas(280)]),
  e('KL206', ['Es teh manis', 'Sweetened iced black tea', 'teh manis dingin', 'teh manis'], [34, 0.0, 8.6, 0.0, 0.0], [S.gelas(250)]),
  e('KL207', ['Es teh tawar', 'Unsweetened iced tea', 'teh tawar'], [1, 0.0, 0.2, 0.0, 0.0], [S.gelas(250)]),
  e('KL208', ['Teh tarik', 'Pulled condensed milk tea'], [72, 1.8, 11.2, 2.2, 0.0], [S.gelas(240)]),
  e('KL209', ['Boba milk tea brown sugar', 'Brown sugar boba milk tea', 'boba'], [98, 1.4, 18.0, 2.2, 0.2], [S.gelas(350)]),
  e('KL210', ['Es jeruk peras manis', 'Fresh squeezed iced orange juice', 'es jeruk'], [48, 0.6, 11.4, 0.1, 0.3], [S.gelas(250)]),
  e('KL211', ['Jus alpukat coklat', 'Avocado smoothie with condensed milk', 'jus alpukat'], [114, 1.6, 12.2, 6.8, 3.2], [S.gelas(300)]),
  e('KL212', ['Jus mangga manis', 'Sweetened mango juice', 'jus mangga'], [62, 0.5, 15.0, 0.2, 0.9], [S.gelas(280)]),
  e('KL213', ['Jus jambu merah', 'Pink guava juice', 'jus jambu'], [58, 0.6, 14.0, 0.2, 1.8], [S.gelas(280)]),
  e('KL214', ['Air kelapa muda murni', 'Fresh young coconut water', 'air kelapa'], [19, 0.7, 3.7, 0.2, 1.1], [S.gelas(250)]),
  e('KL215', ['Es kelapa muda gula merah', 'Young coconut drink with palm sugar', 'es kelapa muda'], [48, 0.6, 10.5, 0.5, 1.0], [S.gelas(300)]),
  e('KL216', ['Es cendol dawet', 'Iced rice jelly coconut milk palm sugar drink', 'es cendol', 'es dawet'], [112, 0.8, 19.6, 3.4, 0.3], [S.gelas(280)]),
  e('KL217', ['Es campur', 'Indonesian mixed shaved ice dessert', 'es teler'], [116, 1.2, 21.0, 3.0, 1.0], [S.mangkok(300), S.gelas(300)]),
  e('KL218', ['Wedang jahe manis', 'Warm spiced ginger palm sugar drink', 'wedang jahe'], [38, 0.2, 9.2, 0.1, 0.2], [S.gelas(200)]),

  // --- 12. Buah Lokal Segar ---
  e('KL219', ['Pepaya potong', 'Fresh ripe papaya', 'pepaya'], [43, 0.5, 10.8, 0.3, 1.7], [S.potong(140), S.porsi(150)]),
  e('KL220', ['Semangka potong', 'Fresh red watermelon', 'semangka'], [30, 0.6, 7.6, 0.2, 0.4], [S.potong(150), S.porsi(200)]),
  e('KL221', ['Melon potong', 'Fresh honeydew melon', 'melon'], [36, 0.5, 9.1, 0.1, 0.8], [S.potong(150)]),
  e('KL222', ['Mangga harum manis', 'Ripe sweet mango', 'mangga'], [60, 0.8, 15.0, 0.4, 1.6], [S.buah(220), S.porsi(160)]),
  e('KL223', ['Jeruk manis', 'Fresh sweet mandarin orange', 'jeruk'], [47, 0.9, 11.8, 0.1, 2.4], [S.buah(110)]),
  e('KL224', ['Buah naga merah', 'Red dragon fruit', 'buah naga'], [51, 1.1, 11.2, 0.4, 2.9], [S.buah(250), S.porsi(150)]),
  e('KL225', ['Jambu air', 'Water apple', 'jambu air merah'], [25, 0.6, 5.7, 0.3, 1.5], [S.buah(45), S.porsi(150)]),
  e('KL226', ['Salak pondoh', 'Snake fruit salak', 'salak'], [82, 0.8, 20.9, 0.4, 2.0], [S.buah(45)]),
  e('KL227', ['Durian daging', 'Fresh durian flesh', 'durian'], [147, 1.5, 27.1, 5.3, 3.8], [S.buah(45), S.porsi(100)]),
  e('KL228', ['Apel malang', 'Fresh apple', 'apel'], [52, 0.3, 13.8, 0.2, 2.4], [S.buah(150)]),
  e('KL229', ['Nanas potong', 'Fresh pineapple', 'nanas'], [50, 0.5, 13.1, 0.1, 1.4], [S.potong(100), S.porsi(150)]),
  e('KL230', ['Ikan goreng', 'Fried fish'], [208, 21.0, 2.0, 12.5, 0.0], [S.potong(90), S.buah(100), S.porsi(100)]),
  e('KL231', ['Ikan bakar', 'Grilled fish'], [158, 23.0, 1.5, 6.5, 0.0], [S.potong(100), S.buah(110), S.porsi(110)]),
  e('KL232', ['Greek yogurt plain', 'Plain Greek yogurt', 'greek yogurt'], [73, 10.0, 3.9, 1.9, 0.0], [S.cup(150), S.porsi(150)])
];

// Global everyday staples using natural serving units (slice, cup, scoop, piece, bowl) for international users.
export const globalStaples: readonly CatalogFoodEntry[] = [
  e('GL001', ['Oatmeal masak', 'Cooked rolled oats', 'oatmeal'], [71, 2.5, 12.0, 1.5, 1.7], [S.cup(234), S.mangkok(234)]),
  e('GL002', ['Oat kering', 'Dry rolled oats', 'oats'], [379, 13.2, 67.7, 6.5, 10.1], [S.cup(80), S.sdm(10)]),
  e('GL003', ['Selai kacang', 'Peanut butter'], [588, 25.1, 20.0, 50.4, 6.0], [S.sdm(16)]),
  e('GL004', ['Ikan salmon panggang', 'Baked salmon fillet', 'salmon'], [206, 22.1, 0.0, 12.4, 0.0], [S.potong(150)]),
  e('GL005', ['Pasta matang', 'Cooked spaghetti pasta', 'pasta'], [158, 5.8, 30.9, 0.9, 1.8], [S.cup(140), S.porsi(200)]),
  e('GL006', ['Keju cheddar', 'Cheddar cheese'], [403, 24.9, 1.3, 33.1, 0.0], [S.lembar(28)]),
  e('GL007', ['Granola panggang', 'Toasted oat granola', 'granola'], [471, 10.2, 64.0, 20.0, 7.0], [S.cup(60), S.sdm(12)]),
  e('GL008', ['Protein bar standar', 'Standard protein bar', 'protein bar'], [360, 33.3, 38.0, 10.0, 5.0], [S.potong(60)])
];
