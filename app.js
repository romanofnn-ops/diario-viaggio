'use strict';
const root = document.getElementById('app');

// Crea un elemento. I testi entrano sempre come testo, mai come HTML.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== false && x !== undefined && x !== ''));
  return el;
}

const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// La chiave (non la password) resta sul telefono, così si inserisce la password una volta sola.
function store(mode, fn) {
  return new Promise((ok, ko) => {
    const open = indexedDB.open('india', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('k');
    open.onerror = () => ko(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('k', mode);
      const req = fn(tx.objectStore('k'));
      tx.oncomplete = () => { open.result.close(); ok(req.result); };
      tx.onerror = () => ko(tx.error);
    };
  });
}

async function deriveKey(password, box) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(box.salt), iterations: box.iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

async function decrypt(key, box) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

function lockScreen(box) {
  const input = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'Password',
    autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
  const show = h('label', { class: 'show' }, h('input', { type: 'checkbox',
    onchange: e => { input.type = e.target.checked ? 'text' : 'password'; } }), ' Mostra la password');
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary', type: 'submit' }, 'Apri');
  const form = h('form', { class: 'lock', onsubmit: async e => {
    e.preventDefault();
    button.disabled = true;
    error.textContent = '';
    let key, data;
    try {
      key = await deriveKey(input.value.normalize('NFC').trim(), box);
      data = await decrypt(key, box);
    } catch {
      error.textContent = 'Password errata.';
      button.disabled = false;
      return;
    }
    await store('readwrite', s => s.put({ key, salt: box.salt }, 'key')).catch(() => {});
    app(data);
  } }, h('h1', null, 'Viaggio in India'), h('p', null, 'Inserisci la password di famiglia.'), input, show, button, error);
  root.replaceChildren(form);
}

const mapLink = (query, label) => h('a', { class: 'map', target: '_blank', rel: 'noopener noreferrer',
  href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query) }, label);

function itemQuery(item, day) {
  if (!['VISITA', 'LIBERO', 'MERCATI', 'DESERTO'].includes(item.k)) return null;
  const place = ['HOTEL', 'CAMPO', 'CAMPO TENDATO'].includes(item.pl) ? null : item.pl.replace(/·/g, ' ');
  return place ? place + ', ' + day.city + ', India' : null;
}

function dayView(data, i) {
  const d = data.days[i];
  const g = data.guides[d.city];
  return [
    h('div', { class: 'head' },
      h('div', { class: 'label' }, `Giorno ${d.n} · ${d.dow} ${d.d} · ${d.city}`),
      h('h2', null, d.title),
      h('div', { class: 'tags' }, h('span', null, d.transfer), h('span', null, d.nights))),
    d.items.map(it => {
      const q = itemQuery(it, d);
      return h('div', { class: 'item' + (it.k === 'VOLO' ? ' flight' : '') },
        h('div', { class: 'time' }, it.t),
        h('div', null,
          h('h3', null, it.ti),
          h('div', { class: 'meta' }, `${it.k} · ${it.pl}`),
          h('p', null, it.no),
          it.ref && it.ref !== '—' && h('div', { class: 'meta' }, 'RIF. ' + it.ref),
          q && mapLink(q, 'Cerca sulla mappa')));
    }),
    d.hotelName && h('div', { class: 'block' },
      h('div', { class: 'split' }, h('span', { class: 'label' }, 'Pernottamento'), h('span', null, d.hotelPrice)),
      h('h3', null, d.hotelName),
      h('p', null, d.hotelNote),
      mapLink(d.hotelName + ', ' + d.city + ', India', 'Trova l’hotel sulla mappa')),
    g && h('div', { class: 'block' },
      h('div', { class: 'label' }, 'Da vedere e da comprare · ' + d.city),
      g.see.map(s => h('div', { class: 'row' }, h('h3', null, s.ti), h('p', null, s.no))),
      h('div', { class: 'row' }, h('div', { class: 'label' }, 'Artigianato'), h('p', null, g.buy)),
      g.warn && h('div', { class: 'row' }, h('div', { class: 'label red' }, 'Attenzione'), h('p', null, g.warn)))
  ];
}

function stopsView(data) {
  return data.stops.map(s => h('div', { class: 'block' },
    h('div', { class: 'split' }, h('span', { class: 'label' }, `${s.i} · ${s.dates} · notti: ${s.nights}`), h('span', null, s.price)),
    h('h3', null, s.city + ' — ' + s.hotel),
    h('p', null, s.hotelNote),
    h('p', null, s.what),
    h('p', null, h('b', null, 'Come si arriva: '), s.leg)));
}

// Durante il viaggio l'app si apre sul giorno corrente.
function todayIndex(data) {
  const months = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];
  const now = new Date();
  const today = now.getDate() + ' ' + months[now.getMonth()];
  return Math.max(0, data.days.findIndex(d => d.d === today));
}

function app(data) {
  let tab = 'giorni';
  let day = todayIndex(data);

  function render() {
    const tabButton = (id, label) => h('button', { role: 'tab', 'aria-selected': String(tab === id),
      onclick: () => { tab = id; render(); } }, label);
    const chips = tab === 'giorni' && h('div', { class: 'chips' }, data.days.map((d, i) =>
      h('button', { 'aria-selected': String(i === day), onclick: () => { day = i; render(); } },
        h('span', null, d.dow), h('b', null, d.d))));
    root.replaceChildren(
      h('header', null,
        h('div', { class: 'top' },
          h('div', null,
            h('div', { class: 'label' }, 'Itinerario · ' + data.versione + (navigator.onLine ? '' : ' · senza rete')),
            h('h1', null, 'Viaggio in India')),
          h('button', { onclick: async () => {
            if (!confirm('Bloccare l’app? Per riaprirla servirà la password.')) return;
            await store('readwrite', s => s.delete('key'));
            location.reload();
          } }, 'Blocca')),
        h('div', { class: 'tabs', role: 'tablist' }, tabButton('giorni', 'GIORNI'), tabButton('tappe', 'TAPPE E HOTEL')),
        chips || ''),
      h('main', null, tab === 'giorni' ? dayView(data, day) : stopsView(data)));
    const selected = root.querySelector('.chips [aria-selected="true"]');
    if (selected) selected.parentNode.scrollLeft = selected.offsetLeft - selected.parentNode.offsetLeft - 80;
  }

  window.addEventListener('online', render);
  window.addEventListener('offline', render);
  render();
}

async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  let box;
  try {
    box = await (await fetch('dati.enc.json')).json();
  } catch {
    root.replaceChildren(h('p', { class: 'lock' }, 'Dati non disponibili: apri l’app una volta con la rete.'));
    return;
  }
  try {
    const saved = await store('readonly', s => s.get('key'));
    if (saved && saved.salt === box.salt) return app(await decrypt(saved.key, box));
  } catch { /* chiave assente o non più valida: si richiede la password */ }
  lockScreen(box);
}
start();
