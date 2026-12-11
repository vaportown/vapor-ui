// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import { parseView } from './view-document.mjs';

// Only immutable projections produced here can be bound to a saved selection.
const fingerprints = new WeakMap();

function ownData(record, key) {
  const property = Object.getOwnPropertyDescriptor(record, key);
  if (!property?.enumerable || !Object.hasOwn(property, 'value')) throw new TypeError('Expected an own JSON data property');
  return property.value;
}

// The host supplies an already authorized snapshot. Only selected fields enter the render tree.
export function projectSessions(document, rows) {
  const view = parseView(document);
  if (!Array.isArray(rows)) throw new TypeError('Expected at most 256 session rows');
  const length = Object.getOwnPropertyDescriptor(rows, 'length').value;
  if (!Number.isSafeInteger(length) || length < 0 || length > 256) throw new TypeError('Expected at most 256 session rows');
  const ids = new Set();
  const fields = new Set(view.columns.map(c => c.field));
  const projected = [];
  for (let index = 0; index < length; index++) {
    const row = ownData(rows, index);
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('Expected a session row');
    const id = ownData(row, 'id');
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || ids.has(id))
      throw new TypeError('Expected a unique session ID');
    ids.add(id);
    const text = new Map();
    for (const field of fields) {
      const value = ownData(row, field);
      if (typeof value !== 'string' || value.length > 512) throw new TypeError('Invalid session field');
      // Flatten controls before the same text reaches the terminal, clipboard or DOM.
      text.set(field, value.replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u206f]/gu, ' '));
    }
    const cells = view.columns.map(c => Object.freeze({id:c.id, field:c.field, label:c.label, text:text.get(c.field)}));
    projected.push(Object.freeze({ref: 'session/' + id, cells: Object.freeze(cells)}));
  }
  const projection = Object.freeze({view, rows: Object.freeze(projected)});
  fingerprints.set(projection, null);
  return projection;
}

export function terminalText(projection) {
  return [projection.view.title, ...projection.rows.map(row =>
    row.cells.map(cell => cell.label + ': ' + cell.text).join('\n')
  )].join('\n\n');
}

// Offsets here count Unicode code points. DOM offsets are UTF-16 and must be converted by the caller.
export function selectionTarget(projection, frame, ref, columnId, range) {
  const row = projection.rows.find(candidate => candidate.ref === ref);
  const cell = row?.cells.find(candidate => candidate.id === columnId);
  if (!cell || !Number.isSafeInteger(frame) || frame < 0) throw new RangeError('Unknown selection');
  const target = {viewId: projection.view.id, revision: projection.view.revision, frame, ref, columnId, field: cell.field};
  if (range) {
    const points = [...cell.text];
    const start = ownData(range, 'start');
    const end = ownData(range, 'end');
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > points.length)
      throw new RangeError('Invalid text range');
    target.quote = Object.freeze({start, end,
      exact: points.slice(start, end).join(''),
      prefix: points.slice(Math.max(0, start - 16), start).join(''),
      suffix: points.slice(end, end + 16).join('')});
  }
  return Object.freeze(target);
}

// The two ordered tuples are the v1 wire preimages. Arrays stay in display order.
// Strings contain Unicode scalar values and retain their original normalization.
async function fingerprint(tuple) {
  const json = JSON.stringify(tuple, (_, value) => {
    if (typeof value === 'string' && !value.isWellFormed()) throw new TypeError('Unpaired Unicode surrogate');
    return value;
  });
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}

function scopedId(value) {
  if (typeof value !== 'string' || !value.length || value.length > 128 || /[^A-Za-z0-9._:-]/.test(value))
    throw new TypeError('Invalid selection scope ID');
  return value;
}

// Receipts are JSON records. Accessors, additional fields and legacy coordinates
// cannot supply evidence of an exact saved selection.
function recordValues(value, maximum) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
  const keys = Reflect.ownKeys(value);
  if (keys.length > maximum) return null;
  const result = Object.create(null);
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !property?.enumerable || !Object.hasOwn(property, 'value')) return null;
    result[key] = property.value;
  }
  return result;
}

function sameFields(actual, expected) {
  return actual && Object.keys(actual).length === Object.keys(expected).length &&
    Object.keys(expected).every(key => Object.hasOwn(actual, key) && actual[key] === expected[key]);
}

/** Bind a caller-authorized projection to its persistent instance and snapshot identities. */
export async function prepareSelectionReceipts(projection, scope) {
  const ids = recordValues(scope, 4);
  if (!ids) throw new TypeError('Expected selection scope data');
  const {instanceId, sourceId, snapshotId, frame} = ids;
  if (!fingerprints.has(projection) || !Number.isSafeInteger(frame) || frame < 0)
    throw new TypeError('Expected an authorized session projection and frame');
  const identity = {version: 1, instanceId: scopedId(instanceId), sourceId: scopedId(sourceId), snapshotId: scopedId(snapshotId)};
  const {view, rows} = projection;
  let hashes = fingerprints.get(projection);
  if (!hashes) {
    hashes = Promise.all([
      fingerprint(['vapor.session-view.v1', view.schema, view.id, view.revision, view.query, view.title,
        view.columns.map(c => [c.id, c.field, c.label])]),
      fingerprint(['vapor.session-rows.v1', rows.map(r => [r.ref, r.cells.map(c => c.text)])]),
    ]);
    fingerprints.set(projection, hashes);
  }
  const [viewDigest, dataDigest] = await hashes;
  const capture = async (ref, columnId, range) => {
    const target = selectionTarget(projection, frame, ref, columnId, range);
    const q = target.quote;
    const selectionDigest = await fingerprint(['vapor.session-selection.v1', instanceId, sourceId, snapshotId,
      frame, viewDigest, dataDigest, ref, columnId, q ? [q.start, q.end] : null]);
    return Object.freeze({...identity, viewDigest, dataDigest, selectionDigest, ...target});
  };
  return Object.freeze({
    capture,
    async resolve(receipt) {
      const fields = recordValues(receipt, 14);
      if (!fields || fields.frame !== frame || fields.viewDigest !== viewDigest || fields.dataDigest !== dataDigest ||
          typeof fields.selectionDigest !== 'string' || fields.selectionDigest.length !== 64 ||
          !Object.entries(identity).every(([key, value]) => fields[key] === value)) return null;
      const hasQuote = Object.hasOwn(fields, 'quote');
      const quote = hasQuote ? recordValues(fields.quote, 5) : undefined;
      if (hasQuote && (!quote || !Object.hasOwn(quote, 'start') || !Object.hasOwn(quote, 'end'))) return null;
      try {
        const fresh = await capture(fields.ref, fields.columnId, quote);
        if (hasQuote && !sameFields(quote, fresh.quote)) return null;
        if (hasQuote) fields.quote = fresh.quote;
        return sameFields(fields, fresh) ? fresh : null;
      } catch (error) {
        if (error instanceof RangeError) return null;
        throw error;
      }
    },
  });
}
