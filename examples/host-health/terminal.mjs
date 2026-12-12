// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import { healthMetrics, healthScale, healthSlotDetails, largestChangeLabel, MAX_RECORDING_BYTES, readHostRecording } from '../../web/host-health-view.mjs';

const [id = 'cpu', position = '1', ...rest] = process.argv.slice(2);
if (rest.length || !healthMetrics.some(metric => metric.id === id) || (position !== 'change' && !/^[1-9][0-9]{0,3}$/.test(position)) || process.stdin.isTTY) {
  console.error('Usage: node terminal.mjs [metric] [slot|change] < recording.ndjson\nMetrics: ' + healthMetrics.map(m => m.id).join(', '));
  process.exitCode = 2;
} else {
  const bytes = Buffer.allocUnsafe(MAX_RECORDING_BYTES);
  let size = 0;
  for await (const chunk of process.stdin) {
    const offset = size;
    size += chunk.length;
    if (size > MAX_RECORDING_BYTES) break;
    chunk.copy(bytes, offset);
  }
  let trace;
  if (size <= MAX_RECORDING_BYTES) {
    try { trace = readHostRecording(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))); }
    catch { /* Invalid encoding. */ }
  }
  if (!trace || Number(position) > trace.slots) {
    console.error('Recording or sampling slot unavailable.');
    process.exitCode = 1;
  } else {
    const scale = healthScale(trace, id);
    const row = position === 'change' ? scale.largest?.after : trace.rows.findLast(row => row.slot < Number(position));
    if (!row) {
      console.log(largestChangeLabel(scale));
    } else {
      console.log('Slot ' + (position === 'change' ? row.slot + 1 : position) + ' of ' + trace.slots + ' · ' + scale.count + ' measured');
      for (const [label, value] of healthSlotDetails(row, scale)) console.log(label + '  ' + value);
    }
  }
}
