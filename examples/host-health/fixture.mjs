// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

const start = Date.UTC(2026, 0, 1, 12);
export const source = { host: 'demo-host', clock: 'demo-clock' };
export const sessions = [
  { ...source, id: 'Run web tests', segment: 0, start: start + 900, end: start + 7300 },
  { ...source, id: 'Index workspace', segment: 0, start: start + 2300, end: start + 9460 },
  { ...source, id: 'Index workspace', segment: 1, start: start + 8000, end: start + 9460 },
];
const percentages = [8, 11, 20, 58, 83, 76, 0, 0, 42, 36, 14, 11, 8];
const lines = [];
for (let slot = 0; slot < percentages.length; slot++) {
  const entry = { version: 1, slot, every_ms: 1000 };
  if (slot === 7) continue;
  if (slot === 6) {
    lines.push({ ...entry, kind: 'gap', slots: 2, observed_at_unix_ms: start + 7900, reason: 'missed_schedule' });
    continue;
  }
  const percent = percentages[slot];
  lines.push({ ...entry, kind: 'sample', started_at_unix_ms: start + slot * 1000,
    rate_issues: { cpu: null, network: null }, between_windows: slot === 0 || slot === 8 ? null : { cpu: null, network: null },
    sample: { version: 1, observed_at_unix_ms: start + slot * 1000 + 250, interval_ms: 250,
      cpu_busy_basis_points: percent * 100, memory_total_bytes: 16 * 2 ** 30,
      memory_free_bytes: (5 - Math.floor(percent / 20)) * 2 ** 30, memory_available_bytes: null,
      root_filesystem: null, vapor_data_filesystem: { location: 'existing_directory', total_bytes: 128 * 2 ** 30,
        used_bytes: (36 + Number(slot > 2 && slot < 9)) * 2 ** 30, available_bytes: 90 * 2 ** 30 },
      network: { interface_index: 2, receive_bytes_per_second: percent * 8192, transmit_bytes_per_second: percent * 1024 },
      power: { external_power: true, battery_percent: 100, charging: false, charging_milliwatts: null },
      cpu_temperature_millicelsius: null, thermal_pressure: 'nominal', input_idle_seconds: slot,
    } });
}
export const recording = lines.map(line => JSON.stringify(line)).join('\n');
