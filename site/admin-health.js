// The Site health tab on /admin. All numbers come from one database call, site_stats, which only admins may run.
// What is counted, and how it stays anonymous, is written at the top of supabase/migrations/20261222_site_health.sql.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = (n) => Number(n || 0).toLocaleString('en-IN');
const stamp = (t) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dur = (s) => (s < 60 ? `${s || 0} s` : `${Math.floor(s / 60)} min ${s % 60 ? (s % 60) + ' s' : ''}`.trim());
const day = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const pageName = (p) => ({ '/': 'Map', '/store': 'Store Open/Closed page', '/store-qr': 'Store QR codes' }[p] || p);
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;

function card(title, note) {
  const b = el('section', 'box');
  b.append(el('h2', null, title));
  if (note) b.append(el('p', 'hint', note));
  return b;
}
function table(heads, rows) {
  const wrap = el('div', 'scroll'), t = el('table'), hr = el('tr');
  for (const h of heads) hr.append(el('th', null, h));
  const thead = el('thead'), tbody = el('tbody');
  thead.append(hr);
  for (const r of rows) { const tr = el('tr'); for (const c of r) tr.append(el('td', null, c)); tbody.append(tr); }
  t.append(thead, tbody); wrap.append(t);
  return wrap;
}
// a list with a thin bar behind the numbers
function bars(title, rows, note) {
  const b = card(title, note);
  if (!rows || !rows.length) { b.append(el('p', 'hint', 'Nothing yet.')); return b; }
  const max = Math.max(...rows.map((r) => r.n), 1), ul = el('ul', 'bars');
  for (const r of rows) {
    const li = el('li'), top = el('div', 'bar-top'), track = el('div', 'bar-track'), fill = el('i');
    top.append(el('span', null, r.k), el('b', null, r.label || num(r.n)));
    fill.style.width = (r.n / max) * 100 + '%';
    track.append(fill); li.append(top, track); ul.append(li);
  }
  b.append(ul);
  return b;
}

function daysChart(days) {
  const b = card('Visitors per day', 'Last 30 days.');
  const max = Math.max(...days.map((d) => d.v)), top = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const plot = el('div', 'days'), tip = el('div', 'tip');
  tip.hidden = true;
  for (const k of [1, 0.5]) { const g = el('span', 'grid', num(top * k)); g.style.bottom = k * 100 + '%'; plot.append(g); }
  days.forEach((d, i) => {
    const c = el('button', 'day'), fill = el('i');
    c.type = 'button';
    c.setAttribute('aria-label', `${day(d.d)}: ${plural(d.v, 'visitor')}, ${plural(d.n, 'visit')}`);
    fill.style.height = d.v ? `max(3px, ${(d.v / top) * 100}%)` : '0';
    const show = () => {
      tip.replaceChildren(el('b', null, plural(d.v, 'visitor')), el('span', null, `${day(d.d)} · ${plural(d.n, 'visit')}`));
      tip.hidden = false;
      tip.style.left = `clamp(66px, ${((i + 0.5) / days.length) * 100}%, calc(100% - 66px))`;
    };
    c.addEventListener('mouseenter', show); c.addEventListener('focus', show); c.addEventListener('click', show);
    c.addEventListener('mouseleave', () => { tip.hidden = true; }); c.addEventListener('blur', () => { tip.hidden = true; });
    c.append(fill); plot.append(c);
  });
  plot.append(tip);
  const axis = el('div', 'axis');
  axis.append(el('span', null, day(days[0].d)), el('span', null, day(days[15].d)), el('span', null, 'Today'));
  const more = el('details');
  more.append(el('summary', null, 'Show as a table'), table(['Day', 'Visitors', 'Visits'], [...days].reverse().map((d) => [day(d.d), num(d.v), num(d.n)])));
  b.append(plot, axis, more);
  return b;
}

const STATUSES = ['New', 'Investigating', 'Fixed', "Won't fix"];
const openErrors = new Set();
function errorList(errors, sb, say) {
  const b = card('Errors', 'Seen in the last 7 days, plus older ones still marked New or Investigating. The same error is one row with a count.');
  if (!errors.length) { b.append(el('p', 'good', '✓ No errors.')); return b; }
  for (const e of errors) {
    const d = el('details', 'err'), s = el('summary'), done = e.status === 'Fixed' || e.status === "Won't fix";
    d.open = openErrors.has(e.id);
    d.addEventListener('toggle', () => { d.open ? openErrors.add(e.id) : openErrors.delete(e.id); });
    s.append(el('span', 'state' + (done ? ' done' : ''), e.status), el('span', 'err-msg', e.message), el('span', 'hint', `${plural(e.count, 'time')} · last ${stamp(e.last_seen)}`));
    const dl = el('dl');
    for (const [k, v] of [['Page', pageName(e.page)], ['File', e.source], ['What they were doing', e.doing], ['Browser', e.browser], ['Version of the site', e.release], ['First seen', stamp(e.first_seen)]]) if (v) dl.append(el('dt', null, k), el('dd', null, v));
    const row = el('div', 'row'), lab = el('label', null, 'Status'), sel = el('select'), nlab = el('label', 'grow', 'Note about the fix'), note = el('input'), save = el('button', 'btn ghost', 'Save');
    for (const o of STATUSES) { const op = el('option', null, o); op.selected = o === e.status; sel.append(op); }
    note.value = e.fix_note || ''; note.maxLength = 300; save.type = 'button';
    lab.append(sel); nlab.append(note);
    save.addEventListener('click', async () => {
      save.disabled = true;
      const { error } = await sb.rpc('set_error_status', { p_id: e.id, p_status: sel.value, p_note: note.value.trim() });
      save.disabled = false;
      say(error ? 'Could not save that. Try again.' : 'Saved.', !!error);
      if (!error) b.dispatchEvent(new Event('changed', { bubbles: true }));
    });
    row.append(lab, nlab, save);
    d.append(s, dl);
    if (e.stack) d.append(el('pre', null, e.stack));
    d.append(row);
    b.append(d);
  }
  return b;
}

