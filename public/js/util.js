export const $ = (selector, root = document) => root.querySelector(selector);

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Every user-supplied string goes through this before entering innerHTML. */
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

export const money = (cents) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const toCents = (input) => (String(input).trim() === '' ? null : Math.round(Number(input) * 100));

export const image = (url, alt, cls = '') =>
  `<img class="${cls}" src="${esc(url || '/img/placeholder.svg')}" alt="${esc(alt)}" data-fallback />`;

export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Re-render only when the markup changed, so images and scroll positions survive updates. */
export function setHtml(el, html) {
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}
