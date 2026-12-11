// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import view from '../fixtures/session-view.json' with {type: 'json'};
import {projectSessions, selectionTarget, terminalText} from '../web/session-projection.mjs';

const row = {id: 'reader', name: 'A🪶読B', project: 'Field', status: 'Working', privateDraft: 'OMIT THIS'};

test('both surfaces receive only projected fields and printable text', () => {
  const result = projectSessions(view, [{...row, status: 'Ready\x1b[0m\n\x07'}]);
  const plain = terminalText(result);
  assert.doesNotMatch(plain, /[\x1b\x07]|OMIT THIS/);
  assert.equal(result.rows[0].cells[1].text, 'Ready [0m  ');
  assert.ok(!JSON.stringify(result).includes('privateDraft'));
  assert.throws(() => projectSessions(view, [row, row]));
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
