// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {once} from 'node:events';
import {openPanelStore, installRelease, readPanel, replaceEdits} from '../../examples/session-review/panel-store.mjs';
import {firstRelease, activityRelease} from '../../examples/session-review/releases.mjs';

const [mode, path, argument] = process.argv.slice(2);
const scope = {instance: 'desk', publisher: 'example.team'};
async function barrier(generation) {
  const go = once(process, 'message');
  process.send({ready: generation});
  await go;
}

if (mode === 'open') await barrier(0);
const db = openPanelStore(path);
if (mode === 'crash') {
  // Connection-local triggers exercise the real transaction at the SQL boundary.
  const trigger = new Map([
    ['before-release', 'BEFORE INSERT ON releases'],
    ['after-release', 'AFTER INSERT ON releases'],
    ['after-edition', 'AFTER INSERT ON editions'],
    ['after-pointer', 'AFTER UPDATE ON active'],
  ]).get(argument);
  if (trigger) {
    db.function('stop_writer', () => process.kill(process.pid, 'SIGKILL'));
    db.exec(`CREATE TEMP TRIGGER interrupt_write ${trigger} BEGIN SELECT stop_writer(); END`);
  }
  const result = installRelease(db, scope, 2, activityRelease);
  if (argument === 'after-commit' && result.status === 'applied') process.kill(process.pid, 'SIGKILL');
  throw new Error('Missed crash checkpoint');
} else {
  let result;
  if (mode === 'open') {
    result = installRelease(db, scope, 0, firstRelease);
  } else if (mode === 'edit') {
    const observed = readPanel(db, scope);
    await barrier(observed.generation);
    result = replaceEdits(db, scope, observed.generation, {
      viewId: observed.base.id, baseRevision: observed.base.revision,
      edits: [{op: 'renameColumn', id: 'session-name', label: argument}],
    });
  } else {
    throw new Error('Unknown writer mode');
  }
  db.close();
  process.send({result}, () => process.disconnect());
}
