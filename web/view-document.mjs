// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// Keep the version 1 session selection format shared with Swift.
const query = 'sessions.list';
const fields = new Set(['name', 'status', 'project']);
const viewKeys = ['schema', 'id', 'revision', 'query', 'title', 'columns'];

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
