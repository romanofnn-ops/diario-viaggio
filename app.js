'use strict';
// Schermata della password. La pagina del design è cifrata: viene aperta solo dopo lo sblocco.
(() => {
  const root = document.getElementById('app');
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
    return new TextDecoder().decode(plain);
  }

  // Usata dal tasto BLOCCA del design: dimentica la chiave e torna alla password.
  window.bloccaApp = async () => {
    if (!confirm('Bloccare l’app? Per riaprirla servirà la password.')) return;
    await store('readwrite', s => s.delete('key')).catch(() => {});
    location.reload();
  };

  function show(html) {
    document.open();
    document.write(html);
    document.close();
  }

  function lockScreen(box) {
    root.innerHTML = '<form class="lock"><h1>Viaggio in India</h1><p>Inserisci la password di famiglia.</p>' +
      '<input id="pw" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Password" placeholder="Password">' +
      '<label class="show"><input id="see" type="checkbox"> Mostra la password</label>' +
      '<button type="submit">Apri</button><p class="error" role="alert"></p></form>';
    const form = root.querySelector('form');
    const input = form.querySelector('#pw');
    const button = form.querySelector('button');
    const error = form.querySelector('.error');
    form.querySelector('#see').addEventListener('change', e => { input.type = e.target.checked ? 'text' : 'password'; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      button.disabled = true;
      error.textContent = '';
      let key, html;
      try {
        key = await deriveKey(input.value.normalize('NFC').trim(), box);
        html = await decrypt(key, box);
      } catch {
        error.textContent = 'Password errata.';
        button.disabled = false;
        return;
      }
      await store('readwrite', s => s.put({ key, salt: box.salt }, 'key')).catch(() => {});
      show(html);
    });
  }

  async function start() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    let box;
    try {
      box = await (await fetch('dati.enc.json')).json();
    } catch {
      root.textContent = 'Dati non disponibili: apri l’app una volta con la rete.';
      return;
    }
    try {
      const saved = await store('readonly', s => s.get('key'));
      if (saved && saved.salt === box.salt) return show(await decrypt(saved.key, box));
    } catch { /* chiave assente o non più valida: si richiede la password */ }
    lockScreen(box);
  }
  start();
})();
