import { badges } from './market.js';
import { send, store } from './store.js';
import { $, esc, image, money, setHtml, toCents } from './util.js';

const root = () => $('#room');
let currentId = null;
let seen = { extensions: 0, leading: false };

const auction = () => store.state?.auctions.find((a) => a.id === currentId);
const LABELS = { MANUAL: 'Manual', AUTO: 'Auto-bid', BUY_NOW: 'Buy Now', EXTENSION: 'Timer' };

/** The skeleton is built once per lot so typing is never interrupted by live updates. */
function build() {
  root().innerHTML = `
    <a class="back" href="#/">← Marketplace</a>
    <div class="room">
      <div>
        <div class="glow" id="media"></div>
        <div id="about"></div>
        <div class="panel glow" id="live"><div class="live">
          <div><div class="kicker" id="priceLabel"></div><div class="price" id="price"></div><div id="leader"></div></div>
          <div><div class="kicker">Time remaining</div><span class="clock" id="clock"></span><div class="muted" id="antiNote"></div></div>
        </div><div class="badges" id="badges" style="margin-top:14px"></div></div>
        <div class="metrics" id="metrics"></div>
        <div class="panel"><div class="kicker">Live Bid Feed</div><ul class="feed" id="feed"></ul></div>
      </div>
      <div><div class="panel sticky">
        <div class="kicker">Place your bid</div>
        <p class="muted" id="minNote"></p>
        <div class="quick">
          <button class="btn" data-add="1000">+$10</button><button class="btn" data-add="2500">+$25</button>
          <button class="btn" data-add="5000">+$50</button><button class="btn" data-add="0">Min Bid</button>
        </div>
        <form class="inline" id="bidForm"><input id="amount" type="number" step="0.01" min="0" placeholder="Custom amount ($)" aria-label="Bid amount" /><button class="btn primary">Place bid</button></form>
        <div class="kicker">Auto-Bid Max Ceiling</div>
        <p class="muted" id="autoNote"></p>
        <form class="inline" id="autoForm"><input id="max" type="number" step="0.01" min="0" placeholder="Maximum ($)" aria-label="Auto-bid ceiling" /><button class="btn">Set auto-bid</button></form>
        <button class="btn ghost" id="cancelAuto" style="width:100%;margin-bottom:8px" hidden>Cancel auto-bid</button>
        <button class="btn primary" id="buyNow" style="width:100%" hidden></button>
        <button class="btn primary" id="publish" style="width:100%" hidden>Publish draft</button>
        <p class="feedback" id="feedback" role="status"></p>
      </div></div>
    </div>`;
}

function feedback(message, tone) {
  const el = $('#feedback');
  if (el) { el.textContent = message; el.className = `feedback ${tone}`; }
}

async function submit(event, payload, onSuccess) {
  const id = currentId;
  const reply = await send(event, { auctionId: id, ...payload });
  if (id !== currentId) return;
  if (!reply.ok) return feedback(reply.error, 'bad');
  if (reply.data?.message) feedback(reply.data.message, reply.data.leading ? 'good' : 'warn');
  onSuccess?.();
}

export function openRoom(id) {
  currentId = id;
  seen = { extensions: null, leading: false };
  build();
  renderRoom();
}

export function closeRoom() {
  currentId = null;
  root().innerHTML = '';
}

