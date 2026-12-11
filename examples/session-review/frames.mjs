// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// Synthetic, finite host snapshots used by both renderers.
const sessions = [
  {id: 'reader', name: 'Chapter reader', project: 'Trail', status: 'Working'},
  {id: 'library', name: 'Reference library', project: 'Field', status: 'Ready'},
  {id: 'diagram', name: 'Session diagram', project: 'Forum', status: 'Working'},
];

export const frames = [
  {time: '09:40', rows: sessions},
  {time: '09:42', rows: sessions.map(row => row.id === 'reader' ? {...row, status: 'Needs you'} : row)},
  {time: '09:45', rows: sessions.map(row => row.id === 'diagram' ? {...row, status: 'Ready'} : row)},
];
