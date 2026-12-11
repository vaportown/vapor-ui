// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import { boundedViewJSON } from './bounded-view-json.mjs';

export const MAX_RECORDING_BYTES = 8 * 1024 * 1024;
const MAX_SLOTS = 3600;
const MAX_LINE = 8192;
const MAX_DATE = 8_640_000_000_000_000;
const gapReasons = new Set(['reader_unavailable', 'clock_unavailable', 'clock_changed', 'missed_schedule', 'missed_window']);
const rateIssues = new Set(['unavailable', 'counter_reset', 'interface_changed', 'no_ticks', 'invalid_interval', 'overflow']);
const metrics = [
  ['cpu', 'CPU busy', '%', ['cpu_busy_basis_points'], 100, 0, 10000],
  ['memoryAvailable', 'Available memory', 'GiB', ['memory_available_bytes'], 2 ** 30],
  ['memoryFree', 'Free memory', 'GiB', ['memory_free_bytes'], 2 ** 30],
  ['disk', 'Vapor data disk used', 'GiB', ['vapor_data_filesystem', 'used_bytes'], 2 ** 30],
  ['root', 'System disk used', 'GiB', ['root_filesystem', 'used_bytes'], 2 ** 30],
  ['receive', 'Network receive', 'KiB/s', ['network', 'receive_bytes_per_second'], 1024],
  ['transmit', 'Network transmit', 'KiB/s', ['network', 'transmit_bytes_per_second'], 1024],
  ['battery', 'Battery', '%', ['power', 'battery_percent'], 1, 0, 100],
  ['chargingPower', 'Battery charging power', 'W', ['power', 'charging_milliwatts'], 1000],
  ['temperature', 'CPU temperature', '°C', ['cpu_temperature_millicelsius'], 1000, -273150],
  ['idle', 'Time since last input', 's', ['input_idle_seconds'], 1],
];
export const healthMetrics = Object.freeze(metrics.map(([id, label, unit]) => Object.freeze({ id, label, unit })));

function integer(value, min, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function rate(issues, field) {
  const value = issues?.[field];
  if (value === null) return null;
  return rateIssues.has(value) ? value : 'unavailable';
}

function sampleRow(entry) {
  const sample = entry.sample;
  if (sample?.version !== 1 || !integer(entry.started_at_unix_ms, 0, MAX_DATE) ||
      !integer(sample.observed_at_unix_ms, entry.started_at_unix_ms, MAX_DATE) ||
      !integer(sample.interval_ms, 0, Math.min(2000, entry.every_ms)) ||
      Math.abs(sample.observed_at_unix_ms - entry.started_at_unix_ms - sample.interval_ms) > 1000) return null;
  const values = {};
  for (const [id, , , path, divisor, min = 0, max] of metrics) {
    const raw = path.reduce((parent, key) => parent?.[key], sample);
    values[id] = integer(raw, min, max) ? raw / divisor : null;
  }
  const cpuIssue = rate(entry.rate_issues, 'cpu');
  const networkIssue = rate(entry.rate_issues, 'network');
  if (cpuIssue) values.cpu = null;
  if (networkIssue) values.receive = values.transmit = null;
  return {
    kind: 'sample', slot: entry.slot, start: entry.started_at_unix_ms, end: sample.observed_at_unix_ms,
    values, cpuIssue, networkIssue,
    pluggedIn: typeof sample.power?.external_power === 'boolean' ? sample.power.external_power : null,
    charging: typeof sample.power?.charging === 'boolean' ? sample.power.charging : null,
    thermal: ['nominal', 'fair', 'serious', 'critical'].includes(sample.thermal_pressure) ? sample.thermal_pressure : null,
  };
}

// Keep schedule slots independent of wall time. An explicit recording gap can
// separate two clock epochs, even when their displayed UTC windows overlap.
export function readHostRecording(text) {
  if (typeof text !== 'string' || !text.length || text.length > MAX_RECORDING_BYTES ||
      new TextEncoder().encode(text).length > MAX_RECORDING_BYTES) return null;
  let offset = 0;
  let nextSlot = 0;
  let everyMs;
  let previousEnd;
  let segment = 0;
  const rows = [];
  while (offset < text.length) {
    const newline = text.indexOf('\n', offset);
    const end = newline < 0 ? text.length : newline;
    if (end - offset > MAX_LINE || nextSlot >= MAX_SLOTS) return null;
    const entry = boundedViewJSON(text.slice(offset, end), MAX_LINE, 8, { signed: true });
    if (entry?.version !== 1 || entry.slot !== nextSlot || !integer(entry.every_ms, 1000, 60000) ||
        (everyMs !== undefined && entry.every_ms !== everyMs)) return null;
    everyMs = entry.every_ms;
    if (entry.kind === 'sample') {
      const row = sampleRow(entry);
      if (!row) return null;
      // Neighboring slots may read at opposite edges of their cadence.
      // A larger jump requires the producer's clock-discontinuity row.
      if (previousEnd !== undefined &&
          (row.start < previousEnd || row.end - previousEnd > 2 * everyMs + 1000)) return null;
      const between = entry.between_windows;
      row.between = previousEnd === undefined || !between ? null : {
        cpu: rate(between, 'cpu'), network: rate(between, 'network'),
      };
      previousEnd = row.end;
      row.segment = segment;
      rows.push(row);
      nextSlot++;
    } else if (entry.kind === 'gap' && integer(entry.slots, 1, MAX_SLOTS - nextSlot)) {
      rows.push({ kind: 'gap', slot: nextSlot, slots: entry.slots,
        reason: gapReasons.has(entry.reason) ? entry.reason : 'unavailable' });
      nextSlot += entry.slots;
      previousEnd = undefined;
      segment++;
    } else {
      return null;
    }
    if (nextSlot * everyMs > 3600000) return null;
    offset = end + 1;
  }
  return { rows, slots: nextSlot, everyMs };
}

// A recorder file carries no host identity. The caller can supply intervals for
// a capture with independently identified host and clock epoch. Plain file
// imports have no binding and consequently no session matches.
export function sessionsDuring(row, capture, intervals) {
  if (row?.kind !== 'sample' || row.start >= row.end || !capture || !Array.isArray(intervals) ||
      intervals.length > 1024) return [];
  const validName = value => typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
  if (capture.segment !== row.segment || !validName(capture.host) || !validName(capture.clock)) return [];
  const ids = new Set();
  for (const session of intervals) {
    if (session?.host === capture.host && session.clock === capture.clock && session.segment === row.segment && validName(session.id) &&
        integer(session.start, 0, MAX_DATE) && integer(session.end, session.start + 1, MAX_DATE) &&
        session.start < row.end && row.start < session.end) ids.add(session.id);
  }
  return [...ids];
}

const formatQuantity = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 });

