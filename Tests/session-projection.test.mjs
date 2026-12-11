// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import view from '../fixtures/session-view.json' with {type: 'json'};
import vector from '../fixtures/selection-receipt-v1.json' with {type:'json'};
import {prepareSelectionReceipts, projectSessions, selectionTarget, terminalText} from '../web/session-projection.mjs';

const row = {id: 'reader', name: 'A🪶読B', project: 'Field', status: 'Working', privateDraft: 'OMIT THIS'};

test('both surfaces receive only projected fields and printable text', () => {
  const result = projectSessions(view, [{...row, status: 'Ready\x1b[0m\n\x07'}]);
  const plain = terminalText(result);
  assert.doesNotMatch(plain, /[\x1b\x07]|OMIT THIS/);
  assert.equal(result.rows[0].cells[1].text, 'Ready [0m  ');
  assert.ok(!JSON.stringify(result).includes('privateDraft'));
  assert.throws(() => projectSessions(view, [row, row]));
  assert.throws(() => projectSessions(view, Array(2)));
  assert.throws(() => projectSessions(view, Array(257).fill(row)));
  assert.throws(() => projectSessions(view, [{...row, id:'bad\x1b'}]));
});

test('selection uses row identity, revision, snapshot and Unicode code points', () => {
  const result = projectSessions(view, [row]);
  const target = selectionTarget(result, 2, 'session/reader', 'session-name', {start:1, end:3});
  assert.deepEqual(target, {viewId:'sessions', revision:1, frame:2, ref:'session/reader', columnId:'session-name', field:'name',
    quote:{exact:'🪶読', start:1, end:3, prefix:'A', suffix:'B'}});
  for (const range of [{start:-1,end:1},{start:2,end:2},{start:1,end:5}]) {
    assert.throws(() => selectionTarget(result, 2, 'session/reader', 'session-name', range));
  }
  assert.throws(() => selectionTarget(result, 2, 'session/removed', 'session-name'));
});

test('v1 exact receipts match the portable vector and resolve only against the authorized projection', async () => {
  const projection = projectSessions(vector.view, vector.authorizedRows);
  const reader = await prepareSelectionReceipts(projection, vector.scope);
  const captured = await reader.capture('session/reader', 'session-name', {start:1,end:3});
  assert.deepEqual(captured, vector.receipt);
  assert.deepEqual(await reader.resolve(JSON.parse(JSON.stringify(captured))), captured);
  const accent = await reader.capture('session/reader','session-project',{start:0,end:5});
  assert.equal(await reader.resolve({...accent,quote:{...accent.quote,exact:accent.quote.exact.normalize('NFC')}}), null);
  const whole = await reader.capture('session/chart', 'session-project');
  assert.deepEqual(await reader.resolve(whole), whole);
  const {quote, ...broadened} = captured;
  assert.equal(await reader.resolve(broadened), null);
  assert.equal(await reader.resolve({...whole,ref:'session/reader'}), null);
  assert.equal(await reader.resolve(selectionTarget(projection, 2, 'session/reader', 'session-name')), null);
  for (const key of ['instanceId','sourceId','snapshotId']) {
    const other = await prepareSelectionReceipts(projection, {...vector.scope, [key]:'other'});
    assert.equal(await other.resolve(captured), null);
  }
  assert.equal(await (await prepareSelectionReceipts(projection, {...vector.scope,frame:3})).resolve(captured), null);
  const renamed = projectSessions({...vector.view,title:'An upstream rename'}, vector.authorizedRows);
  assert.equal(await (await prepareSelectionReceipts(renamed,vector.scope)).resolve(captured), null);
  const swapped = projectSessions(vector.view, [...vector.authorizedRows].reverse());
  assert.equal(await (await prepareSelectionReceipts(swapped,vector.scope)).resolve(captured), null);
  const changed = projectSessions(vector.view, vector.authorizedRows.map((r,i) => i ? {...r,project:'Changed'} : r));
  assert.equal(await (await prepareSelectionReceipts(changed,vector.scope)).resolve(captured), null);
  const restricted = projectSessions({...vector.view,columns:[vector.view.columns[1]]},
    vector.authorizedRows.map(({id,project}) => ({id,project})));
  assert.equal(await (await prepareSelectionReceipts(restricted,vector.scope)).resolve(captured), null);
  const composed = projectSessions(vector.view, vector.authorizedRows.map(r => ({...r,project:r.project.normalize('NFC')})));
  assert.equal(await (await prepareSelectionReceipts(composed,vector.scope)).resolve(captured), null);
  const omitted = projectSessions(vector.view, vector.authorizedRows.map(r => ({...r,status:'Other hidden text'})));
  assert.deepEqual(await (await prepareSelectionReceipts(omitted,vector.scope)).resolve(captured), captured);
  assert.doesNotMatch(JSON.stringify(captured), /hidden|omitted|privateDraft/i);
  for (const edit of [{exact:'🪶'},{start:0},{end:0},{prefix:'d'},{suffix:'C'},{extra:'untrusted'}])
    assert.equal(await reader.resolve({...captured,quote:{...captured.quote,...edit}}), null);
  assert.equal(await reader.resolve({...captured,extra:'untrusted'}), null);
  assert.equal(await reader.resolve({...captured,field:'status'}), null);
  await assert.rejects(prepareSelectionReceipts({...projection},vector.scope));
  await assert.rejects(prepareSelectionReceipts(projectSessions(vector.view,[{...vector.authorizedRows[0],name:'\ud800'}]),vector.scope));
});


