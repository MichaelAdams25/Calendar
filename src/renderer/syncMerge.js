// Merging two devices' to-dos (PC and phone), one record at a time.
//
// What is shared: { sections, tasks, series, hiddenEvents }. Settings, reminder
// history, snoozes, Focus progress and Google sending records stay per device.
//
// merge(base, local, remote) is a three-way merge: `base` is the shared copy this
// device last agreed on (null before its first sync), `local` is this device now,
// `remote` is the shared copy now (null if nobody has synced yet). For each record
// (by id) and each of its details:
//   - changed on one side only        -> that change is kept
//   - changed the same way on both    -> kept once
//   - changed differently on both     -> the record changed most recently wins that
//                                        detail (its `updated`; ties go to `remote`)
//   - deleted on one side, untouched on the other -> deleted
//   - deleted on one side, changed on the other   -> kept (nothing is lost silently)
// A repeating to-do's per-day records (`exceptions`) are merged day by day the same way.
// Without a base (first sync on a device) nothing can count as deleted: both sides
// are combined, and this device's categories are matched to the shared ones by name
// (every device starts with its own Work, School, ... under different ids), so they
// aren't doubled. Categories that a kept to-do still uses are never dropped.
//
// No dependencies, so it can be `require`d in Node to test.

const SyncMerge = (() => {
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  // JSON with sorted keys, so equal data compares equal however it was built.
  function canon(v) {
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    if (isObj(v)) return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
  }
  const same = (a, b) => canon(a) === canon(b);
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const byId = (list) => new Map((Array.isArray(list) ? list : []).filter((r) => r && typeof r.id === 'string').map((r) => [r.id, r]));

  // The shared part of a data file.
  function pick(data) {
    const d = data || {};
    return clone({
      sections: Array.isArray(d.sections) ? d.sections : [],
      tasks: Array.isArray(d.tasks) ? d.tasks : [],
      series: Array.isArray(d.series) ? d.series : [],
      hiddenEvents: Array.isArray(d.hiddenEvents) ? [...d.hiddenEvents].sort() : [],
    });
  }

  // Do two shared copies hold the same things? (Category order counts; the order of
  // to-dos in the file doesn't.)
  function equal(a, b) {
    const x = pick(a), y = pick(b);
    const sorted = (list) => [...list].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    return same(x.sections, y.sections) && same(sorted(x.tasks), sorted(y.tasks))
      && same(sorted(x.series), sorted(y.series)) && same(x.hiddenEvents, y.hiddenEvents);
  }

  // Detail-by-detail merge of one record (or one per-day record).
  // newer: which side wins a real conflict ('local' | 'remote').
  function mergeFields(b, l, r, newer, nested = {}) {
    const out = {};
    const keys = new Set([...Object.keys(l || {}), ...Object.keys(r || {}), ...Object.keys(b || {})]);
    for (const k of keys) {
      const bv = b ? b[k] : undefined;
      const lv = l ? l[k] : undefined;
      const rv = r ? r[k] : undefined;
      let v;
      if (nested[k]) v = nested[k](bv, lv, rv, newer);
      else if (same(lv, rv)) v = lv;
      else if (same(lv, bv)) v = rv;      // only remote changed it
      else if (same(rv, bv)) v = lv;      // only local changed it
      else v = newer === 'local' ? lv : rv;
      if (v !== undefined) out[k] = clone(v);
    }
    return out;
  }

  const newerOf = (l, r) => ((l && Number(l.updated)) || 0) > ((r && Number(r.updated)) || 0) ? 'local' : 'remote';

  // { key: object } maps (a repeating to-do's per-day records), merged entry by entry.
  function mergeEntries(b, l, r, recordNewer) {
    const bm = isObj(b) ? b : {}, lm = isObj(l) ? l : {}, rm = isObj(r) ? r : {};
    const out = {};
    const hadBase = isObj(b);
    for (const k of new Set([...Object.keys(lm), ...Object.keys(rm), ...Object.keys(bm)])) {
      const v = mergeOne(hadBase ? bm[k] : undefined, lm[k], rm[k], hadBase, (x, y) => (x && x.updated) || (y && y.updated) ? newerOf(x, y) : recordNewer);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  // One record present (or not) in base / local / remote.
  function mergeOne(b, l, r, hadBase, newerFn, nested) {
    if (l === undefined && r === undefined) return undefined;
    if (same(l, r)) return clone(l);
    if (b === undefined || !hadBase) {
      if (l === undefined) return clone(r);
      if (r === undefined) return clone(l);
      return mergeFields(undefined, l, r, newerFn(l, r), nested);
    }
    if (l === undefined) return same(r, b) ? undefined : clone(r); // deleted here; kept if changed there
    if (r === undefined) return same(l, b) ? undefined : clone(l);
    return mergeFields(b, l, r, newerFn(l, r), nested);
  }

  function mergeList(b, l, r, hadBase, nested) {
    const bm = byId(b), lm = byId(l), rm = byId(r);
    const out = new Map();
    for (const id of new Set([...lm.keys(), ...rm.keys(), ...bm.keys()])) {
      const v = mergeOne(hadBase ? bm.get(id) : undefined, lm.get(id), rm.get(id), hadBase, newerOf, nested);
      if (v !== undefined) out.set(id, v);
    }
    return out;
  }

  // Order of the categories: whichever side rearranged them since the base (judged on
  // the categories both already had), else remote's; new ones go at the end.
  function mergeOrder(b, l, r, kept) {
    const ids = (list) => (Array.isArray(list) ? list.map((s) => s.id) : []);
    const bo = ids(b), lo = ids(l), ro = ids(r);
    const common = (order, ref) => order.filter((id) => ref.includes(id));
    const moved = (order) => !!b && !same(common(order, bo), common(bo, order));
    const start = !r || (moved(lo) && !moved(ro)) ? lo : ro;
    const order = [];
    for (const id of [...start, ...lo, ...ro, ...kept.keys()]) if (kept.has(id) && !order.includes(id)) order.push(id);
    return order;
  }

  function mergeSet(b, l, r, hadBase) {
    const bs = new Set(hadBase && Array.isArray(b) ? b : []), ls = new Set(Array.isArray(l) ? l : []), rs = new Set(Array.isArray(r) ? r : []);
    const out = [];
    for (const x of new Set([...ls, ...rs])) {
      const keep = (ls.has(x) && rs.has(x)) || (ls.has(x) && !bs.has(x)) || (rs.has(x) && !bs.has(x));
      if (keep) out.push(x);
    }
    return out.sort();
  }

  // First sync on a device: its categories with the same name as a shared one become
  // that one (to-dos moved over); the rest are kept as they are.
  function matchSections(l, r) {
    const key = (s) => String(s.name || '').trim().toLowerCase();
    const shared = new Map(r.sections.map((s) => [key(s), s.id]));
    const ids = new Set(r.sections.map((s) => s.id));
    const moved = new Map();
    for (const s of l.sections) {
      const to = shared.get(key(s));
      if (to && to !== s.id && !ids.has(s.id)) moved.set(s.id, to);
    }
    if (!moved.size) return;
    l.sections = l.sections.filter((s) => !moved.has(s.id));
    for (const rec of [...l.tasks, ...l.series]) if (moved.has(rec.sectionId)) rec.sectionId = moved.get(rec.sectionId);
  }

  function merge(base, local, remote) {
    const l = pick(local);
    if (!remote) return l; // first device to sync: its copy becomes the shared one
    const r = pick(remote);
    const hadBase = !!base;
    const b = hadBase ? pick(base) : { sections: [], tasks: [], series: [], hiddenEvents: [] };
    if (!hadBase) matchSections(l, r);

    const seriesNested = { exceptions: (bv, lv, rv, newer) => mergeEntries(hadBase ? bv : undefined, lv, rv, newer) };
    const tasks = mergeList(b.tasks, l.tasks, r.tasks, hadBase);
    const series = mergeList(b.series, l.series, r.series, hadBase, seriesNested);
    const sections = mergeList(b.sections, l.sections, r.sections, hadBase);

    // A category deleted on one device but still used by a kept to-do comes back.
    const all = [byId(l.sections), byId(r.sections), byId(b.sections)];
    for (const rec of [...tasks.values(), ...series.values()]) {
      if (sections.has(rec.sectionId)) continue;
      const found = all.map((m) => m.get(rec.sectionId)).find(Boolean);
      if (found) sections.set(found.id, clone(found));
    }
    const order = mergeOrder(hadBase ? b.sections : null, l.sections, r.sections, sections);

    return {
      sections: order.map((id) => sections.get(id)),
      tasks: [...tasks.values()].sort((x, y) => (x.created || 0) - (y.created || 0) || (x.id < y.id ? -1 : 1)),
      series: [...series.values()].sort((x, y) => (x.created || 0) - (y.created || 0) || (x.id < y.id ? -1 : 1)),
      hiddenEvents: mergeSet(b.hiddenEvents, l.hiddenEvents, r.hiddenEvents, hadBase),
    };
  }

  return { merge, pick, equal, same, canon };
})();

if (typeof module !== 'undefined') module.exports = SyncMerge;
