// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {fuelReader} from '../../web/fuel-view.mjs';

// The example supplies the same recorded series to the chart and terminal.
export const fuelSource = Object.freeze({hostId: 'example', grantId: 'f-' + '1'.repeat(32)});
const start = 1767225600;
export const fuelSeries = {window: {start_secs: start, bucket_secs: 3600, buckets: 4},
  marks: [['1250000', 2, 1], ['0', 1, 0], ['0', 0, 2], ['1750000', 1, 0]].map(([micro, priced, unpriced], i) => ({
    id: 'm-' + (i + 1).toString(16).padStart(32, '0'), revision: 'v-' + (i + 1).toString(16).padStart(32, '0'),
    start_secs: start + 3600 * i, measured_microfuel: micro, measured_passes: priced, unpriced_passes: unpriced,
  }))};

export const sampleFuel = fuelReader(fuelSource, purpose => purpose === 'display'
  ? {...fuelSource, purpose, mode: 'saved', wire: JSON.stringify(fuelSeries)} : null);
