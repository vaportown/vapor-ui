// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import {mergeColumnOrder} from './column-order.mjs';
import {boundedViewJSON} from './bounded-view-json.mjs';

// This reference format accepts JSON data. Its only query reads supplied session rows.
const query = 'sessions.list';
const fields = new Set(['name', 'status', 'project']);
const viewKeys = ['schema', 'id', 'revision', 'query', 'title', 'columns'];
const editKeys = {
  renameView: ['op', 'title'],
  renameColumn: ['op', 'id', 'label'],
  hideColumn: ['op', 'id'],
  orderColumns: ['op', 'ids'],
};

function requireValue(condition, message) {
  if (!condition) throw new TypeError(message);
}

function record(value, keys) {
  requireValue(value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), 'Expected a JSON object');
  requireValue(Reflect.ownKeys(value).length === keys.length && keys.every(key => {
    const property = Object.getOwnPropertyDescriptor(value, key);
    return property?.enumerable && Object.hasOwn(property, 'value');
  }), 'Unexpected or missing document property');
}

function list(value, maximum) {
  requireValue(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype &&
    value.length <= maximum && Reflect.ownKeys(value).length === value.length + 1,
    'Expected a bounded JSON array');
  for (let i = 0; i < value.length; i++) {
    const property = Object.getOwnPropertyDescriptor(value, i);
    requireValue(property?.enumerable && Object.hasOwn(property, 'value'), 'Expected a JSON array item');
  }
}

function identifier(value) {
  requireValue(typeof value === 'string' && value.length <= 64 && /^[a-z][a-z0-9-]*$/.test(value),
    'Invalid stable identifier');
  return value;
}

function label(value) {
  requireValue(typeof value === 'string' && value.length <= 96 && value.trim().length > 0 &&
    !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u206f\ue000-\uf8ff\u{f0000}-\u{10fffd}]/u.test(value), 'Invalid display label');
  return value;
}

export function parseView(value) {
  record(value, viewKeys);
  requireValue(value.schema === 1 && value.query === query, 'Unsupported schema or session query');
  requireValue(Number.isSafeInteger(value.revision) && value.revision > 0, 'Invalid shipped revision');
  list(value.columns, 16);
  requireValue(value.columns.length > 0, 'A view must contain a column');
  const ids = new Set();
  const columns = value.columns.map(column => {
    record(column, ['id', 'field', 'label']);
    const id = identifier(column.id);
    requireValue(!ids.has(id) && fields.has(column.field), 'Duplicate column ID or unsupported field');
    ids.add(id);
    return Object.freeze({id, field: column.field, label: label(column.label)});
  });
  return Object.freeze({
    schema: 1, id: identifier(value.id), revision: value.revision, query,
    title: label(value.title), columns: Object.freeze(columns),
  });
}

function parseBatch(base, value) {
  record(value, ['viewId', 'baseRevision', 'edits']);
  requireValue(value.viewId === base.id && value.baseRevision === base.revision,
    'Edit batch belongs to a different view or revision');
  list(value.edits, 32);
  const seen = new Set();
  const edits = value.edits.map(edit => {
    const op = edit && Object.getOwnPropertyDescriptor(edit, 'op')?.value;
    requireValue(typeof op === 'string' && Object.hasOwn(editKeys, op), 'Unknown view edit');
    record(edit, editKeys[op]);
    if (op === 'orderColumns') {
      requireValue(!seen.has('columns:order'), 'Duplicate column order');
      seen.add('columns:order');
      list(edit.ids, 16);
      const ids = edit.ids.map(identifier);
      requireValue(ids.length === base.columns.length && new Set(ids).size === ids.length &&
        base.columns.every(column => ids.includes(column.id)), 'Expected every base column exactly once');
      return Object.freeze({op, ids: Object.freeze(ids)});
    }
    const target = op === 'renameView' ? null : identifier(edit.id);
    requireValue(!seen.has(target), 'More than one edit for the same target');
    seen.add(target);
    if (op === 'renameView') return Object.freeze({op, title: label(edit.title)});
    requireValue(base.columns.some(column => column.id === target), 'Unknown base column');
    if (op === 'renameColumn') return Object.freeze({op, id: target, label: label(edit.label)});
    return Object.freeze({op, id: target});
  });
  return Object.freeze({viewId: base.id, baseRevision: base.revision, edits: Object.freeze(edits)});
}

