import { describe, expect, it } from 'vitest';
import { buildProfile, listAnimals } from '../../src/lib/animals.js';
import { herdCounts } from '../../src/lib/herd.js';
import { recordDeath, restoreDeath } from '../../src/lib/death.js';
import { farmHealth } from '../../src/lib/farmhealth.js';

const mk = () => ({
  milkersList: [{ id: 'm1', tag: 'Rani', breed: 'Sahiwal', species: 'Cow', morningMilk: 5, eveningMilk: 4, status: 'Milking' }],
  wachiList: [{ id: 'w1', tag: 'Chhoti', species: 'Buffalo', breed: 'Nili', ageMonths: 10 }],
  goats: [{ id: 'g1', tag: 'Bakri 1', species: 'Goat', count: 1 }], horses: [],
  breedingRecords: [], healthRecords: [], protocols: [], cattleSales: [], deaths: [], transactions: [], crops: []
});

describe('death', () => {
  it('moves a cow out of the herd, keeps her record, and can be undone', () => {
    const s = mk();
    recordDeath(s, buildProfile('Rani', s), { date: '2026-12-01', cause: 'Disease', loss: 150000 });
    expect(herdCounts(s).cows).toBe(0);
    const p = buildProfile('Rani', s);
    expect(p.died.cause).toBe('Disease');
    expect(p.inHerd).toBe(false);
    expect(listAnimals(s).some((a) => a.tag === 'Rani')).toBe(true);
    expect(restoreDeath(s, p.died.id)).toBe(true);
    expect(herdCounts(s).cows).toBe(1);
    expect(buildProfile('Rani', s).died).toBeNull();
  });
  it('marks a goat as Died and restores her status', () => {
    const s = mk();
    recordDeath(s, buildProfile('Bakri 1', s), { date: '2026-12-01', cause: 'Unknown' });
    expect(s.goats[0].status).toBe('Died');
    expect(herdCounts(s).goats).toBe(0);
    restoreDeath(s, s.deaths[0].id);
    expect(s.goats[0].status).toBeUndefined();
  });
  it('cancels an active breeding protocol', () => {
    const s = mk();
    s.protocols = [{ id: 'p1', animalTag: 'Rani', status: 'Active' }];
    recordDeath(s, buildProfile('Rani', s), { date: '2026-12-01', cause: 'Accident' });
    expect(s.protocols[0].status).toBe('Cancelled');
  });
});

describe('farm health', () => {
  const now = new Date('2026-12-10T10:00:00');
  it('is 100% with nothing wrong and drops for sick animals and recent deaths', () => {
    const s = mk();
    expect(farmHealth(s, now).percent).toBe(100);
    s.healthRecords = [{ id: 'h1', target: 'Rani', type: 'Mastitis', dateGiven: '2026-12-08', disease: 'Mastitis' }];
    expect(farmHealth(s, now).percent).toBe(67);
    s.healthRecords = [{ id: 'h2', target: 'Rani', type: 'FMD Vaccine', dateGiven: '2026-01-01', intervalDays: 180 }];
    expect(farmHealth(s, now).issues[0].text).toMatch(/due/);
    s.healthRecords = [];
    recordDeath(s, buildProfile('Chhoti', s), { date: '2026-12-05', cause: 'Disease' });
    expect(farmHealth(s, now).percent).toBe(95);
  });
  it('has no percentage without animals', () => {
    expect(farmHealth({ milkersList: [], wachiList: [], goats: [], horses: [], healthRecords: [], deaths: [] }, now).percent).toBeNull();
  });
});
