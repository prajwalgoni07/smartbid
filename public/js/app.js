import { initForms } from './forms.js';
import { initMarket, renderMarket } from './market.js';
import { closeRoom, initRoom, openRoom, renderRoom } from './room.js';
import { socket, store } from './store.js';
import { $, countdown, esc, money, setHtml } from './util.js';

const roomId = () => location.hash.match(/^#\/auction\/(.+)$/)?.[1] ?? null;

function toast(message, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  $('#toasts').append(el);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), 5000);
}

function renderChrome() {
  const { users, me } = store.state;
  setHtml($('#userSelect'), users.map((u) => `<option value="${esc(u.id)}">${esc(u.name)} · ${u.role === 'SELLER' ? 'Seller' : 'Bidder'}</option>`).join(''));
  $('#userSelect').value = me?.id ?? '';
  setHtml($('#wallet'), me ? `<b>${money(me.availableBalance)}</b><small>${money(me.reservedBalance)} held in bids</small>` : '<small>No user</small>');
}

function route() {
  const id = roomId();
  $('#market').hidden = Boolean(id);
  $('#room').hidden = !id;
  if (id) openRoom(id); else { closeRoom(); renderMarket(); }
  socket.emit('watch', id);
  tickClocks();
  window.scrollTo(0, 0);
}

function tickClocks() {
  for (const el of document.querySelectorAll('[data-end]')) {
    const left = Number(el.dataset.end) - store.now();
    el.textContent = countdown(left);
    el.classList.remove('muted');
    el.classList.toggle('urgent', left <= 30_000);
  }
}

socket.on('connect', () => {
  $('#status').className = 'status';
  $('#status b').textContent = 'Live';
  socket.emit('identify', store.userId);
  socket.emit('watch', roomId());
});
socket.on('disconnect', () => {
  $('#status').className = 'status off';
  $('#status b').textContent = 'Reconnecting';
});
socket.on('state', (state) => {
  // Ignore snapshots built before the server processed our identity.
  if (!state.me && state.users.some((u) => u.id === store.userId)) return;
  store.state = state;
  store.clockOffset = state.serverTime - Date.now();
  if (!state.me && state.users.length) return store.setUser(state.users[0].id);
  renderChrome();
  if (roomId()) renderRoom(); else renderMarket();
  tickClocks();
});
socket.on('notice', (n) => toast(n.message, n.kind));

$('#userSelect').addEventListener('change', (e) => {
  store.setUser(e.target.value);
  if (roomId()) openRoom(roomId());
});
// Broken image links fall back to the placeholder (error events don't bubble, so capture).
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img instanceof HTMLImageElement && !img.src.endsWith('/img/placeholder.svg')) img.src = '/img/placeholder.svg';
}, true);
window.addEventListener('hashchange', route);
setInterval(tickClocks, 250);

initMarket();
initRoom();
initForms(toast);
route();
