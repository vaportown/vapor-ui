// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// Validate exact integer tokens before JSON.parse can round them. Most view
// formats are unsigned. Host temperatures also allow signed integers.
export function boundedViewJSON(text, maximum, depth, { signed = false } = {}) {
  if (typeof text !== 'string' || text.length > maximum || new TextEncoder().encode(text).length > maximum) return null;
  try {
    const containers = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '{' || c === '[') {
        if (containers.length >= depth) return null;
        containers.push(c === '{' ? new Set() : null);
      } else if (c === '}' || c === ']') {
        if (!containers.length) return null;
        containers.pop();
      } else if (c === '"') {
        const start = i;
        for (i++; i < text.length && text[i] !== '"'; i++) {
          if (text[i] === '\\') i++;
        }
        if (i >= text.length) return null;
        let next = i + 1;
        while (next < text.length && ' \t\n\r'.includes(text[next])) next++;
        if (text[next] === ':') {
          const name = JSON.parse(text.slice(start, i + 1));
          const names = containers.at(-1);
          if (!names || names.has(name)) return null;
          names.add(name);
        }
      } else if (c === '-' || (c >= '0' && c <= '9')) {
        const start = i;
        while (i + 1 < text.length && '0123456789.eE+-'.includes(text[i + 1])) i++;
        const literal = text.slice(start, i + 1);
        const n = Number(literal);
        if (!Number.isSafeInteger(n) || (!signed && n < 0) || String(n) !== literal) return null;
      }
    }
    return JSON.parse(text);
  } catch { return null; }
}
