// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import {boundedViewJSON} from './bounded-view-json.mjs';

// The host passes a fresh, authorized in-memory aggregate. This module has no transport.
const maxBins = 64;
const maxPasses = 256;
const maxMeter = (1n << 63n) - 1n;
const unavailable = 'Fuel view unavailable.';
const markKeys = ['id', 'revision', 'start_secs', 'measured_microfuel', 'measured_passes', 'unpriced_passes'];

function object(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function uint(value, maximum) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}
function id(value, prefix) {
  return typeof value === 'string' && value.length === 34 && value.startsWith(prefix) && /^[a-f0-9]{32}$/.test(value.slice(2));
}
function utc(seconds) {
  // Date's maximum range is smaller than the exact integer range admitted by the host.
  if (seconds > 8640000000000) return 'Unix ' + seconds;
  return new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
}
function interval(start, end) {
  return '[' + utc(start) + ', ' + utc(end) + ')';
}
function compactInterval(start, end, includeDate) {
  const [day, time] = utc(start).split('T'), [lastDay, lastTime] = utc(end).split('T');
  if (!time || !lastTime) return interval(start, end);
  const clock = value => value.replace(/Z$/, '').replace(/:00$/, '');
  const first = (includeDate || day !== lastDay ? day + ' ' : '') + clock(time);
  return first + '–' + (day !== lastDay ? lastDay + ' ' : '') + clock(lastTime);
}
function fuel(micro) {
  const fraction = (micro % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return (micro / 1000000n).toString() + (fraction ? '.' + fraction : '') + ' Fuel';
}
function quantity(micro, measured, unpriced) {
  return (measured ? fuel(micro) + ' measured' : unpriced ? 'Fuel unknown' : '0 Fuel') +
    ' · ' + measured + ' measured ' + (measured === 1 ? 'pass' : 'passes') + ' · ' + unpriced + ' unpriced';
}

// A string boundary also prevents arbitrary getters and iterators from becoming inputs.
function project(wire, mode) {
  if (mode !== 'live' && mode !== 'saved') return null;
  const series = boundedViewJSON(wire, 32768, 3);
  if (!object(series, ['window', 'marks']) || !object(series.window, ['start_secs', 'bucket_secs', 'buckets'])) return null;
  const {start_secs: start, bucket_secs: width, buckets: count} = series.window;
  if (!uint(start, Number.MAX_SAFE_INTEGER) || !uint(width, 0xffffffff) || !width ||
      !uint(count, maxBins) || !count || !Number.isSafeInteger(start + count * width) ||
      !Array.isArray(series.marks) || series.marks.length !== count) return null;
  const showDate = utc(start).split('T')[0] !== utc(start + count * width - 1).split('T')[0];
  const seen = new Set();
  const marks = [];
  let micro = 0n, measured = 0, unpriced = 0, peak = 0n;
  for (const item of series.marks) {
    if (!object(item, markKeys) || !id(item.id, 'm-') || !id(item.revision, 'v-') || seen.has(item.id) ||
        item.start_secs !== start + width * marks.length || !uint(item.measured_passes, maxPasses) ||
        !uint(item.unpriced_passes, maxPasses) || typeof item.measured_microfuel !== 'string' ||
        !/^(0|[1-9][0-9]{0,21})$/.test(item.measured_microfuel)) return null;
    const amount = BigInt(item.measured_microfuel);
    measured += item.measured_passes;
    unpriced += item.unpriced_passes;
    if (measured + unpriced > maxPasses || amount > BigInt(item.measured_passes) * maxMeter) return null;
    micro += amount;
    if (amount > peak) peak = amount;
    seen.add(item.id);
    marks.push({id: item.id, revision: item.revision, interval: interval(item.start_secs, item.start_secs + width),
      range: compactInterval(item.start_secs, item.start_secs + width, showDate),
      amount, detail: quantity(amount, item.measured_passes, item.unpriced_passes)});
  }
  return Object.freeze({
    mode, interval: interval(start, start + count * width), range: compactInterval(start, start + count * width, true),
    detail: quantity(micro, measured, unpriced),
    marks: Object.freeze(marks.map(({id, revision, interval, range, detail, amount}) => Object.freeze({
      id, revision, interval, range, detail,
      // Scale only pixels, never the reported exact decimal.
      scale: peak ? Number((amount * 1000n) / peak) / 1000 : 0,
    }))),
  });
}

export function fuelText(series) {
  return [(series.mode === 'saved' ? 'Saved' : 'Live') + ' Fuel · ' + series.interval + ' UTC', series.detail,
    ...series.marks.map(mark => mark.interval + ' · ' + mark.detail + ' · ' + mark.id + ' / ' + mark.revision)].join('\n');
}

/**
 * The host resolves each purpose to its own current aggregate or null. For model access,
 * it must match the supplied context against an existing recipient and return that same
 * opaque object. Documents and saved presentations supply neither sources nor recipients.
 */
export function fuelReader({hostId, grantId}, readAdmission) {
  if (typeof hostId !== 'string' || !hostId || hostId.length > 256 || new TextEncoder().encode(hostId).length > 256 ||
      /\p{Cc}/u.test(hostId) || !id(grantId, 'f-') || typeof readAdmission !== 'function') {
    throw new TypeError('Invalid Fuel reader');
  }
  function read(purpose, audience) {
    if (purpose === 'model' && (audience === null || typeof audience !== 'object')) return null;
    try {
      const admission = readAdmission(purpose, audience);
      if (!admission || typeof admission !== 'object') return null;
      const field = name => Object.getOwnPropertyDescriptor(admission, name)?.value;
      if (field('hostId') !== hostId || field('grantId') !== grantId || field('purpose') !== purpose) return null;
      if (purpose === 'model' && field('audience') !== audience) return null;
      const mode = field('mode');
      return project(field('wire'), mode === undefined ? 'live' : mode);
    } catch {
      return null;
    }
  }
  return Object.freeze({
    display: () => read('display'),
    text() {
      const series = read('display');
      return series ? fuelText(series) : unavailable;
    },
    modelText(audience) {
      const series = read('model', audience);
      return series ? fuelText(series) : null;
    },
    retainedPages() {
      const series = read('retain');
      if (!series) return null;
      // Each existing vapor-view-v1 Forum/Chat post admits up to 24 property rows
      // in three cards. Preserve all bins, their interval and the exact mark references.
      const rows = [['UTC window', series.interval], ['Total measured', series.detail],
        ...series.marks.map(mark => [mark.interval, ('▰'.repeat(Math.round(mark.scale * 10)) + ' ' + mark.detail).trim() +
          ' · ' + mark.id + ' / ' + mark.revision])];
      const pages = [];
      for (let i = 0; i < rows.length; i += 24) {
        const cards = [];
        const page = rows.slice(i, i + 24);
        for (let j = 0; j < page.length; j += 8) {
          cards.push({kind: 'key_value_card', title: 'Saved Fuel', rows: page.slice(j, j + 8)});
        }
        const node = cards.length === 1 ? cards[0] : {kind: 'stack', axis: 'vertical', children: cards};
        pages.push('```vapor-view-v1\n' + JSON.stringify(node) + '\n```');
      }
      return Object.freeze(pages);
    },
    mark(id, revision) {
      return read('display')?.marks.find(mark => mark.id === id && mark.revision === revision) ?? null;
    },
  });
}
