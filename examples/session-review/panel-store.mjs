// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {createHash} from 'node:crypto';
import {statSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {applyViewEdits, parseView, rebaseView, reviewedColumnBatch, fuelPresentationApplies, isReviewedFuelPresentation} from '../../web/view-document.mjs';

const applicationId = 0x5655504c; // "VUPL" in the SQLite file header.
const schema = `
  CREATE TABLE releases (
    publisher TEXT NOT NULL, digest TEXT NOT NULL, view_id TEXT NOT NULL,
    revision INTEGER NOT NULL, document TEXT NOT NULL,
    PRIMARY KEY (publisher, digest), UNIQUE (publisher, view_id, revision)
  ) STRICT;
  CREATE TABLE editions (
    instance TEXT NOT NULL, publisher TEXT NOT NULL, generation INTEGER NOT NULL,
    digest TEXT NOT NULL, edits TEXT NOT NULL,
    PRIMARY KEY (instance, publisher, generation),
    FOREIGN KEY (publisher, digest) REFERENCES releases (publisher, digest)
  ) STRICT;
  CREATE TABLE active (
    instance TEXT PRIMARY KEY, publisher TEXT NOT NULL, generation INTEGER NOT NULL,
    FOREIGN KEY (instance, publisher, generation) REFERENCES editions (instance, publisher, generation)
  ) STRICT;
`;

export function openPanelStore(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL');
    // Serialize the header check with initialization, including two first openers.
    db.exec('BEGIN IMMEDIATE');
    const id = db.prepare('PRAGMA application_id').get().application_id;
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (id === 0 && version === 0 && statSync(path).size === 0) {
      db.exec(schema);
      db.exec(`PRAGMA application_id=${applicationId}; PRAGMA user_version=1`);
    } else if (id !== applicationId) {
      throw new Error('This database belongs to a different application');
    } else if (version !== 1) {
      throw new Error('Unsupported panel store version');
    }
    // A v1 reader sees the intact table edition. The optional side table contains
    // only a presentation choice, never aggregate data, source IDs or capabilities.
    db.exec(`CREATE TABLE IF NOT EXISTS fuel_presentations (
      instance TEXT NOT NULL, publisher TEXT NOT NULL, generation INTEGER NOT NULL,
      PRIMARY KEY (instance, publisher, generation),
      FOREIGN KEY (instance, publisher, generation) REFERENCES editions(instance, publisher, generation)
    ) STRICT`);
    // Previous readers can still load all headings, hidden columns and old editions.
    db.exec(`CREATE TABLE IF NOT EXISTS column_orders (
      instance TEXT NOT NULL, publisher TEXT NOT NULL, generation INTEGER NOT NULL, ids TEXT NOT NULL,
      PRIMARY KEY (instance, publisher, generation),
      FOREIGN KEY (instance, publisher, generation) REFERENCES editions(instance, publisher, generation)
    ) STRICT`);
    // Older writers use the same transactional active pointer but have no
    // column_orders row of their own. Preserve a compatible personal order.
    // A publisher upgrade needs the current reader's three-way merge.
    const shape = row => `(SELECT json_group_array(json_array(c.value ->> 'id', c.value ->> 'field') ORDER BY c.key)
      FROM editions e JOIN releases r ON r.publisher=e.publisher AND r.digest=e.digest, json_each(r.document,'$.columns') c
      WHERE e.instance=${row}.instance AND e.publisher=${row}.publisher AND e.generation=${row}.generation)`;
    db.exec(`CREATE TRIGGER IF NOT EXISTS carry_column_order BEFORE UPDATE OF generation ON active
      WHEN EXISTS (SELECT 1 FROM column_orders WHERE instance=OLD.instance AND publisher=OLD.publisher
                   AND generation=OLD.generation AND ids != 'null')
       AND NOT EXISTS (SELECT 1 FROM column_orders WHERE instance=NEW.instance AND publisher=NEW.publisher
                       AND generation=NEW.generation)
      BEGIN
        SELECT CASE WHEN OLD.publisher != NEW.publisher OR
          ${shape('OLD')} IS NOT ${shape('NEW')}
          THEN RAISE(ABORT, 'A newer panel reader is needed to merge this column order') END;
        INSERT INTO column_orders(instance,publisher,generation,ids)
          SELECT NEW.instance,NEW.publisher,NEW.generation,ids FROM column_orders
          WHERE instance=OLD.instance AND publisher=OLD.publisher AND generation=OLD.generation;
      END`);
    db.exec('COMMIT');
    return db;
  } catch (error) {
    db.close(); // SQLite rolls back an unfinished transaction.
    throw error;
  }
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
    throw new TypeError('Invalid panel instance or admitted publisher ID');
  }
}

function edition(db, instance, publisher, generation) {
  const row = db.prepare(`SELECT e.edits, r.document, r.digest
    FROM editions e JOIN releases r ON r.publisher=e.publisher AND r.digest=e.digest
    WHERE e.instance=? AND e.publisher=? AND e.generation=?`).get(instance, publisher, generation);
  if (!row) throw new Error('Unknown edition of this panel');
  if (digest(row.document) !== row.digest) throw new Error('Stored release digest mismatch');
  const base = parseView(JSON.parse(row.document));
  const batch = JSON.parse(row.edits);
  const order = db.prepare('SELECT ids FROM column_orders WHERE instance=? AND publisher=? AND generation=?')
    .get(instance, publisher, generation);
  if (order && order.ids !== 'null') batch.edits.push({op: 'orderColumns', ids: JSON.parse(order.ids)});
  const fuel = db.prepare('SELECT 1 FROM fuel_presentations WHERE instance=? AND publisher=? AND generation=?')
    .get(instance, publisher, generation);
  return {generation, digest: row.digest, base, batch, view: applyViewEdits(base, batch),
    presentation: fuel ? 'fuel.window' : 'sessions.list'};
}

