import { send, store } from './store.js';
import { $, esc, toCents } from './util.js';

const PRESETS = ['watch', 'camera', 'sneaker', 'art', 'chair', 'console'];

export function initForms(toast) {
  const listing = $('#listingDialog');
  const form = $('#listingForm');
  const field = (name) => form.elements.namedItem(name);

  $('#presets').innerHTML = PRESETS.map((p) =>
    `<button type="button" data-preset="/img/${p}.svg" aria-label="${p} image"><img src="/img/${p}.svg" alt="" /></button>`).join('');
  const markPreset = () => document.querySelectorAll('[data-preset]').forEach((b) =>
    b.classList.toggle('on', b.dataset.preset === field('imageUrl').value));
  $('#presets').addEventListener('click', (e) => {
    const button = e.target.closest('[data-preset]');
    if (button) { field('imageUrl').value = button.dataset.preset; markPreset(); }
  });
  form.addEventListener('input', () => {
    $('#reserveField').hidden = field('strategy').value !== 'reserve';
    $('#buyNowField').hidden = !field('useBuyNow').checked;
    markPreset();
  });

  $('#listItem').addEventListener('click', () => {
    if (store.state?.me?.role !== 'SELLER') return toast('Switch to a seller account to list items.', 'warning');
    field('category').innerHTML = store.state.categories.map((c) => `<option>${esc(c)}</option>`).join('');
    field('duration').innerHTML = store.state.durations.map((d) => `<option value="${d}">${d} min</option>`).join('');
    listing.showModal();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = (name) => field(name).value;
    const reply = await send('listing:create', {
      title: value('title'), description: value('description'), category: value('category'), imageUrl: value('imageUrl'),
      startingPrice: toCents(value('startingPrice')), minIncrement: toCents(value('minIncrement')),
      durationMinutes: Number(value('duration')),
      reservePrice: value('strategy') === 'reserve' ? toCents(value('reservePrice')) ?? 0 : null,
      buyNowPrice: field('useBuyNow').checked ? toCents(value('buyNowPrice')) ?? 0 : null,
      antiSnipingEnabled: field('anti').checked,
      asDraft: e.submitter?.value === 'draft',
    });
    $('[data-error]', form).textContent = reply.ok ? '' : reply.error;
    if (reply.ok) {
      form.reset(); $('#reserveField').hidden = $('#buyNowField').hidden = true; markPreset();
      listing.close();
      location.hash = `#/auction/${reply.data}`;
    }
  });

  const userDialog = $('#userDialog');
  const userForm = $('#userForm');
  $('#newUser').addEventListener('click', () => userDialog.showModal());
  userForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = userForm.elements;
    const reply = await send('user:create', {
      name: f.namedItem('name').value, email: f.namedItem('email').value,
      role: f.namedItem('role').value, balance: toCents(f.namedItem('balance').value) ?? undefined,
    });
    $('[data-error]', userForm).textContent = reply.ok ? '' : reply.error;
    if (reply.ok) { store.setUser(reply.data); userForm.reset(); userDialog.close(); }
  });

  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
}
