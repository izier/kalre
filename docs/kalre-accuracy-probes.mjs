// Offline diagnostic for the 14 Dec 2026 review. Run after building the backend.
// The fixture targets are deterministic examples, independent of live model accuracy.
// If a future parser returns a request for clarification, verify the UI before
// extending the check. Silence or a missing field alone cannot prove safe recovery.
import { extractStatedFoodNutrition } from '../backend/dist/services/foodOverrides.js'
import { scaleFoodLog } from '../backend/dist/services/nutrition.js'
import { rankChoices } from '../backend/dist/services/mealDecisions.js'

const checks = []
function check(id, input, actual, expected) {
  checks.push({ id, input, actual, expected, pass: Object.is(actual, expected) })
}
function label(id, input, expected) {
  const result = extractStatedFoodNutrition(input)
  for (const [field, value] of Object.entries(expected)) {
    check(id, input + ' → ' + field, result?.[field] ?? null, value)
  }
}
label('A1', 'pizza 1,200 kcal', { calories: 1200 })
label('A1', 'susu 1.200 kkal', { calories: 1200 })
label('A2', '1 protein bar 210 kcal', { calories: 210, proteinG: null })
label('A2', '150g protein bar 230 kcal', { calories: 230, proteinG: null })
const target = { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }
label('A2', 'protein bar protein: 20 g carbs: 18 g fat: 5 g 200 kcal', target)
label('A2', 'protein bar 200kkal 20g protein 18g karbo 5g lemak', target)
label('A3', 'yogurt 200 kcal + roti 150 kcal', { calories: 350 })
label('A3', '2 bars 150 kcal each', { calories: 300 })
label('A3', '200 g eaten, 100 kcal per 100 g', { calories: 200 })
const meal = { label: 'Rendang', available: true, calories: 193, proteinG: 22.6,
  carbsG: 7.8, fatG: 7.9, priceIdr: 17000, components: ['beef'] }
for (const [description, patch, constraints, qualifies] of [
  ['missing sugar with zero cap', {}, { maxSugarG: 0 }, false],
  ['known zero with zero cap', { sugarG: 0 }, { maxSugarG: 0 }, true],
  ['above sugar cap', { sugarG: 1 }, { maxSugarG: 0 }, false],
  ['missing fat with zero cap', { fatG: undefined }, { maxFatG: 0 }, false],
  ['unrestricted missing sugar', {}, {}, true],
  ['missing price with budget', { priceIdr: null }, {}, false]
]) {
  const result = rankChoices([{ ...meal, ...patch }], 'price', 18000, null, '', null, null, constraints)
  check('A5', description, result.ranked.includes(0), qualifies)
}
const half = scaleFoodLog([{ name: 'Rendang', portion: '200 g', calories: 386,
  proteinG: 45.2, carbsG: 15.6, fatG: 15.8 }], 0.5)
check('A7', 'half of 200 g → calories', half.totals.calories, 193)
check('A7', 'half of 200 g → proteinG', half.totals.proteinG, 22.6)
check('A7', 'half of 200 g → portion', half.items[0].portion, '100 g')

const differences = checks.filter(c => !c.pass)
console.table(checks)
console.log(differences.length + ' of ' + checks.length + ' field checks differ from proposed targets.')
if (process.argv.includes('--strict') && differences.length) process.exitCode = 1