export function readPanel(db, {instance, publisher}) {
  identifier(instance);
  identifier(publisher);
  const active = db.prepare('SELECT publisher, generation FROM active WHERE instance=?').get(instance);
  if (!active) return null;
  if (active.publisher !== publisher) throw new Error('Panel belongs to another publisher');
  return edition(db, instance, publisher, active.generation);
}

function digest(text) {
  return createHash('sha256').update(text).digest('hex');
}

// A zero expected generation creates a fork. Edits and restores compare the same
// generation under the write lock so returning to an old release never revives a stale writer.
function change(db, scope, expected, resolve) {
  if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER) {
    throw new TypeError('Invalid expected panel generation');
  }
  const {instance, publisher} = scope;
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = readPanel(db, {instance, publisher});
    if ((current?.generation ?? 0) !== expected) return {status: 'stale'};
    const candidate = resolve(current, {instance, publisher});
    if (candidate.status === 'conflict') return candidate;
    if (candidate.status === 'stale') return candidate;
    const {base, batch} = candidate;
    const presentation = candidate.presentation ?? current?.presentation ?? 'sessions.list';
    const text = JSON.stringify(base);
    const hash = digest(text);
    const order = batch.edits.find(edit => edit.op === 'orderColumns');
    const legacy = {...batch, edits: batch.edits.filter(edit => edit.op !== 'orderColumns')};
    const edits = JSON.stringify(legacy);
    const canonicalBatch = order ? {...legacy, edits: [...legacy.edits, order]} : legacy;
    if (current?.digest === hash && JSON.stringify(current.batch) === JSON.stringify(canonicalBatch) && current.presentation === presentation) {
      return {status: 'current', generation: expected};
    }
    // A second publisher may independently use the same view ID and revision.
    // Within a publisher, SQLite rejects different bytes under a shipped revision.
    db.prepare(`INSERT INTO releases (publisher, digest, view_id, revision, document)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT (publisher, digest) DO NOTHING`)
      .run(publisher, hash, base.id, base.revision, text);
    const generation = expected + 1;
    db.prepare(`INSERT INTO editions (instance, publisher, generation, digest, edits)
      VALUES (?, ?, ?, ?, ?)`).run(instance, publisher, generation, hash, edits);
    if (order || current?.batch.edits.some(edit => edit.op === 'orderColumns')) {
      // Record explicit restoration by a current reader, including the shipped order.
      db.prepare('INSERT INTO column_orders(instance, publisher, generation, ids) VALUES (?, ?, ?, ?)')
        .run(instance, publisher, generation, JSON.stringify(order?.ids ?? null));
    }
    if (presentation === 'fuel.window') {
      db.prepare('INSERT INTO fuel_presentations(instance,publisher,generation) VALUES (?,?,?)')
        .run(instance, publisher, generation);
    }
    db.prepare(`INSERT INTO active (instance, publisher, generation) VALUES (?, ?, ?)
      ON CONFLICT (instance) DO UPDATE SET generation=excluded.generation`).run(instance, publisher, generation);
    db.exec('COMMIT');
    return {status: 'applied', generation};
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
  }
}

export function installRelease(db, scope, expected, document) {
  return change(db, scope, expected, current => {
    const base = parseView(document);
    if (!current) return {base, batch: {viewId: base.id, baseRevision: base.revision, edits: []}};
    const update = rebaseView(current.base, base, current.batch);
    return update.disposition === 'conflict'
      ? {status: 'conflict', conflicts: update.conflicts} : {base, batch: update.batch};
  });
}

// Edits replace the complete personal batch. rebaseView validates it and removes no-ops.
export function replaceEdits(db, scope, expected, edits) {
  return change(db, scope, expected, current => {
    if (!current) throw new Error('Unknown panel');
    const {base} = current;
    const {batch} = rebaseView(base, base, edits);
    return {base, batch};
  });
}

export function restoreEdition(db, scope, expected, previous) {
  if (!Number.isSafeInteger(previous) || previous < 1) throw new TypeError('Invalid edition');
  return change(db, scope, expected, (_current, {instance, publisher}) => edition(db, instance, publisher, previous));
}


export function applyFuelPresentation(db, scope, review) {
  if (!isReviewedFuelPresentation(review)) throw new TypeError('Review the presentation in this client first');
  return change(db, scope, review.generation, current => {
    if (!current || !fuelPresentationApplies(review, current.view, {...scope, generation: current.generation})) {
      return {status: 'stale'};
    }
    return {...current, presentation: 'fuel.window'};
  });
}

export function showPersonalTable(db, scope, expected) {
  return change(db, scope, expected, current => {
    if (!current) throw new Error('Unknown panel');
    return {...current, presentation: 'sessions.list'};
  });
}

export function applyReviewedColumnOrder(db, scope, review) {
  return change(db, scope, review?.generation, current => {
    if (!current) return {status: 'stale'};
    const batch = reviewedColumnBatch(review, current.base, current.batch, {...scope, generation: current.generation});
    return batch ? {base: current.base, batch} : {status: 'stale'};
  });
}