// Compute a scale once for the selected metric. Moving the time cursor does not
// allocate or scan an extra array of readings.
export function healthScale(trace, id) {
  const metric = healthMetrics.find(item => item.id === id);
  if (!metric) return null;
  let low = Infinity, high = -Infinity, count = 0, missed = 0;
  for (const row of trace.rows) {
    if (row.kind === 'gap') { missed += row.slots; continue; }
    const value = row.values[id];
    if (value === null) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
    count++;
  }
  let unit = metric.unit, factor = 1;
  if (count && high < 1 && unit === 'GiB') { unit = 'MiB'; factor = 1024; }
  if (count && high < 1 && unit === 'KiB/s') { unit = 'B/s'; factor = 1024; }
  return { id, label: metric.label, count, missed, low: count ? low : null, high: count ? high : null,
    format: value => formatQuantity.format(value * factor) + ' ' + unit };
}

export function healthSlotDetails(row, scale, binding, intervals) {
  const words = reason => reason.replaceAll('_', ' ');
  if (row.kind === 'gap') return [['Reading', 'Gap · ' + words(row.reason)], ['Affected slots', String(row.slots)]];
  const value = row.values[scale.id];
  const counter = scale.id === 'cpu' ? 'cpu' : ['receive', 'transmit'].includes(scale.id) ? 'network' : null;
  const issue = counter === 'cpu' ? row.cpuIssue : counter === 'network' ? row.networkIssue : null;
  const first = new Date(row.start).toISOString(), last = new Date(row.end).toISOString();
  const time = first.slice(0, 10) === last.slice(0, 10)
    ? first.slice(0, 10) + ' · ' + first.slice(11, -1) + ' – ' + last.slice(11, -1) : first + ' – ' + last;
  const details = [[scale.label, value === null ? (issue ? words(issue) : 'Unavailable') : scale.format(value)],
    ['UTC window (end exclusive)', time]];
  if (counter) {
    const change = row.between?.[counter];
    details.push(['Since prior window', !row.between ? 'No comparison' : change ? words(change) : 'Counters consistent at endpoints']);
  }
  if (binding) details.push(['Overlapping sessions', sessionsDuring(row, binding, intervals).join(', ') || 'None']);
  const power = row.pluggedIn === null ? 'Unknown' : row.pluggedIn ? 'Plugged in' : 'On battery';
  details.push(['Power', power + (row.charging === true ? ' · charging' : '')], ['Thermal pressure', row.thermal ?? 'Unavailable']);
  return details;
}