function apply(base, edits) {
  let title = base.title;
  const order = edits.find(edit => edit.op === 'orderColumns');
  let columns = order ? order.ids.map(id => base.columns.find(column => column.id === id)) : [...base.columns];
  for (const edit of edits) {
    if (edit.op === 'renameView') title = edit.title;
    if (edit.op === 'hideColumn') columns = columns.filter(column => column.id !== edit.id);
    if (edit.op === 'renameColumn') {
      columns = columns.map(column => column.id === edit.id
        ? Object.freeze({...column, label: edit.label}) : column);
    }
  }
  requireValue(columns.length > 0, 'Edits would hide every column');
  return Object.freeze({...base, title, columns: Object.freeze(columns)});
}

export function applyViewEdits(baseValue, batchValue) {
  const base = parseView(baseValue);
  return apply(base, parseBatch(base, batchValue).edits);
}

export function rebaseView(baseValue, shippedValue, batchValue) {
  const base = parseView(baseValue);
  const shipped = parseView(shippedValue);
  requireValue(shipped.id === base.id && shipped.revision >= base.revision, 'Invalid upgrade target');
  requireValue(shipped.revision !== base.revision || JSON.stringify(shipped) === JSON.stringify(base),
    'Shipped view changed without a revision');
  const original = parseBatch(base, batchValue);
  const personal = apply(base, original.edits);
  const pending = [];
  const conflicts = [];
  const hidden = new Set(original.edits.filter(edit => edit.op === 'hideColumn').map(edit => edit.id));
  function conflict(id, field, reason) {
    conflicts.push(Object.freeze({id, field, reason}));
  }

  for (const edit of original.edits) {
    if (edit.op === 'orderColumns') {
      const order = mergeColumnOrder(base, shipped, edit.ids, hidden);
      if (order.conflict) conflicts.push(Object.freeze(order.conflict));
      if (order.ids) pending.push(Object.freeze({op: 'orderColumns', ids: order.ids}));
      continue;
    }
    if (edit.op === 'renameView') {
      if (edit.title === base.title || edit.title === shipped.title) continue;
      if (shipped.title !== base.title) conflict(base.id, 'title', 'changed');
      else pending.push(edit);
      continue;
    }
    const old = base.columns.find(column => column.id === edit.id);
    const next = shipped.columns.find(column => column.id === edit.id);
    if (edit.op === 'renameColumn' && edit.label === old.label) continue;
    if (!next) {
      if (edit.op === 'renameColumn') conflict(edit.id, 'label', 'deleted');
      continue;
    }
    if (next.field !== old.field) {
      conflict(edit.id, 'field', 'rebound');
      continue;
    }
    if (edit.op === 'renameColumn' && edit.label === next.label) continue;
    if (next.label !== old.label) conflict(edit.id, 'label', 'changed');
    else pending.push(edit);
  }
  if (pending.filter(edit => edit.op === 'hideColumn').length === shipped.columns.length) {
    conflict(shipped.id, 'columns', 'empty');
  }
  const hasConflict = conflicts.length > 0;
  const batch = hasConflict ? original : Object.freeze({
    viewId: shipped.id, baseRevision: shipped.revision, edits: Object.freeze(pending),
  });
  return Object.freeze({
    disposition: hasConflict ? 'conflict' : 'rebased',
    view: hasConflict ? personal : apply(shipped, pending),
    conflicts: Object.freeze(conflicts),
    batch,
  });
}

