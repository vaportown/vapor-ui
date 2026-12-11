// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// The editor supplies one permutation of the pinned publisher's stable IDs.
// Merge each surviving pair's relative order. A precedence cycle means the
// two edits cannot both be honored, so the caller retains the working edition.
export function mergeColumnOrder(base, shipped, personal, hidden = new Set()) {
  const original = base.columns.map(column => column.id).filter(id => !hidden.has(id));
  const incoming = shipped.columns.map(column => column.id);
  const before = (ids, a, b) => ids.indexOf(a) < ids.indexOf(b);
  const movedBefore = (a, b) => before(personal, a, b) !== before(original, a, b);
  for (const old of base.columns) {
    if (hidden.has(old.id) || !original.some(other => other !== old.id && movedBefore(old.id, other))) continue;
    const next = shipped.columns.find(column => column.id === old.id);
    if (!next || next.field !== old.field) {
      return {conflict: {id: old.id, field: next ? 'field' : 'columns', reason: next ? 'rebound' : 'deleted'}};
    }
  }

  // A label-only release (including initial application) preserves the complete
  // authored permutation. In particular, hiding a column does not move its slot.
  if (incoming.length === base.columns.length && base.columns.every((column, i) => incoming[i] === column.id)) {
    return personal.every((id, index) => incoming[index] === id) ? {} : {ids: Object.freeze([...personal])};
  }

  const remaining = incoming.filter(id => original.includes(id));
  const merged = [];
  // At most 16 columns. A pair always has a direction, so an acyclic
  // ordering has exactly one possible next element.
  while (remaining.length) {
    const index = remaining.findIndex(id => remaining.every(other =>
      other === id || (movedBefore(id, other) ? before(personal, id, other) : before(incoming, id, other))));
    if (index === -1) return {conflict: {id: base.id, field: 'columns', reason: 'order'}};
    merged.push(...remaining.splice(index, 1));
  }

  // Keep upstream additions with their nearest preceding publisher column.
  // A new prefix stays a prefix even when the personal layout moves its first column.
  const additions = new Map([[null, []]]);
  let anchor = null;
  for (const id of incoming) {
    if (original.includes(id)) {
      anchor = id;
      additions.set(anchor, []);
    } else {
      additions.get(anchor).push(id);
    }
  }
  const ids = [...additions.get(null), ...merged.flatMap(id => [id, ...additions.get(id)])];
  return ids.every((id, index) => incoming[index] === id) ? {} : {ids: Object.freeze(ids)};
}
