// The weather card (Home and farm overview). Fetches in the background; shows the last answer when offline.
import { describeCode, farmTip, forecastAt, geocode } from '../lib/weather.js';
import { escapeHtml } from '../lib/format.js';
import { farmProfile } from './farm.js';

const KEY = 'dairy_weather';
const MAX_AGE = 45 * 60 * 1000;
let current = { status: 'idle' };
let busy = false;

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const changed = () => document.dispatchEvent(new CustomEvent('weather-updated'));

/** Start (or refresh) the lookup when the place changed or the answer is old. Safe to call often. */
export async function ensureWeather() {
  const place = String(farmProfile().location || '').trim();
  const cache = load();
  if (!place && !(cache && cache.coords)) { current = { status: 'noplace' }; return; }
  const key = place || (cache && cache.place) || '';
  if (cache && cache.data && cache.key === key) {
    current = { status: 'ok', data: cache.data, place: cache.place, at: cache.at, stale: Date.now() - cache.at > MAX_AGE };
    if (current.stale && navigator.onLine) current.refreshing = true; // stale-while-revalidate: show it now, refresh behind it
    if (!current.stale) return;
  } else if (current.status !== 'ok') current = { status: 'loading' };
  if (busy) return; // a lookup is already running: keep showing what we have (the placeholder while loading)
  if (!navigator.onLine) { if (current.status === 'loading') current = { status: 'offline' }; return; }
  busy = true;
  try {
    let coords = cache && cache.key === key ? cache.coords : null;
    let name = cache && cache.key === key ? cache.place : key;
    if (!coords) {
      const hit = await geocode(place);
      if (!hit) { current = { status: 'notfound', place }; return; }
      coords = { lat: hit.lat, lon: hit.lon }; name = hit.name;
    }
    const data = await forecastAt(coords.lat, coords.lon);
    const at = Date.now();
    save({ key, place: name, coords, data, at });
    current = { status: 'ok', data, place: name, at, stale: false };
  } catch {
    if (current.status !== 'ok') current = { status: 'offline' };
  } finally {
    busy = false;
    changed();
  }
}

const dayName = (iso, i) => (i === 0 ? 'Today' : new Date(iso + 'T12:00:00').toLocaleDateString('en', { weekday: 'short' }));

export function weatherHtml(compact = false) {
  ensureWeather();
  const c = current;
  if (c.status === 'ok') {
    const w = c.data;
    const d = describeCode(w.code);
    if (compact) {
      return `<div class="weather-mini${c.refreshing ? ' is-refreshing' : ''}" data-weather>
        <div class="wm-top"><span class="wm-ico" aria-hidden="true">${d.emoji}</span><div><b>${w.temp}°C</b><span>${d.label}</span></div></div>
        <div class="wm-meta"><span><i aria-hidden="true">🌧️</i> ${w.rainChance}%</span><span><i aria-hidden="true">💧</i> ${w.humidity}%</span></div>
      </div>`;
    }
    return `<div class="weather-card${c.refreshing ? ' is-refreshing' : ''}" data-weather>
      <div class="weather-top"><span class="weather-ico" aria-hidden="true">${d.emoji}</span>
        <div><b class="weather-temp">${w.temp}°C</b><span class="weather-label">${d.label}</span></div>
        <span class="weather-place">${escapeHtml(c.place || '')}</span></div>
      <div class="weather-meta"><span>💧 ${w.humidity}%</span><span>💨 ${w.wind} km/h</span><span>🌧️ ${w.rainChance}%</span></div>
      <p class="weather-tip">${farmTip(w)}</p>
      <div class="weather-days">${w.days.slice(0, 4).map((x, i) => `<div><span>${dayName(x.date, i)}</span><i aria-hidden="true">${describeCode(x.code).emoji}</i><b>${x.max}°</b><small>${x.min}°</small></div>`).join('')}</div>
    </div>`;
  }
  const msg = c.status === 'noplace' ? 'Add your village in Farm Profile to see the weather.'
    : c.status === 'notfound' ? `Could not find "${escapeHtml(c.place || '')}". Try the nearest city in Farm Profile.`
      : c.status === 'offline' ? 'Weather needs internet. It will show when you are online.' : 'Loading weather…';
  if (c.status === 'loading') {
    return compact
      ? '<div class="weather-mini weather-skel" data-weather aria-busy="true"><span class="skeleton sk-dot"></span><span class="skeleton sk-line"></span></div>'
      : '<div class="weather-card weather-skel" data-weather aria-busy="true"><div class="skeleton sk-line w60"></div><div class="skeleton sk-line w40"></div><div class="skeleton sk-line"></div></div>';
  }
  if (compact) return `<div class="weather-mini weather-mini-empty" data-weather><span class="wm-ico" aria-hidden="true">⛅</span><span class="wm-msg">${c.status === 'noplace' ? 'Add your village' : c.status === 'loading' ? 'Loading…' : 'Weather offline'}</span></div>`;
  return `<div class="weather-card weather-empty" data-weather><span class="weather-ico" aria-hidden="true">⛅</span><p>${msg}</p></div>`;
}
