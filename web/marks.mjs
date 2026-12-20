// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// Find the brand mark for an ID, a URL, or a host in marks/index.json.
// A domain entry may carry a path ("github.com/features/copilot"); the longest match wins,
// so a product page beats its parent site. Subdomains match their parent ("web.whatsapp.com").
export function markFor(index, key) {
  if (!key) return null;
  if (Object.hasOwn(index.marks, key)) return {id: key, ...index.marks[key]};
  let host;
  let path;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(key) ? key : 'https://' + key);
    host = url.hostname.toLowerCase().replace(/^www\./, '');
    path = url.pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
  let best = null;
  for (const [id, mark] of Object.entries(index.marks)) {
    for (const domain of mark.domains) {
      const [dHost, ...rest] = domain.toLowerCase().split('/');
      const dPath = rest.length ? '/' + rest.join('/') : '';
      const hostMatches = host === dHost || host.endsWith('.' + dHost);
      const pathMatches = !dPath || path === dPath || path.startsWith(dPath + '/');
      if (!hostMatches || !pathMatches) continue;
      const score = dHost.length * 1000 + dPath.length;
      if (!best || score > best.score) best = {score, id, mark};
    }
  }
  return best ? {id: best.id, ...best.mark} : null;
}
