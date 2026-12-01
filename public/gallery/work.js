// AE Shinity — a finished work (作品): one show packed into a single HTML file by tools/build-work.mjs.
// The file carries everything it needs (paintings, music, fonts, program) in window.__AE_WORK__.assets, so it plays
// anywhere, online or offline, with no settings and no studio. Outside a work file, asset() returns the URL unchanged.
export const WORK = (typeof window !== 'undefined' && window.__AE_WORK__) || null;
const made = new Map();
export function asset(url) {
  if (!WORK || !url || typeof url !== 'string') return url;
  const key = url.replace(/^(\.\/|\/)/, '');
  const data = WORK.assets && WORK.assets[key];
  if (!data) return url;
  if (!data.startsWith('data:')) return data; // a split work (web version): the file sits beside the page
  if (!made.has(key)) {
    // a same-origin blob: URL (not data:) — Web Audio can then read the music, and canvas can read the paintings
    const [head, b64] = data.split(',');
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    made.set(key, URL.createObjectURL(new Blob([bytes], { type: (/data:([^;]+)/.exec(head) || [])[1] || '' })));
  }
  return made.get(key);
}
