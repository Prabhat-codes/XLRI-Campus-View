// Supabase project that holds the logins and the phone numbers: the shared Portfolio project (ref wabwirmejlvqorsjzokv), schema campus_view (moved 30 Dec 2026).
// The publishable key is meant to be public: what a signed-in account may read is decided by
// row-level security on the database, not by this file.
export const SUPABASE_URL = 'https://wabwirmejlvqorsjzokv.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_22Rk7EVml531j6SPcZ6T1A_k8ijAoMz';
export const USER_DOMAIN = 'users.xlri-map.app';   // usernames become <username>@users.xlri-map.app
export const DB_SCHEMA = 'campus_view';   // this site's tables and functions live in their own schema of the shared project
const SESSION_KEY = 'sb-wabwirmejlvqorsjzokv-auth-token';

let client = null;
// loaded on demand, so visitors who never log in don't download the library
export async function supa() {
  if (!client) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    client = createClient(SUPABASE_URL, SUPABASE_KEY, { db: { schema: DB_SCHEMA }, auth: { persistSession: true, autoRefreshToken: true } });
  }
  return client;
}
export const hasSession = () => { try { return !!localStorage.getItem(SESSION_KEY); } catch { return false; } };
export const toEmail = (u) => (u.includes('@') ? u.trim() : `${u.trim().toLowerCase()}@${USER_DOMAIN}`);

// plain REST calls for the small public jobs (question log, feedback, store status), so they need no library
export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', 'Accept-Profile': DB_SCHEMA, 'Content-Profile': DB_SCHEMA, ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || String(r.status));
  return r.status === 204 ? null : r.json();
}
