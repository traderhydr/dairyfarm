import { describe, expect, it } from 'vitest';
import { describeCode, farmTip, forecastAt, geocode, parseForecast, placeCandidates } from '../../src/lib/weather.js';

const sample = { current: { temperature_2m: 33.4, relative_humidity_2m: 40, weather_code: 1, wind_speed_10m: 9 }, daily: { time: ['2026-12-12', '2026-12-13'], temperature_2m_max: [34, 30], temperature_2m_min: [18, 16], weather_code: [1, 61], precipitation_probability_max: [10, 70] } };

describe('weather', () => {
  it('maps codes and parses a forecast', () => {
    expect(describeCode(61).label).toBe('Rain');
    expect(describeCode(999).label).toBe('Weather');
    const w = parseForecast(sample);
    expect(w.temp).toBe(33);
    expect(w.days).toHaveLength(2);
    expect(parseForecast({})).toBeNull();
  });
  it('tries the whole place, then its parts from the end', () => {
    expect(placeCandidates('Chak 12, Okara')).toEqual(['Chak 12, Okara', 'Okara', 'Chak 12']);
    expect(placeCandidates('  ')).toEqual([]);
  });
  it('gives farm advice', () => {
    expect(farmTip({ temp: 40, code: 0, rainChance: 0 })).toMatch(/hot/i);
    expect(farmTip({ temp: 20, code: 61, rainChance: 80 })).toMatch(/Rain/);
    expect(farmTip({ temp: 3, code: 0, rainChance: 0 })).toMatch(/Cold/);
    expect(farmTip({ temp: 22, code: 0, rainChance: 0 })).toMatch(/Good/);
  });
  it('looks a place up, falling back to its parts, and fetches the forecast', async () => {
    const urls = [];
    const f = async (url) => {
      urls.push(url);
      if (url.includes('geocoding')) return { ok: true, json: async () => ({ results: url.includes('name=Okara') ? [{ latitude: 30.8, longitude: 73.4, name: 'Okara' }] : [] }) };
      return { ok: true, json: async () => sample };
    };
    expect(await geocode('Chak 12, Okara', f)).toEqual({ lat: 30.8, lon: 73.4, name: 'Okara' });
    expect((await forecastAt(30.8, 73.4, f)).temp).toBe(33);
    expect(urls.at(-1)).toContain('latitude=30.8');
    expect(await geocode('', f)).toBeNull();
  });
});
