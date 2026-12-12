// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { healthScale, healthSlotDetails, largestChangeLabel, readHostRecording, sessionsDuring } from '../web/host-health-view.mjs';
import { recording } from '../examples/host-health/fixture.mjs';
import { boundedViewJSON } from '../web/bounded-view-json.mjs';

const sample = () => JSON.parse(recording.split('\n')[0]);
const wire = lines => lines.map(line => JSON.stringify(line)).join('\n') + '\n';

test('reads measured zero, missing values, signed temperatures and local power', () => {
  const line = sample();
  line.sample.cpu_busy_basis_points = 0;
  line.sample.cpu_temperature_millicelsius = -1750;
  const row = readHostRecording(wire([line])).rows[0];
  assert.equal(row.values.cpu, 0);
  assert.equal(row.values.temperature, -1.75);
  assert.equal(row.values.memoryAvailable, null);
  assert.equal(row.pluggedIn, true);
  assert.equal(row.charging, false);
  assert.equal(boundedViewJSON('{"value":-1}', 100, 3), null);
});

test('uses slot order and preserves gaps and reset reasons', () => {
  const line = sample();
  line.rate_issues.network = 'counter_reset';
  const backwards = structuredClone(line);
  backwards.slot = 1;
  assert.equal(readHostRecording(wire([line,backwards])), null);
  backwards.slot = 3;
  const gap = {version:1, kind:'gap', slot:1, slots:2, every_ms:1000, reason:'clock_changed'};
  const trace = readHostRecording(wire([line,gap,backwards]));
  assert.equal(trace.slots, 4);
  assert.equal(trace.rows[1].slots, 2);
  assert.equal(trace.rows[2].segment, 1);
  assert.equal(trace.rows[2].between, null);
  assert.equal(trace.rows[0].values.receive, null);
  assert.equal(trace.rows[0].networkIssue, 'counter_reset');
});

test('rejects repeated keys, oversized input, invalid clocks, cadence and discontinuous slot IDs', () => {
  const first = sample();
  const json = JSON.stringify(first);
  assert.equal(readHostRecording(json.replace('"version":1','"version":1,"version":1')), null);
  assert.equal(readHostRecording(json.replace('"interval_ms":250','"interval_ms":250.00000000000001')), null);
  assert.equal(readHostRecording(' '.repeat(8193)), null);
  assert.equal(readHostRecording('\n' + json), null);
  for (const change of [x => x.slot = 1, x => x.every_ms = 2, x => x.version = 7,
      x => x.started_at_unix_ms = x.sample.observed_at_unix_ms + 1]) {
    const line = sample(); change(line); assert.equal(readHostRecording(wire([line])), null);
  }
  const gap = slots => ({version:1, kind:'gap', slot:0, every_ms:1000, slots, reason:'missed_schedule'});
  assert.equal(readHostRecording(wire([gap(3600)])).slots, 3600);
  assert.equal(readHostRecording(wire([gap(3601)])), null);
  assert.equal(readHostRecording(wire([{...gap(61),every_ms:60000}])), null);
  assert.equal(readHostRecording(wire([gap(1), {...gap(1),slot:1,every_ms:2000}])), null);
});

test('overlap needs the same host, clock, segment and intersecting known half-open intervals', () => {
  const row = readHostRecording(recording).rows[0];
  const capture = { host:'desk', clock:'boot-a', segment:0 };
  const one = { host:'desk', clock:'boot-a', segment:0, id:'one', start:row.start, end:row.end };
  const two = {...one, id:'two', start:row.start - 1, end:row.start + 1};
  const invalid = [
    {...one,id:'older',end:row.start,start:row.start - 4},
    {...one,id:'later',start:row.end,end:row.end + 4},
    {...one,id:'other',host:'phone'},
    {...one,id:'other-boot',clock:'boot-b'},
    {...one,id:'open',end:null},
    {...one,id:'prior-clock-window',segment:1},
  ];
  const all = [one,two,one,...invalid];
  assert.deepEqual(sessionsDuring(row,capture,all), ['one','two']);
  assert.deepEqual(sessionsDuring(row,null,all), []);
  assert.deepEqual(sessionsDuring(row,{...capture,segment:1},all), []);
  assert.deepEqual(sessionsDuring({...row,kind:'gap'},capture,all), []);
});


test('an interface change between windows preserves the current valid rate', () => {
  const first = sample(), second = sample();
  second.slot = 1;
  second.started_at_unix_ms += 1000;
  second.sample.observed_at_unix_ms += 1000;
  second.between_windows = { cpu: null, network: 'interface_changed' };
  const rows = readHostRecording(wire([first, second])).rows;
  assert.equal(rows[0].between, null);
  assert.equal(rows[1].between.network, 'interface_changed');
  assert.equal(rows[1].values.receive, 64);
});

test('long acquisitions and a UTC jump across consecutive measured slots are refused', () => {
  const first = sample(), next = sample();
  next.slot = 1;
  next.started_at_unix_ms += 86400000;
  next.sample.observed_at_unix_ms += 86400000;
  assert.equal(readHostRecording(wire([first,next])), null);
  const gap = {kind:'gap',slot:1,slots:1,version:1,every_ms:1000,reason:'clock_changed'};
  next.slot = 2;
  assert.ok(readHostRecording(wire([first,gap,next])));
  first.every_ms = 60000;
  first.sample.interval_ms = 15000;
  first.sample.observed_at_unix_ms = first.started_at_unix_ms + 15000;
  assert.equal(readHostRecording(wire([first])), null);
});