// A presentation proposal changes how a Sessions fork is drawn. Authoring it cannot
// open a host query or grant access to a series. The host witnesses the current fork.
const reviewedPresentations = new WeakSet();
export const isReviewedFuelPresentation = value => reviewedPresentations.has(value);

function proposedOperation(view, scope, source, maximum, depth) {
  if (view.id !== 'sessions' || typeof source !== 'string' || source.length > maximum ||
      typeof scope?.instance !== 'string' || typeof scope.publisher !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(scope.instance) ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(scope.publisher) ||
      !Number.isSafeInteger(scope.generation) || scope.generation < 1) return null;
  const lines = source.replaceAll('\r\n', '\n').trimEnd().split('\n');
  if (lines.shift() !== '```vapor-view-edit' || lines.pop() !== '```') return null;
  const body = lines.join('\n');
  const edit = boundedViewJSON(body, maximum, depth);
  if (edit === null || Array.isArray(edit) || typeof edit !== 'object' ||
      Object.keys(edit).length !== 3 || edit.viewId !== view.id || edit.baseRevision !== view.revision ||
      !Array.isArray(edit.edits) || edit.edits.length !== 1) return null;
  return edit.edits[0];
}

export function reviewFuelPresentation(viewValue, scope, source) {
  const view = parseView(viewValue);
  const operation = proposedOperation(view, scope, source, 1024, 3);
  if (!operation || typeof operation !== 'object' || Array.isArray(operation) ||
      Object.keys(operation).length !== 1 || operation.op !== 'showFuelWindow') return null;
  const expected = {viewId: view.id, baseRevision: view.revision, edits: [{op: 'showFuelWindow'}]};
  const fence = '```vapor-view-edit\n' + JSON.stringify(expected) + '\n```';
  const review = Object.freeze({instance: scope.instance, publisher: scope.publisher, generation: scope.generation,
    table: JSON.stringify(view), source: fence});
  reviewedPresentations.add(review);
  return review;
}

export function fuelPresentationApplies(review, view, scope) {
  if (!isReviewedFuelPresentation(review)) return false;
  const current = reviewFuelPresentation(view, scope, review.source);
  return current !== null && review.instance === current.instance && review.publisher === current.publisher &&
    review.generation === current.generation && review.table === current.table;
}

const reviewedOrders = new WeakSet();

export function reviewColumnOrder(viewValue, scope, source) {
  const view = parseView(viewValue);
  const op = proposedOperation(view, scope, source, 2048, 4);
  if (op?.op !== 'orderColumns') return null;
  try {
    const batch = parseBatch(view, {viewId: view.id, baseRevision: view.revision, edits: [op]});
    const review = Object.freeze({instance: scope.instance, publisher: scope.publisher, generation: scope.generation,
      table: JSON.stringify(view), ids: batch.edits[0].ids});
    reviewedOrders.add(review);
    return review;
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

// Resolve the reviewed visible IDs against the entire current edition. Keep hidden
// columns in their own slots and preserve the person's existing headings and hides.
export function reviewedColumnBatch(review, base, currentBatch, scope) {
  if (!reviewedOrders.has(review) || review.instance !== scope?.instance ||
      review.publisher !== scope.publisher || review.generation !== scope.generation) return null;
  const current = applyViewEdits(base, currentBatch);
  if (review.table !== JSON.stringify(current)) return null;
  if (current.columns.every((column, i) => column.id === review.ids[i])) return parseBatch(parseView(base), currentBatch);
  const previous = currentBatch.edits.find(edit => edit.op === 'orderColumns')?.ids ?? base.columns.map(col => col.id);
  const visible = new Set(review.ids);
  let index = 0;
  const ids = previous.map(id => visible.has(id) ? review.ids[index++] : id);
  return rebaseView(base, base, {...currentBatch,
    edits: [...currentBatch.edits.filter(edit => edit.op !== 'orderColumns'), {op: 'orderColumns', ids}]}).batch;
}
