// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {applyViewEdits, parseView, rebaseView} from '../web/view-document.mjs';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/session-view.json', import.meta.url), 'utf8'));
const base = parseView(fixture);
const batch = (...edits) => ({viewId: base.id, baseRevision: base.revision, edits});
const rename = (id, label) => ({op: 'renameColumn', id, label});
const hide = id => ({op: 'hideColumn', id});
const title = value => ({op: 'renameView', title: value});
const upgrade = () => ({...structuredClone(base), revision: base.revision + 1});

test('edits use stable column IDs and leave the shipped fixture alone', () => {
  const edited = applyViewEdits(fixture, batch(title('Watch'), hide('session-project'), rename('session-status', 'State')));
  assert.equal(edited.title, 'Watch');
  assert.deepEqual(edited.columns.map(c => c.label), ['Session', 'State']);
  assert.deepEqual(fixture, base);
  assert.equal(edited.query, 'sessions.list');
  assert(Object.isFrozen(edited));
  assert(Object.isFrozen(edited.columns));
  assert(edited.columns.every(Object.isFrozen));
});

test('a fork follows shipped column reorder, additions and independent changes through two upgrades', () => {
  const v2 = upgrade();
  v2.columns.reverse();
  v2.columns[0].label = 'Workspace';
  v2.columns.push({id: 'secondary-name', field: 'name', label: 'Detail'});
  const result = rebaseView(base, v2, batch(rename('session-status', 'State')));
  assert.equal(result.disposition, 'rebased');
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.view.columns.map(c => c.label), ['Workspace', 'State', 'Session', 'Detail']);
  assert.equal(result.batch.baseRevision, v2.revision);
  assert.deepEqual(applyViewEdits(v2, result.batch), result.view);
  const v3 = {...structuredClone(v2), revision: 3, title: 'Running'};
  assert.equal(rebaseView(v2, v3, result.batch).view.title, 'Running');
  assert.equal(rebaseView(v2, v3, result.batch).view.columns[1].label, 'State');
});

test('same-field divergence preserves the complete last-good fork and its batch', () => {
  const v2 = upgrade();
  v2.columns[1].label = 'Activity';
  v2.title = 'Live sessions';
  const edits = batch(title('Mine'), hide('session-project'), rename('session-status', 'State'));
  const result = rebaseView(base, v2, edits);
  assert.equal(result.disposition, 'conflict');
  assert.deepEqual(result.conflicts, [
    {id:'sessions', field:'title', reason:'changed'},
    {id:'session-status', field:'label', reason:'changed'},
  ]);
  assert.deepEqual(result.view, applyViewEdits(base, edits));
  assert.deepEqual(result.batch, edits);
  assert.equal(result.view.revision, base.revision);
  assert(Object.isFrozen(result) && Object.isFrozen(result.conflicts) && result.conflicts.every(Object.isFrozen));
  assert(Object.isFrozen(result.batch.edits) && result.batch.edits.every(Object.isFrozen));
  edits.edits[0].title = 'Changed externally';
  assert.equal(result.batch.edits[0].title, 'Mine');
});

test('identical renames, overlapping deletions and no-ops converge', () => {
  const v2 = upgrade();
  v2.columns.splice(0, 1);
  v2.columns[0].label = 'State';
  v2.title = 'Live';
  const edits = batch(title('Sessions'), rename('session-status', 'State'), hide('session-name'));
  const result = rebaseView(base, v2, edits);
  assert.equal(result.disposition, 'rebased');
  assert.deepEqual(result.batch.edits, []);
  assert.deepEqual(result.view, v2);
});

test('upstream deletion and ID rebinding require a decision for local renames', () => {
  const v2 = upgrade();
  v2.columns.splice(0, 1);
  v2.columns[0].field = 'name';
  const result = rebaseView(base, v2, batch(rename('session-name', 'Conversation'), rename('session-status', 'State')));
  assert.deepEqual(result.conflicts, [
    {id:'session-name', field:'label', reason:'deleted'},
    {id:'session-status', field:'field', reason:'rebound'},
  ]);
  assert.equal(result.view.columns.length, 3);
});

test('hiding changed content or removing the last remaining column is atomic', () => {
  const v2 = upgrade();
  v2.columns[1].label = 'Activity';
  assert.deepEqual(rebaseView(base, v2, batch(hide('session-status'))).conflicts,
    [{id:'session-status',field:'label',reason:'changed'}]);
  v2.columns.splice(0, 2);
  const edits = batch(hide('session-project'));
  const result = rebaseView(base, v2, edits);
  assert.deepEqual(result.conflicts, [{id:'sessions',field:'columns',reason:'empty'}]);
  assert.deepEqual(result.view, applyViewEdits(base, edits));
});