test('flat, zero and missing readings use the same scale and units in the details', () => {
  const line = sample();
  line.sample.vapor_data_filesystem.used_bytes = 24 * 2 ** 20;
  line.sample.network.receive_bytes_per_second = 0;
  const trace = readHostRecording(wire([line]));
  for (const [id, expected] of [['disk', '24 MiB'], ['receive', '0 B/s'], ['temperature', 'Unavailable']]) {
    const scale = healthScale(trace, id);
    assert.equal(scale.low, scale.high);
    assert.equal(scale.count, id === 'temperature' ? 0 : 1);
    assert.equal(healthSlotDetails(trace.rows[0], scale)[0][1], expected);
  }
});

test('terminal consumes recorder stdin, honors gap slots and rejects unavailable or malformed input', () => {
  const terminal = fileURLToPath(new URL('../examples/host-health/terminal.mjs', import.meta.url));
  const run = (slot, input) => spawnSync(process.execPath, [terminal,'cpu',slot], { input, encoding:'utf8' });
  const measured = run('3', recording);
  assert.equal(measured.status, 0);
  const trace = readHostRecording(recording);
  const [label, value] = healthSlotDetails(trace.rows[2], healthScale(trace, 'cpu'))[0];
  assert.ok(measured.stdout.includes(label + '  ' + value));
  const gap = run('8', recording);
  assert.equal(gap.status, 0);
  assert.match(gap.stdout, /Gap · missed schedule/);
  assert.match(gap.stdout, /Affected slots  2/);
  for (const [slot,input] of [['14',recording], ['1',Buffer.from([255])], ['0',recording]]) {
    const invalid = run(slot, input);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.stdout, '');
  }
});

test('largest changes use comparable adjacent observations and keep the earliest tie', () => {
  const events = recording.split('\n').map(JSON.parse);
  const trace = readHostRecording(recording);
  const cpu = healthScale(trace, 'cpu');
  assert.equal(largestChangeLabel(cpu), 'Slots 3–4 · +38 percentage points');
  const end = cpu.largest.after;
  const binding = { host:'demo', clock:'capture', segment:end.segment };
  const middle = [{ ...binding, id:'Between readings', start:cpu.largest.before.end, end:end.start }];
  assert.deepEqual(healthSlotDetails(end, cpu, binding, middle).filter(([key]) => key.includes('sessions') || key.includes('Sessions')), [
    ['Overlapping sessions', 'No matching interval'], ['Sessions during comparison span', 'Between readings'],
  ]);
  assert.equal(healthSlotDetails(end, cpu).some(([key]) => /sessions/i.test(key)), false);

  const first = events.slice(0, 3);
  for (const [i,event] of first.entries()) event.sample.cpu_busy_basis_points = [0, 100, 0][i];
  const tied = healthScale(readHostRecording(wire(first)), 'cpu');
  assert.equal(tied.largest.before.slot, 0);
  assert.equal(largestChangeLabel(tied), 'Slots 1–2 · +1 percentage point');
  for (const [i,event] of first.entries()) event.sample.cpu_busy_basis_points = i + 2;
  const fractional = healthScale(readHostRecording(wire(first)), 'cpu');
  assert.equal(largestChangeLabel(fractional), 'Slots 1–2 · +0.01 percentage points');
  first[1].rate_issues.cpu = 'unavailable';
  assert.equal(healthScale(readHostRecording(wire(first)), 'cpu').largest, null);
  first[1].rate_issues.cpu = null;
  first[1].between_windows = first[2].between_windows = {cpu:'counter_reset', network:'interface_changed'};
  assert.equal(healthScale(readHostRecording(wire(first)), 'cpu').pairs, 0);
  assert.equal(healthScale(readHostRecording(wire(first)), 'receive').pairs, 0);
  const gapped = readHostRecording(wire([events[5],events[6],events[7]].map((event,i) => ({...event,slot:[0,1,3][i]}))));
  assert.equal(healthScale(gapped, 'disk').pairs, 0);
  assert.equal(largestChangeLabel(healthScale(trace,'battery')), 'No change between comparable slots');
});

test('different disks or network interfaces do not supply a change', () => {
  const pair = recording.split('\n').slice(0,2).map(JSON.parse);
  const after = pair[1].sample;
  after.network.interface_index++;
  after.vapor_data_filesystem.location = 'existing_ancestor';
  const read = id => healthScale(readHostRecording(wire(pair)), id);
  assert.equal(read('receive').pairs, 0);
  assert.equal(read('disk').pairs, 0);
  after.vapor_data_filesystem.location = 'existing_directory';
  after.vapor_data_filesystem.total_bytes++;
  assert.equal(read('disk').pairs, 0);
  after.vapor_data_filesystem.total_bytes = 'private field';
  after.network.interface_index = ['private field'];
  assert.doesNotMatch(JSON.stringify(readHostRecording(wire(pair))), /private field/);
});
