// Error reports and visit counts for /admin. Loaded first on every page, so it also catches errors in the other scripts.
// Nothing is stored on the visitor's device: no cookies, no ids. Details of who logged in or what was typed are never sent.
// <script src="health.js" data-track="off"> reports errors but doesn't count the visit (used on /admin).
(() => {
  const track = document.currentScript.dataset.track !== 'off';
  const page = location.pathname.replace(/\.html$/, '').replace(/\/(index)?$/, '') || '/';
  const send = (body) => {
    const s = JSON.stringify(body);
    try { if (document.visibilityState === 'hidden' && navigator.sendBeacon('/api/t', s)) return; } catch {}
    fetch('/api/t', { method: 'POST', body: s, keepalive: true }).catch(() => {});
  };

  // ---- errors
  let doing = 'opening the page', sent = 0;
  const seen = new Set();
  addEventListener('click', (e) => {   // which control, never its text: that could hold someone's name
    const t = e.target instanceof Element && e.target.closest('[id], button, a');
    if (t) doing = 'clicked ' + (t.id ? '#' + t.id : t.tagName.toLowerCase() + (t.className && typeof t.className === 'string' ? '.' + t.className.split(' ')[0] : ''));
  }, true);
  function calm() {
    if (document.getElementById('calm')) return;
    const d = document.createElement('div');
    d.id = 'calm'; d.setAttribute('role', 'status');
    d.textContent = 'Something went wrong loading this part. The rest of the page still works.';
    d.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:60;width:max-content;max-width:calc(100vw - 32px);padding:9px 15px;border-radius:12px;background:rgba(16,22,30,.94);border:1px solid rgba(255,255,255,.12);color:#d6dee6;font:13px/1.4 Inter,system-ui,sans-serif;text-align:center;pointer-events:none';
    (document.body || document.documentElement).append(d);
    setTimeout(() => d.remove(), 7000);
  }
  function report(err, what, quiet) {
    const message = String((err && err.message) || err || 'Unknown error'), stack = String((err && err.stack) || '');
    if (/extension:\/\//.test(stack) || message === 'Script error.' || /ResizeObserver loop/.test(message)) return;   // browser add-ons and noise
    if (!quiet) calm();
    const key = message + stack.slice(0, 200);
    if (seen.has(key) || sent >= 10) return;
    seen.add(key); sent++;
    send({ kind: 'error', message, stack, source: (err && err.source) || '', page, doing: what || doing });
  }
  addEventListener('error', (e) => {
    if (e.target instanceof Element) {   // a file that didn't load; pictures are left alone
      const url = e.target.src || e.target.href || '';
      if (/^(SCRIPT|LINK)$/.test(e.target.tagName) && url.startsWith(location.origin)) report({ message: 'File did not load: ' + new URL(url).pathname }, null, true);
      return;
    }
    report(e.error || { message: e.message, source: `${e.filename}:${e.lineno}` });
  }, true);
  addEventListener('unhandledrejection', (e) => report(e.reason));

  // ---- visits
  let events = [], visible = 0, since = document.visibilityState === 'visible' ? Date.now() : 0, ready = null, started = false, timer = 0;
  const visit = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  const flush = () => {
    if (!track || !started) return;
    const now = Date.now();
    if (since) { visible += now - since; since = document.visibilityState === 'visible' ? now : 0; }
    let ref = '';
    try { const h = new URL(document.referrer).host; if (h !== location.host) ref = h; } catch {}
    send({ kind: 'visit', visit, page, ref, seconds: Math.round(visible / 1000), ready, events });
    events = [];
  };
  const event = (n, d) => {
    if (!track || events.length >= 40) return;
    events.push({ n, d: d == null ? undefined : String(d) });
    if (n === 'map') ready = Math.round(performance.now());
    clearTimeout(timer); timer = setTimeout(flush, 1500);
  };
  addEventListener('load', () => setTimeout(() => { started = true; flush(); }, 1000));   // after the page is usable
  setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') since = Date.now(); else flush(); });
  addEventListener('click', (e) => {
    const a = e.target instanceof Element && e.target.closest('a[href]');
    if (!a) return;
    if (/^(tel|mailto):/.test(a.href)) event('out', a.protocol === 'tel:' ? 'Phone call' : 'Email');   // never the number
    else if (a.host && a.host !== location.host) event('out', a.host);
  }, true);

  window.siteHealth = { event, report };
})();
