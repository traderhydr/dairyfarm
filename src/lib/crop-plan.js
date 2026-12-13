// Typical timetable of a crop, in days after sowing: when to water, when to fertilise, when it is ready.
// These are common Pakistani field practices, meant as a prompt; the farmer's own reminders are separate.
const PLANS = [
  { match: /wheat/i, water: [20, 45, 70, 95, 115], fert: [0, 25, 55], harvest: 150 },
  { match: /cotton/i, waterEvery: 14, waterFrom: 15, waterUntil: 150, fert: [30, 60, 90], harvest: 170 },
  { match: /maize|corn/i, water: [15, 30, 45, 60, 75], fert: [20, 40], harvest: 100 },
  { match: /rice|paddy/i, waterEvery: 7, waterFrom: 7, waterUntil: 110, fert: [15, 40, 65], harvest: 130 },
  { match: /sugarcane/i, waterEvery: 15, waterFrom: 15, waterUntil: 330, fert: [30, 90, 150], harvest: 330 },
  { match: /sorghum|jowar|millet|bajra/i, water: [20, 40, 60], fert: [20, 40], harvest: 95 },
  { match: /barseem|alfalfa|lucerne|oats|jai|kamand/i, waterEvery: 12, waterFrom: 12, waterUntil: 300, fert: [30, 60], harvest: 45 },
  { match: /mustard|sarson/i, water: [30, 60, 90], fert: [25, 50], harvest: 130 },
  { match: /vegetable/i, waterEvery: 5, waterFrom: 5, waterUntil: 90, fert: [20, 40], harvest: 75 }
];
const GENERIC = { waterEvery: 14, waterFrom: 14, waterUntil: 180, fert: [30, 60], harvest: 0 };

export const planFor = (cropName) => PLANS.find((p) => p.match.test(cropName || '')) || GENERIC;

export function waterOffsets(plan) {
  if (plan.water) return plan.water;
  const out = [];
  for (let d = plan.waterFrom; d <= plan.waterUntil; d += plan.waterEvery) out.push(d);
  return out;
}
