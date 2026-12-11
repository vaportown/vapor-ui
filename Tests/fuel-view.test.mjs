// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fuelReader} from '../web/fuel-view.mjs';
import {reviewFuelPresentation} from '../web/view-document.mjs';
import {fuelSeries, fuelSource} from '../examples/session-review/fuel-fixture.mjs';
import {firstRelease, activityRelease} from '../examples/session-review/releases.mjs';
import {applyFuelPresentation, installRelease, openPanelStore, readPanel, replaceEdits,
  restoreEdition, showPersonalTable} from '../examples/session-review/panel-store.mjs';

const wire = JSON.stringify(fuelSeries);
const recipient = Object.freeze({});
const source = {instance: 'desk', publisher: 'example.team'};
const frame = (raw = wire) => ({...fuelSource, display: true, retain: false, model: false, wire: raw});
const post = '```vapor-view-edit\n{ "viewId":"sessions", "edits":[{"op":"showFuelWindow"}], "baseRevision":1 }\n```';

function fixtureReader(getFrame) {
  return fuelReader(fuelSource, (purpose, audience) => {
    const current = getFrame();
    if (Object.getOwnPropertyDescriptor(current ?? {}, purpose)?.value !== true) return null;
    return Object.defineProperties({purpose, audience}, Object.getOwnPropertyDescriptors(current));
  });
}

test('all readers use exact measured units and distinguish unpriced, metered zero and no passes', () => {
  const large = structuredClone(fuelSeries);
  large.marks[0].measured_microfuel = '18446744073709551614';
  large.marks[3].measured_passes = 0; large.marks[3].measured_microfuel = '0';
  let current = frame(JSON.stringify(large));
  const reader = fixtureReader(() => current);
  const text = reader.text();
  assert.match(text, /18446744073709\.551614 Fuel measured/);
  assert.match(text, /0 Fuel measured · 1 measured pass · 0 unpriced/);
  assert.match(text, /Fuel unknown · 0 measured passes · 2 unpriced/);
  assert.match(text, /0 Fuel · 0 measured passes · 0 unpriced/);
  assert.equal(reader.modelText(recipient), null); assert.equal(reader.retainedPages(), null);
  current = {...current, retain:true};
  const [body] = reader.retainedPages();
  const card = JSON.parse(body.split('\n')[1]);
  assert.equal(card.kind, 'key_value_card');
  assert.equal(card.rows[0][1], reader.display().interval);
  assert.equal(card.rows[1][1], reader.display().detail);
  assert.ok(card.rows[2][1].includes('18446744073709.551614 Fuel'));
  assert.ok(card.rows[2][1].endsWith(large.marks[0].id + ' / ' + large.marks[0].revision));
  current = {...current, retain:false, display:false, model:true};
  assert.equal(reader.modelText(recipient), text); assert.equal(reader.display(), null); assert.equal(reader.retainedPages(), null);
  current = {...current, hostId:'other', display:true, retain:true};
  assert.equal(reader.display(), null); assert.equal(reader.modelText(recipient), null); assert.equal(reader.retainedPages(), null);
  current = {...current, hostId:fuelSource.hostId, grantId:'f-' + '2'.repeat(32)};
  assert.equal(reader.display(), null);
  current = Object.create({...frame(), model:true, retain:true});
  assert.equal(reader.display(), null); assert.equal(reader.retainedPages(), null);
  let reads = 0;
  current = {...fuelSource, display:false, get wire() { reads++; return wire; }};
  assert.equal(reader.display(), null);
  current.display = true;
  assert.equal(reader.display(), null);
  assert.equal(reads, 0);
  current = null;
  assert.equal(reader.text(), 'Fuel view unavailable.');
});

test('the host independently selects model and saved aggregates for the authorized context', () => {
  const recipientA = Object.freeze({session: 'A'});
  const recipientB = Object.freeze({session: 'B'});
  function oneBin(index) {
    const mark = fuelSeries.marks[index];
    return JSON.stringify({window: {...fuelSeries.window, start_secs: mark.start_secs, buckets: 1}, marks: [mark]});
  }
  let retain = true;
  let modelAudience = recipientA;
  const purposes = [];
  const reader = fuelReader(fuelSource, (purpose, audience) => {
    purposes.push(purpose);
    if (purpose === 'display') return {...fuelSource, purpose, wire};
    if (purpose === 'model' && audience === recipientA) {
      return {...fuelSource, purpose, audience:modelAudience, wire:oneBin(1)};
    }
    if (purpose === 'retain' && retain) return {...fuelSource, purpose, wire:oneBin(2)};
    return null;
  });
  assert.equal(reader.display().marks.length, 4);
  assert.equal(reader.modelText(), null);
  assert.equal(reader.modelText('A'), null);
  assert.deepEqual(purposes, ['display']);
  const model = reader.modelText(recipientA);
  assert.ok(model.includes(fuelSeries.marks[1].id));
  assert.ok(!model.includes(fuelSeries.marks[0].id));
  assert.equal(reader.modelText(recipientB), null);
  assert.equal(reader.modelText({...recipientA}), null);
  modelAudience = recipientB;
  assert.equal(reader.modelText(recipientA), null);
  const [saved] = reader.retainedPages();
  assert.ok(saved.includes(fuelSeries.marks[2].id));
  assert.ok(!saved.includes(fuelSeries.marks[1].id));
  retain = false;
  assert.equal(reader.retainedPages(), null);
  const wrongPurpose = fuelReader(fuelSource, () => ({...fuelSource, purpose:'display', audience:recipientA, wire}));
  assert.equal(wrongPurpose.modelText(recipientA), null);
  assert.equal(wrongPurpose.retainedPages(), null);
});

