// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import { healthMetrics, MAX_RECORDING_BYTES, readHostRecording, healthScale, healthSlotDetails, largestChangeLabel } from '../../web/host-health-view.mjs';
import * as demo from './fixture.mjs';

const byId = id => document.getElementById(id);
const canvas = byId('chart'), metric = byId('metric'), cursor = byId('cursor');
let trace, scale, fixture = false, reader;
for (const item of healthMetrics) {
  const option = new Option(item.label, item.id);
  metric.add(option);
}

function setTrace(next, isFixture, message) {
  trace = next;
  fixture = isFixture;
  scale = null;
  byId('source').textContent = message;
  byId('panel').hidden = !trace;
  if (!trace) {
    byId('details').replaceChildren();
    for (const id of ['range','domain','high','low','gap-key','change-range']) byId(id).textContent = '';
    byId('position').textContent = '';
    cursor.max = 1;
    cursor.value = 1;
    canvas.width = canvas.width;
    return;
  }
  cursor.max = trace.slots;
  cursor.value = 1;
  selectMetric();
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
  const { id: key, low: min, high: max } = scale;
  ctx.strokeStyle = color('ink-secondary');
  ctx.globalAlpha = .25;
  ctx.lineWidth = 1;
  for (const y of [5, rect.height - 5]) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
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

function selectMetric() {
  scale = healthScale(trace, metric.value);
  byId('range').textContent = scale.count ? scale.count + ' measured slots of ' + trace.slots : 'No measured values for this metric';
  byId('high').textContent = scale.count ? scale.format(scale.high) : '';
  byId('low').textContent = scale.count && scale.high !== scale.low ? scale.format(scale.low) : '';
  byId('domain').textContent = !scale.count ? '' : scale.high === scale.low
    ? 'All measured slots at ' + scale.format(scale.low)
    : 'Measured range from ' + scale.format(scale.low) + ' to ' + scale.format(scale.high);
  byId('change-range').textContent = largestChangeLabel(scale);
  byId('jump-change').disabled = !scale.largest;
  byId('gap-key').textContent = scale.missed ? 'Sampling gap' : '';
  render();
}
function render() {
  if (!trace) return;
  const index = Number(cursor.value) - 1;
  const row = trace.rows.findLast(candidate => candidate.slot <= index);
  byId('position').textContent = cursor.value + ' of ' + trace.slots;
  const binding = fixture && row.kind === 'sample' ? { ...demo.source, segment: row.segment } : null;
  const details = healthSlotDetails(row, scale, binding, demo.sessions);
  byId('details').replaceChildren(...details.flatMap(([label, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; return [dt, dd];
  }));
  draw();
}

byId('jump-change').addEventListener('click', () => {
  if (!scale?.largest) return;
  cursor.value = scale.largest.after.slot + 1;
  render();
});
cursor.addEventListener('input', render);
metric.addEventListener('change', selectMetric);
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
