// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from 'node:assert/strict';
import fixture from '../fixtures/session-view.json' with {type: 'json'};
import test from 'node:test';
import {parseView} from '../web/view-document.mjs';

const base = parseView(fixture);

test('the session selection format uses immutable fields from the source', () => {
  assert.deepEqual(base, fixture);
  assert.ok(Object.isFrozen(base));
  assert.ok(Object.isFrozen(base.columns));
  assert.ok(base.columns.every(Object.isFrozen));
});

// spec[verify ui.layout.built-in]
test('the envelope and named query cannot widen what the renderer can read or do', () => {
  for (const view of [
    {...base, schema: 2}, {...base, query:'sessions.stop'}, {...base, action:'launch'},
    {...base, edits:[]}, {...base, title:'A\u001b[31m'}, {...base, title:'A'.repeat(97)},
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

// spec[verify ui.glyphs.no-raw-pua]
test('session headings reject raw Unicode Private Use Area code points', () => {
  for (const pua of ['\ue000', '\uf8ff', '\u{f0000}', '\u{10fffd}']) {
    assert.throws(() => parseView({...base, title: `Sessions ${pua}`}), TypeError);
    assert.throws(() => parseView({...base, columns: [{...base.columns[0], label: `Name ${pua}`}]}), TypeError);
  }
});
