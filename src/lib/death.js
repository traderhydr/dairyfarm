// An animal that died: she leaves the herd lists (so counts and milk totals are right) but her record is kept,
// with the date and cause, and can be put back if it was a mistake.
import { normalizeSpecies } from './species.js';
import { cancelProtocol } from './protocol-actions.js';

export const DEATH_CAUSES = ['Disease', 'Accident', 'Calving problem', 'Snake / insect bite', 'Old age', 'Heat / cold', 'Unknown', 'Other'];

const LIST_OF = (p) => (p.milker ? 'milkersList' : p.wachi ? 'wachiList' : p.goat ? 'goats' : p.horse ? 'horses' : '');

export function categoryOfProfile(p) {
  if (p.goat) return 'goat';
  if (p.horse) return 'horse';
  if (p.wachi) return 'heifer';
  return p.record && normalizeSpecies(p.record.species) === 'Buffalo' ? 'buffalo' : 'cow';
}

/** Mark the animal in profile `p` as died. Returns the death record, or null when she has no herd record. */
export function recordDeath(state, p, { date, cause, notes = '', loss = 0 }) {
  const list = LIST_OF(p);
  if (!list || !p.record) return null;
  const rec = p.record;
  const death = {
    id: 'death-' + Date.now(),
    tag: p.tag,
    kind: p.kind,
    category: categoryOfProfile(p),
    breed: rec.breed || '',
    species: rec.species || '',
    date,
    cause: cause || 'Unknown',
    notes,
    loss: Number(loss) || 0,
    from: list,
    prevStatus: rec.status || '',
    snapshot: structuredClone(rec)
  };
  if (list === 'goats' || list === 'horses') rec.status = 'Died';
  else state[list] = state[list].filter((r) => r.id !== rec.id);
  (state.protocols || []).filter((x) => x.animalTag === p.tag && x.status === 'Active').forEach((x) => cancelProtocol(state, x.id, 'Animal died'));
  state.deaths = state.deaths || [];
  state.deaths.unshift(death);
  return death;
}

/** Undo a death entered by mistake: she goes back to her list. */
export function restoreDeath(state, id) {
  const death = (state.deaths || []).find((d) => d.id === id);
  if (!death) return false;
  if (death.from === 'goats' || death.from === 'horses') {
    const rec = state[death.from].find((r) => r.id === death.snapshot.id);
    if (rec) { if (death.prevStatus) rec.status = death.prevStatus; else delete rec.status; }
  } else if (!state[death.from].some((r) => r.id === death.snapshot.id)) {
    state[death.from].push(structuredClone(death.snapshot));
  }
  state.deaths = state.deaths.filter((d) => d.id !== id);
  return true;
}