export function setupHealth(root, sb) {
  const bar = el('div', 'row health-bar'), env = el('select'), refresh = el('button', 'btn ghost', 'Refresh'), msg = el('p', 'msg'), body = el('div', 'health');
  env.setAttribute('aria-label', 'Which site');
  for (const [v, t] of [['live', 'Live site'], ['dev', 'Test copies']]) { const o = el('option', null, t); o.value = v; env.append(o); }
  refresh.type = 'button'; msg.setAttribute('role', 'status');
  bar.append(env, refresh, msg);
  root.append(bar, body);
  const say = (t, bad) => { msg.textContent = t; msg.className = 'msg' + (bad ? ' err' : ''); };

  function draw(s) {
    const v = s.visitors, f = s.funnel, w = s.who, t = s.top;
    const stats = el('div', 'stats');
    const busiest = [...s.pages].sort((a, b) => b.today - a.today)[0];
    for (const [k, n, sub, cls] of [
      ['On the site now', num(s.now), 'active in the last minute or so'],
      ['Visitors today', num(v.today), plural(v.visits_today, 'visit')],
      ['Visitors, 7 days', num(v.week), `${num(s.returning_week)} came on more than one day`],
      ['Visitors, 30 days', num(v.month), plural(v.visits_month, 'visit')],
      ['Errors, 24 hours', num(s.errors_day), s.errors_day ? '⚠ listed below' : '✓ none', s.errors_day ? 'bad' : ''],
    ]) { const c = el('div', 'stat ' + (cls || '')); c.append(el('span', null, k), el('strong', null, n), el('small', null, sub)); stats.append(c); }

    const pages = card('Pages, 7 days', busiest && busiest.today ? `Busiest today: ${pageName(busiest.page)}, ${plural(busiest.today, 'visit')}.` : 'No visits yet today.');
    pages.append(s.pages.length ? table(['Page', 'Visits', 'Visitors', 'Typical time'], s.pages.map((p) => [pageName(p.page), num(p.week), num(p.visitors), dur(p.seconds)])) : el('p', 'hint', 'Nothing yet.'));
    if (s.ready_ms) pages.append(el('p', 'hint', `The map typically takes ${(s.ready_ms / 1000).toFixed(1)} s to open.`));

    const pct = (n) => `${num(n)}${f.visits ? ` · ${Math.round((n / f.visits) * 100)}%` : ''}`;
    const funnel = bars('How far people get, 7 days', f.visits ? [['Opened the page', f.visits], ['Map finished loading', f.map], ['Then opened a place', f.place], ['Then asked a question', f.ask], ['Then logged in', f.login]].map(([k, n]) => ({ k, n, label: pct(n) })) : [],
      f.visits ? `Counted in any order: ${num(f.any_place)} opened a place, ${num(f.any_ask)} asked, ${num(f.any_login)} logged in.` : '');

    const recent = card('Last 20 visits');
    recent.append(s.recent.length ? table(['When', 'Page', 'Stayed', 'Places opened', 'Asked?'], s.recent.map((r) => [stamp(r.started_at), pageName(r.page), dur(r.seconds), num(r.places), r.asked ? 'Yes' : 'No'])) : el('p', 'hint', 'Nothing yet.'));

    const two = el('div', 'two');
    two.append(pages, funnel, bars('Places opened most, 7 days', t.place), bars('Ask Me Anything, 7 days', t.ask), bars('Devices, 7 days', w.device), bars('Browsers, 7 days', w.browser),
      bars('Cities, 7 days', w.city, 'Rough: worked out from the internet connection, so it is often the provider’s city.'), bars('Came from, 7 days', w.referrer, 'Only when the other site says so. WhatsApp usually doesn’t.'), bars('Links tapped, 7 days', t.out));
    body.replaceChildren(stats, daysChart(s.days), errorList(s.errors, sb, say), two, recent,
      el('p', 'hint', 'Visitors are counted without cookies or names. People on the same wifi with the same browser count as one, so the real number is a little higher. This page is never counted.'));
  }
  async function load() {
    refresh.disabled = true;
    const { data, error } = await sb.rpc('site_stats', { p_env: env.value });
    refresh.disabled = false;
    if (error) { say('Could not load the numbers. Try again.', true); return; }
    draw(data);
    say('Updated ' + new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }));
  }
  refresh.addEventListener('click', load);
  env.addEventListener('change', load);
  body.addEventListener('changed', load);
  // keeps itself fresh while it's being looked at, but never redraws under someone typing a note or reading the chart
  setInterval(() => { if (document.visibilityState === 'visible' && root.offsetParent && !body.contains(document.activeElement)) load(); }, 30000);
  return load();
}
