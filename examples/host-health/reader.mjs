// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import { MAX_RECORDING_BYTES, readHostRecording } from '../../web/host-health-view.mjs';

self.onmessage = async ({ data: file }) => {
  let trace = null;
  if (file instanceof Blob && file.size <= MAX_RECORDING_BYTES) {
    try {
      const bytes = await file.arrayBuffer();
      trace = readHostRecording(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch { /* The selected file can disappear while it is being read. */ }
  }
  self.postMessage(trace);
};
