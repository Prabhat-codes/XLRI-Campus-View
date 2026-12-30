// Takes visit counts and error reports from the site's pages (site/health.js) and passes them to Supabase.
// It runs on Vercel only because Vercel knows the visitor's rough city; the IP is hashed in the database and never stored.
// No secret is needed: the two database functions it calls can only add rows (see supabase/migrations/20261222_site_health.sql).
const URL_ = 'https://wabwirmejlvqorsjzokv.supabase.co';
const KEY = 'sb_publishable_22Rk7EVml531j6SPcZ6T1A_k8ijAoMz';   // public by design, same as site/supa.js

const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|whatsapp|preview|monitor|curl|python|node/i;
export const device = (ua) => (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'Phone' : 'Computer');
export function browser(ua) {
  for (const [name, re] of [['Instagram', /Instagram/], ['Edge', /Edg(?:A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/]]) {
    const m = ua.match(re);
    if (m) return { name, version: m[1] || '' };
  }
  return { name: 'Other', version: '' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const h = req.headers, ua = String(h['user-agent'] || '');
  try {
    // only our own pages, only people
    if (!h.origin || new URL(h.origin).host !== h.host || BOTS.test(ua)) return res.status(204).end();
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    if (raw.length > 20000) return res.status(413).end();
    const p = JSON.parse(raw), b = browser(ua);
    const env = process.env.VERCEL_ENV === 'production' ? 'live' : 'dev', release = (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7);
    let city = '';
    try { city = decodeURIComponent(h['x-vercel-ip-city'] || ''); } catch {}
    const [fn, args] = p.kind === 'error'
      ? ['report_error', { p, p_browser: `${b.name} ${b.version} · ${device(ua)}`, p_env: env, p_release: release }]
      : ['track_visit', { p, p_ip: String(h['x-real-ip'] || h['x-forwarded-for'] || '').split(',')[0].trim(), p_ua: ua, p_city: city, p_country: h['x-vercel-ip-country'] || '', p_device: device(ua), p_browser: b.name, p_env: env, p_release: release }];
    const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', 'Content-Profile': 'campus_view' }, body: JSON.stringify(args), signal: AbortSignal.timeout(6000) });
    if (!r.ok) console.error(fn, r.status, (await r.text()).slice(0, 300));
    return res.status(r.ok ? 204 : 502).end();
  } catch (err) {
    console.error('t', err.message);
    return res.status(400).end();
  }
}
