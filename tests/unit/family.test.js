import { describe, expect, it } from 'vitest';
import { familyTree, pendingCalfName, renameAnimal, tagPending } from '../../src/lib/family.js';
import { sameAnimal } from '../../src/lib/animals.js';

const base = () => ({
  milkersList: [{ id: 'm1', tag: 'Cow #07 (Chandi)', species: 'Cow' }],
  wachiList: [], breedingRecords: [{ id: 'b1', cowTag: 'Cow #07 (Chandi)', aiDate: '2026-01-01', semenBull: 'Bull X', pregStatus: 'Calved', calves: [] }],
  healthRecords: [], protocols: [], cattleSales: [], deaths: [], reminders: []
});

describe('newborn calves', () => {
  it('are named under the mother and never confused with her', () => {
    const s = base();
    const name = pendingCalfName(s, 'Cow #07 (Chandi)');
    expect(name).toBe('Calf 1 of Cow #07 (Chandi)');
    expect(sameAnimal(name, 'Cow #07 (Chandi)')).toBe(false);
    expect(sameAnimal(name, 'Calf 2 of Cow #07 (Chandi)')).toBe(false);
  });
  it('count up for each new calf', () => {
    const s = base();
    s.wachiList.push({ id: 'w1', tag: 'Calf 1 of Cow #07 (Chandi)', damTag: 'Cow #07 (Chandi)' });
    expect(pendingCalfName(s, 'Cow #07 (Chandi)')).toBe('Calf 2 of Cow #07 (Chandi)');
  });
  it('keep the family tree when the real tag arrives', () => {
    const s = base();
    s.wachiList.push({ id: 'w1', tag: 'Calf 1 of Cow #07 (Chandi)', damTag: 'Cow #07 (Chandi)', tagPending: true, sex: 'Female', sire: 'Bull X' });
    s.breedingRecords[0].calves.push({ id: 'c1', tag: 'Calf 1 of Cow #07 (Chandi)', date: '2026-10-01', sex: 'Female', tagPending: true });
    s.healthRecords.push({ id: 'h1', target: 'Calf 1 of Cow #07 (Chandi)' });
    expect(tagPending(s, 'Calf 1 of Cow #07 (Chandi)')).toBe(true);
    expect(renameAnimal(s, 'Calf 1 of Cow #07 (Chandi)', 'Wachi #12 (Moti)')).toBe(true);
    expect(s.wachiList[0].tag).toBe('Wachi #12 (Moti)');
    expect(s.wachiList[0].tagPending).toBeUndefined();
    expect(s.breedingRecords[0].calves[0].tag).toBe('Wachi #12 (Moti)');
    expect(s.healthRecords[0].target).toBe('Wachi #12 (Moti)');
    const tree = familyTree('Cow #07 (Chandi)', s);
    expect(tree.down.map((n) => n.tag)).toEqual(['Wachi #12 (Moti)']);
    const calfTree = familyTree('Wachi #12 (Moti)', s);
    expect(calfTree.up.map((n) => n.tag)).toEqual(['Cow #07 (Chandi)']);
    expect(calfTree.sire).toBe('Bull X');
  });
});