export function renderRoom() {
  const a = auction();
  if (!currentId || !store.state) return;
  if (!a) { feedback('This lot is not available to you.', 'bad'); return; }
  const me = store.state.me;
  const leading = me?.id === a.highestBidderId;
  const open = a.status === 'ACTIVE';
  const canBid = open && me?.role === 'BIDDER';

  setHtml($('#media'), image(a.imageUrl, a.title, 'showcase'));
  setHtml($('#about'), `<div class="kicker">${esc(a.category)} · listed by ${esc(a.sellerName)}</div><h1>${esc(a.title)}</h1><p class="muted">${esc(a.description)}</p>`);
  $('#priceLabel').textContent = a.currentHighestBid === null ? 'Starting price' : a.status === 'CLOSED' ? 'Final bid' : 'Current highest bid';
  $('#price').textContent = money(a.currentHighestBid ?? a.startingPrice);
  const result = a.outcome === 'SOLD' ? `Sold to ${a.highestBidderName}` : a.outcome === 'RESERVE_NOT_MET' ? 'Unsold: reserve not met' : 'Closed with no bids';
  setHtml($('#leader'), a.status === 'CLOSED' ? `<span class="badge good">${esc(result)}</span>`
    : a.highestBidderName ? `<span class="badge ${leading ? 'lead' : 'good'}">${leading ? 'You are leading' : `Leader: ${esc(a.highestBidderName)}`}</span>`
    : '<span class="badge">No bids yet</span>');
  const clock = $('#clock');
  if (open) clock.dataset.end = a.endTime;
  else { delete clock.dataset.end; clock.textContent = a.status === 'DRAFT' ? 'Not live' : 'Closed'; clock.className = 'clock muted'; }
  $('#antiNote').textContent = a.antiSnipingEnabled ? `Anti-sniping on · extended ${a.extensionCount}×` : 'Anti-sniping off';
  setHtml($('#badges'), badges(a, me));
  setHtml($('#metrics'), [['Bids', a.bidCount], ['Watching', a.watchers], ['Increment', money(a.minIncrement)], ['Start', money(a.startingPrice)]]
    .map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`).join(''));
  setHtml($('#feed'), a.feed.length ? a.feed.map((f) => `<li class="${f.type}">
      <time>${new Date(f.at).toLocaleTimeString()}</time><span class="badge ${f.type === 'AUTO' ? 'good' : ''}">${LABELS[f.type]}</span>
      <span>${f.type === 'EXTENSION' ? 'Timer Extended (+30s)' : esc(f.bidderName)}</span>
      <b class="num">${f.amount === null ? '' : money(f.amount)}</b></li>`).join('') : '<li class="muted">Waiting for the first bid…</li>');

  $('#minNote').textContent = !open ? (a.status === 'DRAFT' ? 'This draft is visible only to you.' : 'Bidding has ended.')
    : me?.role !== 'BIDDER' ? 'Switch to a bidder account to bid.' : `Minimum next bid: ${money(a.minimumNextBid)}`;
  $('#autoNote').textContent = a.myMaxAutoBid ? `Active ceiling: ${money(a.myMaxAutoBid)}. Only you can see this.` : 'We counter-bid for you, one increment at a time.';
  for (const el of root().querySelectorAll('[data-add], #bidForm button, #amount')) el.disabled = !canBid || leading;
  for (const el of root().querySelectorAll('#autoForm button, #max')) el.disabled = !canBid;
  $('#cancelAuto').hidden = !(canBid && a.myMaxAutoBid);
  $('#buyNow').hidden = !(canBid && a.buyNowPrice !== null);
  if (a.buyNowPrice !== null) $('#buyNow').textContent = `Buy Now · ${money(a.buyNowPrice)}`;
  $('#publish').hidden = !(a.status === 'DRAFT' && me?.id === a.sellerId);

  if (seen.extensions !== null && a.extensionCount > seen.extensions) {
    const live = $('#live');
    live.classList.remove('extended'); void live.offsetWidth; live.classList.add('extended');
    feedback('Timer Extended (+30s)', 'warn');
  }
  if (seen.leading && !leading && open) feedback("You've been outbid.", 'bad');
  seen = { extensions: a.extensionCount, leading };
}

export function initRoom() {
  root().addEventListener('click', (e) => {
    const a = auction();
    if (!a) return;
    const { add } = e.target.dataset;
    // "Min Bid" sends the minimum; +$N adds N to the current price (never below the minimum).
    if (add !== undefined) {
      const base = a.currentHighestBid ?? a.startingPrice;
      submit('bid:place', { amount: Math.max(a.minimumNextBid, Number(add) ? base + Number(add) : 0) });
    }
    if (e.target.id === 'cancelAuto') submit('bid:cancelAuto', {}, () => feedback('Auto-bid cancelled.', 'warn'));
    if (e.target.id === 'publish') submit('listing:publish', {});
    if (e.target.id === 'buyNow' && confirm(`Buy "${a.title}" now for ${money(a.buyNowPrice)}?`)) {
      submit('bid:buyNow', {}, () => feedback('Purchased. The lot is yours.', 'good'));
    }
  });
  root().addEventListener('submit', (e) => {
    e.preventDefault();
    const isAuto = e.target.id === 'autoForm';
    const input = $(isAuto ? '#max' : '#amount');
    const cents = toCents(input.value);
    if (cents === null) return feedback('Enter an amount first.', 'bad');
    submit('bid:place', isAuto ? { maxAutoBid: cents } : { amount: cents }, () => { input.value = ''; });
  });
}