test('the complete host series is bounded, exact and withdrawn together', () => {
  let current = frame();
  const reader = fixtureReader(() => current);
  const mark = reader.display().marks[0];
  assert.deepEqual(reader.mark(mark.id, mark.revision), mark);
  const changed = structuredClone(fuelSeries); changed.marks[0].revision = 'v-' + 'c'.repeat(32);
  current = frame(JSON.stringify(changed));
  assert.equal(reader.mark(mark.id, mark.revision), null);
  for (const mutate of [
    v => { v.window.start_secs = Number.MAX_SAFE_INTEGER; }, v => { v.window.buckets = 65; },
    v => { v.window.bucket_secs = 0; }, v => { v.marks[1].id = v.marks[0].id; },
    v => { v.marks[1].start_secs++; }, v => { v.marks[0].measured_passes = 257; },
    v => { v.marks[0].unpriced_passes = 255; }, v => { v.marks[0].measured_microfuel = '01'; },
    v => { v.marks[1].measured_microfuel = '9223372036854775808'; },
    v => { v.marks[2].measured_microfuel = '1'; }, v => { v.marks[0].prompt = 'MUST NEVER APPEAR'; },
  ]) {
    const invalid = structuredClone(fuelSeries); mutate(invalid);
    current = {...frame(JSON.stringify(invalid)), model:true, retain:true};
    assert.equal(reader.display(), null); assert.equal(reader.modelText(recipient), null); assert.equal(reader.retainedPages(), null);
  }
  for (const bad of [wire.replace('"buckets":4', '"buckets":3,"buc\\u006bets":4'),
    wire.replace('"buckets":4', '"buckets":4.00000000000000000001'), '['.repeat(32768),
    '\\'.repeat(100000)]) {
    current = frame(bad); assert.equal(reader.display(), null);
  }
});

test('64 bins have bounded legacy cards with every mark and revision, including far-future UTC', () => {
  const count = 64, start = Number.MAX_SAFE_INTEGER - count;
  const series = {window:{start_secs:start,bucket_secs:1,buckets:count},marks:Array.from({length:count},(_,i) => ({
    ...fuelSeries.marks[0], id:'m-'+i.toString(16).padStart(32,'0'), start_secs:start+i,
    measured_microfuel:'1', measured_passes:1, unpriced_passes:0,
  }))};
  const reader = fuelReader(fuelSource, purpose => ({...fuelSource, purpose, wire:JSON.stringify(series)}));
  assert.equal(reader.display().marks.length, 64);
  const pages = reader.retainedPages();
  assert.equal(pages.length, 3);
  const entries = pages.flatMap(body => {
    assert.ok(Buffer.byteLength(body) <= 8192);
    const node = JSON.parse(body.split('\n')[1]);
    const cards = node.kind === 'stack' ? node.children : [node];
    assert.ok(cards.length <= 3);
    return cards.flatMap(card => {
      assert.equal(card.kind, 'key_value_card'); assert.ok(card.rows.length <= 8);
      for (const [k,v] of card.rows) {assert.ok(k.length <= 64); assert.ok(v.length <= 256);}
      return card.rows;
    });
  });
  assert.equal(entries.length, 66);
  for (const [i,m] of series.marks.entries()) assert.ok(entries[i+2][1].includes(m.id+' / '+m.revision));
});

test('a reviewed edit retains personal forks, rejects stale writers and restores through SQLite', t => {
  const dir = mkdtempSync(join(tmpdir(),'vapor-fuel-fork-')); t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'panels.sqlite'); let db = openPanelStore(path);
  t.after(() => db.close());
  const second = {...source,instance:'studio'};
  for (const scope of [source,second]) installRelease(db,scope,0,firstRelease);
  const edits = {viewId:'sessions',baseRevision:1,edits:[{op:'renameColumn',id:'session-name',label:'Conversation'},
    {op:'hideColumn',id:'session-project'}]};
  const review = scope => {const p = readPanel(db,scope);return reviewFuelPresentation(p.view,{...scope,generation:p.generation},post);};
  const stale = review(source);
  replaceEdits(db,source,1,edits);
  assert.equal(applyFuelPresentation(db,source,stale).status,'stale');
  const current = review(source);
  assert.equal(applyFuelPresentation(db,second,current).status,'stale');
  assert.throws(() => applyFuelPresentation(db,source,{...current}));
  const rootMembersStart = post.indexOf('{') + 1;
  for (const substitute of ['"keep":true,', '"baseRevi\\u0073ion":1,', '"host_id":"other",']) {
    const changedPost = post.slice(0, rootMembersStart) + substitute + post.slice(rootMembersStart);
    assert.equal(reviewFuelPresentation(firstRelease,{...source,generation:1},changedPost),null);
  }
  assert.deepEqual(applyFuelPresentation(db,source,current),{status:'applied',generation:3});
  db.close(); db=openPanelStore(path);
  assert.equal(readPanel(db,second).presentation,'sessions.list');
  assert.deepEqual(readPanel(db,source).view.columns.map(c=>c.label),['Conversation','Status']);
  assert.equal(readPanel(db,source).presentation,'fuel.window');
  installRelease(db,source,3,activityRelease);
  assert.equal(readPanel(db,source).presentation,'fuel.window');
  showPersonalTable(db,source,4);
  assert.deepEqual(readPanel(db,source).view.columns.map(c=>c.label),['Conversation','Activity']);
  assert.equal(restoreEdition(db,source,5,3).status,'applied');
  assert.equal(readPanel(db,source).presentation,'fuel.window');
  const stored = db.prepare('SELECT * FROM fuel_presentations').all();
  assert.ok(stored.every(row=>Object.keys(row).sort().join(',')==='generation,instance,publisher'));
});
