// Weather for the farm from Open-Meteo (free, no key). Only a place name or coordinates are sent; nothing else.
// The last good answer is kept so the card still shows something offline.
export const CODES = [
  [[0], '☀️', 'Clear sky'], [[1, 2], '🌤️', 'Mostly sunny'], [[3], '☁️', 'Cloudy'], [[45, 48], '🌫️', 'Fog'],
  [[51, 53, 55, 56, 57], '🌦️', 'Drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], '🌧️', 'Rain'], [[71, 73, 75, 77, 85, 86], '❄️', 'Snow'],
  [[95, 96, 99], '⛈️', 'Thunderstorm']
];

export function describeCode(code) {
  const hit = CODES.find(([codes]) => codes.includes(Number(code)));
  return hit ? { emoji: hit[1], label: hit[2] } : { emoji: '🌡️', label: 'Weather' };
}

/** Places to try when looking a farm location up: "Chak 12, Okara" -> the whole text, then "Okara", then "Chak 12". */
export function placeCandidates(text) {
  const full = String(text || '').trim();
  if (!full) return [];
  const parts = full.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
  return [...new Set([full, ...[...parts].reverse()])];
}

/** One short piece of farm advice from the forecast, or ''. */
export function farmTip(w) {
  if (!w) return '';
  const rain = Math.max(Number(w.rainChance) || 0, 0);
  if (w.code >= 95) return 'Storm expected: keep animals under cover.';
  if (rain >= 60) return 'Rain is likely: delay spraying and irrigation.';
  if (w.temp >= 38) return 'Very hot: give shade and extra water to animals.';
  if (w.temp >= 32) return 'Hot day: water the animals more often.';
  if (w.temp <= 5) return 'Cold: keep calves warm and dry.';
  return 'Good weather for farm work.';
}

export function parseForecast(json) {
  const c = json && json.current;
  const d = json && json.daily;
  if (!c || !d || !Array.isArray(d.time)) return null;
  return {
    temp: Math.round(c.temperature_2m), humidity: Math.round(c.relative_humidity_2m), wind: Math.round(c.wind_speed_10m), code: c.weather_code,
    rainChance: d.precipitation_probability_max ? d.precipitation_probability_max[0] : 0,
    days: d.time.map((t, i) => ({ date: t, max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]), code: d.weather_code[i], rain: d.precipitation_probability_max ? d.precipitation_probability_max[i] : 0 }))
  };
}

const FORECAST = 'https://api.open-meteo.com/v1/forecast?current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=auto&forecast_days=4';

export async function forecastAt(lat, lon, fetchFn = fetch) {
  const res = await fetchFn(`${FORECAST}&latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`);
  if (!res.ok) throw new Error('forecast');
  const parsed = parseForecast(await res.json());
  if (!parsed) throw new Error('forecast');
  return parsed;
}

/** Find coordinates for a typed place. Returns { lat, lon, name } or null. */
export async function geocode(text, fetchFn = fetch) {
  for (const name of placeCandidates(text)) {
    const res = await fetchFn(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(name)}`);
    if (!res.ok) throw new Error('geocode');
    const hit = ((await res.json()).results || [])[0];
    if (hit) return { lat: hit.latitude, lon: hit.longitude, name: hit.name };
  }
  return null;
}
