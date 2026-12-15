import { store } from './store.js';
import { $, esc, image, money, setHtml } from './util.js';

const TABS = { all: 'All Live', ending: 'Ending Soon', reserve: 'Reserve Met', closed: 'Closed' };
const ENDING_SOON_MS = 5 * 60_000;
const filters = { q: '', category: '', tab: 'all' };

export function badges(a, me) {
  const out = a.strategies.map((s) => `<span class="badge">${esc(s)}</span>`);
  if (a.autoBidActive) out.push('<span class="badge">Auto-bid active</span>');
  if (a.reserveStatus) out.push(a.reserveStatus === 'MET'
    ? '<span class="badge good">Reserve Met</span>' : '<span class="badge warn">Reserve Not Met</span>');
  if (a.status === 'DRAFT') out.push('<span class="badge warn">Draft</span>');
  if (me && a.highestBidderId === me.id) out.push(`<span class="badge lead">${a.status === 'CLOSED' && a.outcome === 'SOLD' ? 'You won' : 'You lead'}</span>`);
  return out.join('');
}

const matches = (a) => {
  if (filters.category && a.category !== filters.category) return false;
  if (filters.q && !`${a.title} ${a.description}`.toLowerCase().includes(filters.q)) return false;
  if (filters.tab === 'closed') return a.status === 'CLOSED';
  if (a.status === 'CLOSED') return false;
  if (filters.tab === 'ending') return a.status === 'ACTIVE' && a.endTime - store.now() <= ENDING_SOON_MS;
  if (filters.tab === 'reserve') return a.reserveStatus === 'MET';
  return true;
};

function card(a, me) {
  const price = a.currentHighestBid ?? a.startingPrice;
  return `<article class="card">
    ${image(a.imageUrl, a.title)}
    <div class="body">
      <div class="kicker">${esc(a.category)}</div>
      <h3>${esc(a.title)}</h3>
      <div class="split">
        <div><div class="kicker">${a.currentHighestBid === null ? 'Starting price' : a.status === 'CLOSED' ? 'Final bid' : 'Current bid'}</div><div class="price">${money(price)}</div></div>
        <div style="text-align:right"><div class="kicker">${a.bidCount} bid${a.bidCount === 1 ? '' : 's'}</div>
          ${a.status === 'ACTIVE' ? `<div class="clock" data-end="${a.endTime}"></div>` : `<div class="clock muted">${a.status === 'DRAFT' ? 'Draft' : 'Closed'}</div>`}</div>
      </div>
      <div class="badges">${badges(a, me)}</div>
      <a class="btn" style="text-align:center;text-decoration:none" href="#/auction/${esc(a.id)}">Enter Live Room</a>
    </div></article>`;
}

export function renderMarket() {
  const { state } = store;
  if (!state) return;
  const active = state.auctions.filter((a) => a.status === 'ACTIVE');
  const stats = [
    ['Active Lots', active.length],
    ['Live Bids', active.reduce((n, a) => n + a.bidCount, 0)],
    ['Total Volume', money(state.auctions.reduce((n, a) => n + (a.currentHighestBid ?? 0), 0))],
  ];
  setHtml($('#telemetry'), stats.map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`).join(''));
  setHtml($('#category'), `<option value="">All categories</option>${state.categories.map((c) => `<option>${esc(c)}</option>`).join('')}`);
  $('#category').value = filters.category;
  setHtml($('#tabs'), Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" class="${filters.tab === k ? 'on' : ''}">${v}</button>`).join(''));

  const lots = state.auctions.filter(matches).sort((a, b) =>
    filters.tab === 'closed' ? b.endTime - a.endTime : a.endTime - b.endTime);
  setHtml($('#grid'), lots.length ? lots.map((a) => card(a, state.me)).join('') : '<div class="empty">No lots match these filters.</div>');
}

export function initMarket() {
  $('#search').addEventListener('input', (e) => { filters.q = e.target.value.trim().toLowerCase(); renderMarket(); });
  $('#category').addEventListener('change', (e) => { filters.category = e.target.value; renderMarket(); });
  $('#tabs').addEventListener('click', (e) => {
    if (e.target.dataset.tab) { filters.tab = e.target.dataset.tab; renderMarket(); }
  });
  // "Ending Soon" membership changes with time alone.
  setInterval(() => filters.tab === 'ending' && renderMarket(), 1000);
}
