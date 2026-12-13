import { describe, expect, it } from 'vitest';
import { buildEvents } from '../../src/lib/events.js';

const now = new Date('2026-12-10T09:00:00');
const base = () => ({ breedingRecords: [], healthRecords: [], wandaBatches: [], reminders: [], crops: [], milkersList: [{ id: 'm', tag: 'Rani', species: 'Cow' }], wachiList: [] });

describe('overview events', () => {
  it('lists a cow due to calve soon, with how many days', () => {
    const s = base();
    s.breedingRecords = [{ id: 'b1', cowTag: 'Rani', aiDate: '2026-03-11', pregStatus: 'Confirmed Pregnant', species: 'Cow' }]; // 283 days -> 2026-12-18
    const e = buildEvents(s, now).cow.find((x) => x.kind === 'calving');
    expect(e.date).toBe('2026-12-19');
    expect(e.days).toBe(9);
    expect(e.urgency).toBe('near');
  });
  it('shows a sick animal today, and a vaccine that is due', () => {
    const s = base();
    s.healthRecords = [
      { id: 'h1', target: 'Rani', type: 'Mastitis', dateGiven: '2026-12-08', disease: 'Mastitis', medicine: 'Antibiotic' },
      { id: 'h2', target: 'Rani', type: 'FMD Vaccine (Munh Khur)', dateGiven: '2026-06-14', intervalDays: 180 }
    ];
    const ev = buildEvents(s, now).cow;
    expect(ev.find((x) => x.kind === 'sick').urgency).toBe('soon');
    expect(ev.find((x) => x.kind === 'vaccine').date).toBe('2026-12-11');
  });
  it('warns when the feed is about to finish', () => {
    const s = base();
    s.wandaBatches = [{ id: 'w1', purchaseDate: '2026-11-20', bags: 30, bagsPerDay: 1, monthLabel: 'Nov' }];
    expect(buildEvents(s, now).cow.find((x) => x.kind === 'feed').date).toBe('2026-12-20');
  });
  it('keeps the farmer\'s own reminders in the right section and hides finished ones', () => {
    const s = base();
    s.reminders = [{ id: 'r1', section: 'crop', title: 'Spray', date: '2026-12-12' }, { id: 'r2', section: 'cow', title: 'Doctor', date: '2026-12-11' }, { id: 'r3', section: 'cow', title: 'Old', date: '2026-12-11', done: true }];
    const ev = buildEvents(s, now);
    expect(ev.crop.map((x) => x.title)).toEqual(['Spray']);
    expect(ev.cow.map((x) => x.title)).toEqual(['Doctor']);
  });
  it('gives crop age and the next water, fertiliser and harvest for a growing crop', () => {
    const s = base();
    s.crops = [{ id: 'c1', crop: 'Wheat', sowingDate: '2026-11-15', status: 'Growing', costs: [] }];
    const ev = buildEvents(s, now);
    expect(ev.cards[0].age).toBe(25);
    expect(ev.crop.find((x) => x.kind === 'water').date).toBe('2026-12-30'); // day 20 (5 Dec) has passed, so day 45
    expect(ev.crop.find((x) => x.kind === 'fert').date).toBe('2026-12-10'); // day 25 is today
    expect(ev.crop.find((x) => x.kind === 'harvest').date).toBe('2027-04-14');
  });
  it('skips harvested crops', () => {
    const s = base();
    s.crops = [{ id: 'c1', crop: 'Wheat', sowingDate: '2026-04-15', status: 'Harvested', costs: [] }];
    expect(buildEvents(s, now).crop).toEqual([]);
  });
});
