// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import { parseView } from './view-document.mjs';

// The host supplies an already authorized snapshot. Only selected fields enter the render tree.
export function projectSessions(document, rows) {
  const view = parseView(document);
  if (!Array.isArray(rows) || rows.length > 256) throw new TypeError('Expected at most 256 session rows');
  const ids = new Set();
  const projected = rows.map(row => {
    if (!row || typeof row.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(row.id) || ids.has(row.id))
      throw new TypeError('Expected a unique session ID');
    ids.add(row.id);
    const cells = view.columns.map(column => {
      const value = row[column.field];
      if (typeof value !== 'string' || value.length > 512) throw new TypeError('Invalid session field');
      // Flatten controls before the same text reaches the terminal, clipboard or DOM.
      const text = value.replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u206f]/gu, ' ');
      return Object.freeze({id: column.id, field: column.field, label: column.label, text});
    });
    return Object.freeze({ref: 'session/' + row.id, cells: Object.freeze(cells)});
  });
  return Object.freeze({view, rows: Object.freeze(projected)});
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
    if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 ||
      range.start >= range.end || range.end > points.length) throw new RangeError('Invalid text range');
    target.quote = Object.freeze({start: range.start, end: range.end,
      exact: points.slice(range.start, range.end).join(''),
      prefix: points.slice(Math.max(0, range.start - 16), range.start).join(''),
      suffix: points.slice(range.end, range.end + 16).join('')});
  }
  return Object.freeze(target);
}