test('interactive coordinates do no hashing and each immutable projection is fingerprinted once', async t => {
  const digest = t.mock.method(crypto.subtle, 'digest');
  const projection = projectSessions(vector.view, vector.authorizedRows);
  for (let i = 0; i < 20; i++) selectionTarget(projection, 2, 'session/reader', 'session-name', {start:1,end:3});
  assert.equal(digest.mock.callCount(), 0);
  const [left, right] = await Promise.all([prepareSelectionReceipts(projection, vector.scope),
    prepareSelectionReceipts(projection, {...vector.scope, instanceId:'right'})]);
  assert.equal(digest.mock.callCount(), 2);
  const saved = await left.capture('session/reader','session-name');
  assert.equal(digest.mock.callCount(), 3);
  assert.equal(await right.resolve(saved), null);
  assert.equal(await right.resolve({...saved, instanceId:'right'}), null);
});


test('each published native-author preimage produces the frozen version 1 digest', () => {
  for (const [preimage, digest] of [['viewPreimage','viewDigest'], ['dataPreimage','dataDigest'],
    ['selectionPreimage','selectionDigest']]) {
    assert.equal(createHash('sha256').update(JSON.stringify(vector[preimage]), 'utf8').digest('hex'), vector.receipt[digest]);
  }
});

test('read bounded own row slots and authorized data fields without invoking iterator or accessors', () => {
  let reads = 0;
  const rejected = () => { reads++; throw new Error('User accessor executed'); };
  const input = [Object.assign(Object.create(null), row)];
  Object.defineProperty(input, Symbol.iterator, {get:rejected});
  Object.defineProperty(input, 'map', {get:rejected});
  Object.defineProperty(input[0], 'privateDraft', {get:rejected});
  Object.defineProperty(input[0], 'status', {get:rejected});
  const visible = {...view,columns:[view.columns[0],{...view.columns[0],id:'also-name'}]};
  assert.equal(projectSessions(visible,input).rows[0].cells[1].text, row.name);
  for (const property of ['id','name']) {
    const item = {...row};
    Object.defineProperty(item, property, {enumerable:true, get:rejected});
    assert.throws(() => projectSessions(visible,[item]), TypeError);
    const inherited = Object.create({[property]:row[property]});
    for (const key of ['id','name']) if (key !== property) inherited[key] = row[key];
    assert.throws(() => projectSessions(visible,[inherited]), TypeError);
  }
  const sparse = Array(1);
  Object.setPrototypeOf(sparse, {0:row});
  assert.throws(() => projectSessions(visible,sparse), TypeError);
  const withGetter = [row];
  Object.defineProperty(withGetter, 0, {enumerable:true,get:rejected});
  assert.throws(() => projectSessions(visible,withGetter), TypeError);
  const descriptors = [];
  const counted = new Proxy(row, {
    getOwnPropertyDescriptor(subject, field) {
      descriptors.push(field);
      return Reflect.getOwnPropertyDescriptor(subject, field);
    },
    get:rejected,
  });
  const projection = projectSessions(visible,[counted]);
  assert.deepEqual(descriptors, ['id','name']);
  assert.throws(() => selectionTarget(projection, 1, 'session/reader','session-name',{get start() { return rejected(); },end:1}), TypeError);
  assert.equal(reads,0);
});
