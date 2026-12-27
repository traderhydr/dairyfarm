import { damOf, buildProfile, sameAnimal } from './animals.js';

// Newborn calves: a calf has no ear tag for the first weeks, so it is named under its mother's tag
// ("Calf 1 of Cow #07 (Chandi)") until the farmer adds the real tag number.

/** How many calves of this mother are already on record (calving records and wachi list). */
function calfCount(state, damTag) {
  const seen = [];
  (state.breedingRecords || []).filter((r) => sameAnimal(r.cowTag, damTag)).forEach((r) => (r.calves || []).forEach((c) => seen.push(c.tag)));
  (state.wachiList || []).forEach((w) => { if (damOf(w) && sameAnimal(damOf(w), damTag) && !seen.some((t) => t === w.tag)) seen.push(w.tag); });
  return seen.length;
}

/** The temporary name for her next newborn calf. */
export function pendingCalfName(state, damTag) {
  let n = calfCount(state, damTag) + 1;
  const taken = (name) => [...(state.wachiList || []).map((w) => w.tag), ...(state.breedingRecords || []).flatMap((r) => (r.calves || []).map((c) => c.tag))].includes(name);
  while (taken(`Calf ${n} of ${damTag}`)) n += 1;
  return `Calf ${n} of ${damTag}`;
}

/**
 * Give an animal its real tag. Every record that mentions the old tag follows, so the family tree,
 * her treatments, AI history and sales stay joined to her.
 */
export function renameAnimal(state, oldTag, newTag) {
  const to = String(newTag || '').trim();
  if (!to || to === oldTag) return false;
  const same = (t) => t === oldTag;
  (state.wachiList || []).forEach((w) => { if (same(w.tag)) { w.tag = to; delete w.tagPending; } if (w.damTag && same(w.damTag)) w.damTag = to; });
  (state.milkersList || []).forEach((m) => { if (same(m.tag)) m.tag = to; if (m.damTag && same(m.damTag)) m.damTag = to; });
  (state.breedingRecords || []).forEach((r) => {
    if (same(r.cowTag)) r.cowTag = to;
    (r.calves || []).forEach((c) => { if (same(c.tag)) { c.tag = to; delete c.tagPending; } });
  });
  (state.healthRecords || []).forEach((h) => { if (same(h.target)) h.target = to; });
  (state.protocols || []).forEach((p) => { if (same(p.animalTag)) p.animalTag = to; });
  (state.cattleSales || []).forEach((sl) => {
    if (same(sl.cowTag)) sl.cowTag = to;
    (sl.withCalves || []).forEach((c) => { if (same(c.tag)) c.tag = to; });
  });
  (state.deaths || []).forEach((d) => { if (same(d.tag)) d.tag = to; });
  (state.reminders || []).forEach((r) => { if (r.title) r.title = r.title.split(oldTag).join(to); });
  return true;
}

/** Is this calf still waiting for its real tag? */
export function tagPending(state, tag) {
  const w = (state.wachiList || []).find((x) => x.tag === tag);
  if (w) return Boolean(w.tagPending);
  return (state.breedingRecords || []).some((r) => (r.calves || []).some((c) => c.tag === tag && c.tagPending));
}

/**
 * The family of one animal: mother, grandmother, father (bull / semen) above her, and her calves
 * and their calves below. Depth is limited so the picture stays readable on a phone.
 */
export function familyTree(tag, state) {
  const profile = buildProfile(tag, state);
  const damName = (p) => {
    if (p.dam) return p.dam;
    const rec = p.record;
    return rec && rec.damTag ? rec.damTag : '';
  };
  const sireOf = (p) => {
    if (p.wachi && p.wachi.sire) return p.wachi.sire;
    const m = damName(p) ? buildProfile(damName(p), state) : null;
    const c = m && m.ai.flatMap((r) => (r.calves || []).map((x) => ({ ...x, bull: r.semenBull }))).find((x) => sameAnimal(x.tag, p.tag));
    return c && c.bull ? c.bull : '';
  };
  const up = [];
  let cur = profile;
  for (let i = 0; i < 3; i += 1) {
    const d = damName(cur);
    if (!d) break;
    const dp = buildProfile(d, state);
    up.unshift({ tag: dp.tag, level: i === 0 ? 'Mother' : i === 1 ? 'Grandmother' : 'Great-grandmother', known: Boolean(dp.record || dp.ai.length || dp.sales.length || dp.died) });
    cur = dp;
  }
  const sire = sireOf(profile);
  const sexOf = (p, c) => (c && c.sex) || (p.wachi && p.wachi.sex) || '';
  const below = (p, depth, seen) => p.calves.map((c) => {
    const cp = buildProfile(c.tag, state);
    const sex = c.sex || sexOf(cp, c) || (cp.wachi ? 'Female' : '');
    const key = c.tag;
    const kids = depth > 1 && !seen.includes(key) ? below(cp, depth - 1, [...seen, key]) : [];
    return { tag: c.tag, born: c.born || '', sex, pending: tagPending(state, c.tag), status: c.sale ? 'Sold' : c.died || cp.died ? 'Died' : c.inHerd ? 'In herd' : '', kids };
  });
  return { up, sire, down: below(profile, 2, [profile.tag]) };
}