test('invalid or stale inputs fail before applying any changes', () => {
  for (const edits of [
    {...batch(), baseRevision: 2}, {...batch(), viewId: 'different'},
    batch(title('One'), title('Two')), batch(hide('missing-column')),
    batch(...base.columns.map(c => hide(c.id))),
    batch(title('Mine'), {op: 'setQuery', query: 'sessions.stop'}),
    batch({...rename('session-name', 'Conversation'), href: '/private'}),
    batch(title('A\u001b[31m')), batch(title('A'.repeat(97))),
    {...batch(), edits: new Array(2)}, {...batch(), edits: Array(33).fill(title('Mine'))},
  ]) {
    assert.throws(() => applyViewEdits(base, edits), TypeError);
    assert.throws(() => rebaseView(base, upgrade(), edits), TypeError);
  }
  assert.throws(() => rebaseView(base, {...base, title:'Changed'}, batch()));
  assert.throws(() => rebaseView(base, {...upgrade(), id:'other'}, batch()));
  assert.throws(() => rebaseView(upgrade(), base, {...batch(), baseRevision: 2}));
  assert.deepEqual(base, fixture);
});

test('the envelope and named query cannot widen what the renderer can read or do', () => {
  for (const view of [
    {...base, schema: 2}, {...base, query:'sessions.stop'}, {...base, action:'launch'},
    {...base, revision: 1.1}, {...base, revision: 0}, {...base, id: 'x.y'},
    {...base, columns:[]}, {...base, columns:Array(17).fill(base.columns[0])},
    {...base, columns:[base.columns[0], base.columns[0]]},
    {...base, columns:[{...base.columns[0], field:'constructor'}]},
    {...base, columns:[{...base.columns[0], html:'<input>'}]},
    {...base, columns:[{...base.columns[0], label:'A\u202eB'}]},
    JSON.parse('{"__proto__":{"query":"session.stop"}}'),
  ]) assert.throws(() => parseView(view), TypeError);
  let executed = false;
  const getter = {...base};
  Object.defineProperty(getter, 'title', {get() { executed = true; return 'Live'; }});
  assert.throws(() => parseView(getter), TypeError);
  assert.equal(executed, false);
});

test('stable column order merges independent publisher edits and keeps the complete fork on a cycle', () => {
  const ids = base.columns.map(c => c.id);
  const [a, b, c] = ids;
  const order = (...ids) => ({op: 'orderColumns', ids});
  const personal = batch(rename(a, 'Conversation'), order(b, a, c));
  const names = v => v.columns.map(x => x.id);
  assert.deepEqual(names(applyViewEdits(base, personal)), [b, a, c]);
  const next = upgrade();
  next.columns[1].label = 'Activity';
  next.columns.splice(1, 0, {id: 'new-column', field: 'status', label: 'New'});
  const merged = rebaseView(base, next, personal);
  assert.equal(merged.disposition, 'rebased');
  assert.deepEqual(names(merged.view), [b, a, 'new-column', c]);
  assert.deepEqual(merged.view.columns.map(x => x.label), ['Activity','Conversation','New','Project']);
  const concurrent = upgrade();
  concurrent.columns = [base.columns[0], base.columns[2], base.columns[1]];
  const conflict = rebaseView(base, concurrent, personal);
  assert.equal(conflict.disposition, 'conflict');
  assert.deepEqual(conflict.view, applyViewEdits(base, personal));
  assert.deepEqual(conflict.conflicts, [{id:base.id, field:'columns', reason:'order'}]);
  assert.throws(() => applyViewEdits(base,batch(order(a,a,c))));
  assert.throws(() => applyViewEdits(base,batch(order(a,b,'unknown'))));
  assert.throws(() => applyViewEdits(base,batch(order(a,b))));
  assert.throws(() => applyViewEdits(base,batch(order(...ids),order(...ids))));
  const retarget = upgrade();
  retarget.columns[1].field = 'project';
  assert.equal(rebaseView(base, retarget, personal).disposition,'conflict');
});

test('ordering just the visible columns keeps hidden slots and tolerates their later removal', () => {
  const [a,b,c] = base.columns.map(column => column.id);
  const edits = batch(hide(b),{op:'orderColumns',ids:[c,b,a]});
  const same = rebaseView(base, upgrade(), edits);
  assert.deepEqual(same.batch.edits.find(edit => edit.op === 'orderColumns').ids,[c,b,a]);
  const removed = upgrade();
  removed.columns = removed.columns.filter(column => column.id !== b);
  assert.deepEqual(rebaseView(base,removed,edits).view.columns.map(column => column.id),[c,a]);
});

// spec[verify ui.glyphs.no-raw-pua]
test('view descriptions and view edits reject raw Unicode Private Use Area codepoints', () => {
  for (const pua of ['\ue000', '\uf8ff', '\u{f0000}', '\u{10fffd}']) {
    assert.throws(() => parseView({...base, title: `Sessions ${pua}`}), TypeError);
    assert.throws(() => parseView({...base, columns: [{...base.columns[0], label: `Name ${pua}`}]}), TypeError);
    assert.throws(() => applyViewEdits(base, batch(title(`Mine ${pua}`))), TypeError);
    assert.throws(() => applyViewEdits(base, batch(rename('session-name', `Name ${pua}`))), TypeError);
  }
});
