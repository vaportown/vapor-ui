// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import { healthMetrics, MAX_RECORDING_BYTES, readHostRecording, sessionsDuring } from '../../web/host-health-view.mjs';
import * as demo from './fixture.mjs';

const byId = id => document.getElementById(id);
const canvas = byId('chart'), metric = byId('metric'), cursor = byId('cursor');
const quantity = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 });
let trace, fixture = false, reader;
for (const item of healthMetrics) {
  const option = new Option(item.label, item.id);
  option.dataset.unit = item.unit;
  metric.add(option);
}

function setTrace(next, isFixture, message) {
  trace = next;
  fixture = isFixture;
  byId('source').textContent = message;
  byId('panel').hidden = !trace;
  if (!trace) {
    byId('details').replaceChildren();
    byId('range').textContent = '';
    byId('position').textContent = '';
    cursor.max = 1;
    cursor.value = 1;
    canvas.width = canvas.width;
    return;
  }
  cursor.max = trace.slots;
  cursor.value = 1;
  render();
}

function draw() {
  if (!trace) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(devicePixelRatio || 1, 3);
  const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  const theme = getComputedStyle(canvas), color = key => theme.getPropertyValue('--vapor-' + key);
  const key = metric.value, available = trace.rows.flatMap(row =>
    row.kind === 'sample' && row.values[key] !== null ? [row.values[key]] : []);
  const min = available.length ? Math.min(...available) : 0;
  const max = available.length ? Math.max(...available) : 0;
  const unit = metric.selectedOptions[0].dataset.unit;
  byId('range').textContent = available.length
    ? quantity.format(min) + (min === max ? '' : ' – ' + quantity.format(max)) + ' ' + unit + ' · ' + available.length + ' readings'
    : 'No measured values for this metric';
  const width = rect.width / trace.slots;
  for (const row of trace.rows) {
    if (row.kind === 'gap') {
      ctx.fillStyle = color('ink-secondary'); ctx.globalAlpha = .16;
      ctx.fillRect(row.slot * width, 0, row.slots * width, rect.height); ctx.globalAlpha = 1;
    } else if (row.values[key] !== null) {
      const y = max === min ? rect.height / 2 : 5 + (max - row.values[key]) / (max - min) * (rect.height - 10);
      ctx.fillStyle = color('status-neutral');
      ctx.beginPath(); ctx.arc((row.slot + .5) * width, y, Math.min(4, Math.max(1, width / 3)), 0, 2 * Math.PI); ctx.fill();
    }
  }
  const x = (Number(cursor.value) - .5) * width;
  ctx.strokeStyle = color('ink-primary'); ctx.setLineDash([3, 4]); ctx.beginPath();
  ctx.moveTo(x, 0); ctx.lineTo(x, rect.height); ctx.stroke(); ctx.setLineDash([]);
}

const words = code => code.replaceAll('_', ' ');
function render() {
  if (!trace) return;
  const index = Number(cursor.value) - 1;
  const row = trace.rows.findLast(candidate => candidate.slot <= index);
  const unit = metric.selectedOptions[0].dataset.unit;
  byId('position').textContent = cursor.value + ' of ' + trace.slots;
  const details = [];
  if (row.kind === 'gap') {
    details.push(['Reading', 'Gap · ' + words(row.reason)], ['Affected slots', String(row.slots)]);
  } else {
    const key = metric.value, value = row.values[key];
    const issue = key === 'cpu' ? row.cpuIssue : ['receive','transmit'].includes(key) ? row.networkIssue : null;
    details.push([metric.selectedOptions[0].textContent, value === null ? (issue ? words(issue) : 'Unavailable') : quantity.format(value) + ' ' + unit],
      ['UTC window (end exclusive)', new Date(row.start).toISOString() + ' – ' + new Date(row.end).toISOString()]);
    const comparison = key === 'cpu' ? 'cpu' : ['receive','transmit'].includes(key) ? 'network' : null;
    if (comparison) {
      const issue = row.between?.[comparison];
      details.push(['Since prior window', !row.between ? 'No comparison' : issue ? words(issue) : 'Counters consistent at endpoints']);
    }
    if (fixture) {
      const names = sessionsDuring(row, { ...demo.source, segment: row.segment }, demo.sessions);
      details.push(['Overlapping sessions', names.join(', ') || 'None']);
    }
    const power = row.pluggedIn === null ? 'Unknown' : row.pluggedIn ? 'Plugged in' : 'On battery';
    details.push(['Power', power + (row.charging === true ? ' · charging' : '')], ['Thermal pressure', row.thermal ?? 'Unavailable']);
  }
  byId('details').replaceChildren(...details.flatMap(([label, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; return [dt, dd];
  }));
  draw();
}

cursor.addEventListener('input', render);
metric.addEventListener('change', render);
canvas.addEventListener('click', event => {
  if (!trace) return;
  const rect = canvas.getBoundingClientRect();
  cursor.value = Math.min(trace.slots, Math.max(1, Math.floor((event.clientX - rect.left) / rect.width * trace.slots) + 1));
  render();
});
new ResizeObserver(draw).observe(canvas);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
byId('file').addEventListener('change', event => {
  const file = event.target.files[0];
  if (!file) return;
  reader?.terminate();
  reader = undefined;
  setTrace(null, false, 'Reading local file…');
  const finish = next => setTrace(next, false, next ? 'Local recording · ' + next.slots + ' scheduled slots · ' + next.everyMs + ' ms apart'
    : 'Unable to read this recording. Choose a version 1 NDJSON series up to 8 MiB.');
  if (file.size > MAX_RECORDING_BYTES) return finish(null);
  let pending;
  try {
    pending = new Worker(new URL('./reader.mjs', import.meta.url), { type: 'module' });
    reader = pending;
    const complete = next => {
      if (reader !== pending) return;
      pending.terminate();
      reader = undefined;
      finish(next);
    };
    pending.onmessage = event => complete(event.data);
    pending.onerror = () => complete(null);
    pending.postMessage(file);
  } catch {
    pending?.terminate();
    reader = undefined;
    finish(null);
  }
});
setTrace(readHostRecording(demo.recording), true, 'Synthetic example · Two sessions on one host');
