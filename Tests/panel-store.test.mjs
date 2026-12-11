// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import {fork, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {firstRelease, activityRelease} from '../examples/session-review/releases.mjs';
import {openPanelStore, installRelease, readPanel, replaceEdits, restoreEdition} from '../examples/session-review/panel-store.mjs';

const worker = fileURLToPath(new URL('./helpers/panel-store-process.mjs', import.meta.url));
const desk = {instance: 'desk', publisher: 'example.team'};
const studio = {...desk, instance: 'studio'};
const rename = (label, id = 'session-name') => ({
  viewId: firstRelease.id, baseRevision: firstRelease.revision, edits: [{op: 'renameColumn', id, label}],
});
const labels = panel => panel.view.columns.map(column => column.label);
function databasePath(t) {
  const dir = mkdtempSync(join(tmpdir(), 'vapor-panel-store-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return join(dir, 'panels.sqlite');
}
function seed(path) {
  const db = openPanelStore(path);
  assert.deepEqual(installRelease(db, desk, 0, firstRelease), {status: 'applied', generation: 1});
  assert.deepEqual(replaceEdits(db, desk, 1, rename('Conversation')), {status: 'applied', generation: 2});
  return db;
}
function counts(db) {
  return ['releases', 'editions', 'active'].map(table => db.prepare('SELECT count(*) AS n FROM ' + table).get().n);
}

test('compatible forks follow releases, conflicting forks keep the complete last good edition', t => {
  const path = databasePath(t);
  let db = seed(path);
  installRelease(db, studio, 0, firstRelease);
  replaceEdits(db, studio, 1, rename('State', 'session-status'));
  const before = readPanel(db, studio);
  const beforeCounts = counts(db);
  assert.deepEqual(installRelease(db, studio, 2, activityRelease), {
    status: 'conflict', conflicts: [{id: 'session-status', field: 'label', reason: 'changed'}],
  });
  assert.deepEqual(counts(db), beforeCounts);
  const third = {...activityRelease, revision: 3, columns: activityRelease.columns.map(column =>
    column.id === 'session-project' ? {...column, label: 'Workspace'} : column)};
  assert.equal(installRelease(db, desk, 2, activityRelease).generation, 3);
  assert.equal(installRelease(db, desk, 3, third).generation, 4);
  assert.deepEqual(installRelease(db, desk, 4, third), {status: 'current', generation: 4});
  assert.deepEqual(counts(db), [3, 6, 2]);
  db.close();
  db = openPanelStore(path);
  assert.deepEqual(readPanel(db, studio), before);
  assert.deepEqual(labels(readPanel(db, desk)), ['Conversation', 'Activity', 'Workspace']);
  assert.deepEqual(restoreEdition(db, desk, 4, 2), {status: 'applied', generation: 5});
  assert.deepEqual(labels(readPanel(db, desk)), ['Conversation', 'Status', 'Project']);
  assert.equal(restoreEdition(db, desk, 5, 2).status, 'current');
  assert.equal(installRelease(db, desk, 2, activityRelease).status, 'stale');
  assert.equal(installRelease(db, desk, 5, third).generation, 6);
  // Resolve the studio conflict by dropping the local heading before accepting the update.
  assert.equal(replaceEdits(db, studio, 2, {...before.batch, edits: []}).generation, 3);
  assert.equal(installRelease(db, studio, 3, activityRelease).generation, 4);
  assert.deepEqual(labels(readPanel(db, studio)), ['Session', 'Activity', 'Project']);
  assert.equal(counts(db)[0], 3);
  db.close();
});

test('each instance stays with its admitted publisher; releases and history stay scoped', t => {
  const db = seed(databasePath(t));
  const other = {instance: 'field', publisher: 'another.team'};
  const different = {...firstRelease, title: 'Field index'};
  assert.equal(installRelease(db, other, 0, different).generation, 1);
  assert.equal(readPanel(db, other).view.title, 'Field index');
  const before = counts(db);
  assert.throws(() => installRelease(db, studio, 0, different), /UNIQUE constraint/);
  const impostor = {...desk, publisher: other.publisher};
  assert.throws(() => installRelease(db, impostor, 2, activityRelease), /another publisher/);
  assert.throws(() => readPanel(db, impostor), /another publisher/);
  assert.throws(() => replaceEdits(db, impostor, 2, rename('Changed')), /another publisher/);
  assert.throws(() => restoreEdition(db, impostor, 2, 1), /another publisher/);
  assert.throws(() => restoreEdition(db, other, 1, 2), /Unknown edition/);
  assert.throws(() => installRelease(db, desk, 2, {...activityRelease, query: 'private.rows'}), TypeError);
  assert.throws(() => installRelease(db, desk, 2, {...activityRelease, actions: ['edit']}), TypeError);
  assert.throws(() => replaceEdits(db, desk, 2, {...rename('x'), baseRevision: 9}), TypeError);
  assert.deepEqual(counts(db), before);
  assert.deepEqual(labels(readPanel(db, desk)), ['Conversation', 'Status', 'Project']);
  db.close();
});

test('opening an unrelated, unmarked or future database preserves its bytes', t => {
  for (const sql of [
    "CREATE TABLE personal(value TEXT); INSERT INTO personal VALUES ('retained')",
    'PRAGMA application_id=321; PRAGMA user_version=1',
    'PRAGMA user_version=1',
    'VACUUM', // An existing SQLite file can have no tables or identifying pragmas.
    'PRAGMA application_id=0x5655504c; PRAGMA user_version=2',
  ]) {
    const path = databasePath(t);
    const other = new DatabaseSync(path);
    other.exec(sql);
    other.close();
    const before = readFileSync(path);
    assert.throws(() => openPanelStore(path), /different application|Unsupported panel store version/);
    assert.deepEqual(readFileSync(path), before);
  }
});

for (const stage of ['before-release', 'after-release', 'after-edition', 'after-pointer', 'after-commit']) {
  test('restart and retry after killing the updating process ' + stage, t => {
    const path = databasePath(t);
    seed(path).close();
    const child = spawnSync(process.execPath, [worker, 'crash', path, stage], {encoding: 'utf8', timeout: 10000});
    assert.ifError(child.error);
    assert.equal(child.signal, 'SIGKILL', child.stderr);
    const db = openPanelStore(path);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const committed = stage === 'after-commit';
    assert.deepEqual(counts(db), committed ? [2, 3, 1] : [1, 2, 1]);
    assert.deepEqual(labels(readPanel(db, desk)), ['Conversation', committed ? 'Activity' : 'Status', 'Project']);
    assert.equal(installRelease(db, desk, 2, activityRelease).status, committed ? 'stale' : 'applied');
    assert.equal(readPanel(db, desk).generation, 3);
    db.close();
  });
}

async function raceWriters(path, mode) {
  const children = ['Left', 'Right'].map(label => fork(worker, [mode, path, label], {
    execArgv: [], timeout: 10000, killSignal: 'SIGKILL',
  }));
  const ready = [], results = [];
  let exits = 0;
  try {
    await new Promise((resolve, reject) => {
      children.forEach((child, index) => {
        child.once('error', reject);
        child.on('message', message => {
          if (Object.hasOwn(message, 'ready')) {
            ready[index] = message.ready;
            if (ready.filter(Number.isSafeInteger).length === children.length) {
              children.forEach(peer => peer.send('go'));
            }
          }
          if (message.result) results[index] = message.result;
        });
        child.once('exit', (code, signal) => {
          if (code !== 0) reject(new Error('Writer exited with ' + (signal ?? code)));
          else if (++exits === children.length) resolve();
        });
      });
    });
    return {ready, results};
  } finally {
    children.forEach(child => child.kill());
  }
}

test('simultaneous first open and compare-and-swap use one local authority', async t => {
  const path = databasePath(t);
  const first = await raceWriters(path, 'open');
  assert.deepEqual(first.ready, [0, 0]);
  assert.deepEqual(first.results.map(r => r.status).sort(), ['applied', 'stale']);
  let db = openPanelStore(path);
  assert.deepEqual(counts(db), [1, 1, 1]);
  replaceEdits(db, desk, 1, rename('Conversation'));
  db.close();
  const edits = await raceWriters(path, 'edit');
  assert.deepEqual(edits.ready, [2, 2]); // Both read before either gets permission to write.
  assert.deepEqual(edits.results.map(r => r.status).sort(), ['applied', 'stale']);
  db = openPanelStore(path);
  assert.equal(readPanel(db, desk).generation, 3);
  assert.equal(labels(readPanel(db, desk))[0], edits.results[0].status === 'applied' ? 'Left' : 'Right');
  assert.deepEqual(counts(db), [1, 3, 1]);
  db.close();
});

test('chat column order is scoped to the reviewed edition and older readers retain the personal table', async t => {
  const {reviewColumnOrder} = await import('../web/view-document.mjs');
  const {applyReviewedColumnOrder} = await import('../examples/session-review/panel-store.mjs');
  const path = databasePath(t);
  let db = seed(path);
  const before = readPanel(db, desk);
  const ids = before.view.columns.map(col => col.id).reverse();
  const post = '```vapor-view-edit\n' + JSON.stringify({viewId:before.view.id, baseRevision:1, edits:[{op:'orderColumns',ids}]}) + '\n```';
  const review = reviewColumnOrder(before.view,{...desk,generation:before.generation},post);
  assert.deepEqual(applyReviewedColumnOrder(db,desk,review),{status:'applied',generation:3});
  assert.deepEqual(applyReviewedColumnOrder(db,desk,review),{status:'stale'});
  db.close();
  db = openPanelStore(path);
  try {
    assert.deepEqual(labels(readPanel(db,desk)),['Project','Status','Conversation']);
    const legacy = JSON.parse(db.prepare('SELECT edits FROM editions WHERE instance=? AND generation=3').get(desk.instance).edits);
    assert.deepEqual(legacy.edits,rename('Conversation').edits);
    assert.equal(installRelease(db,desk,3,activityRelease).status,'applied');
    assert.deepEqual(labels(readPanel(db,desk)),['Project','Activity','Conversation']);
    assert.equal(restoreEdition(db,desk,4,2).status,'applied');
    assert.deepEqual(labels(readPanel(db,desk)),['Conversation','Status','Project']);
  } finally { db.close(); }
});
