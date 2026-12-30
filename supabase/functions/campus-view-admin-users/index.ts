// Admin API for the XLRI campus map: logins (who may see phone numbers) and store passwords.
//
// Two ways in:
//   1. admin.html: signed in with an account whose app_metadata.role is "admin" (Authorization: Bearer <session token>)
//   2. scripts:    header  x-admin-key: <key>   (only a SHA-256 hash of each key is stored, in campus_view.admin_api_keys)
//
// Logins are Supabase Auth users with a made-up email "<username>@users.xlri-map.app" (never emailed).
// app_metadata.member = true is what lets them read the phone numbers (policy on public.campus_private).
//
// POST https://<project>.supabase.co/functions/v1/admin-users   body: {"action": ..., ...}
//   list                                   -> {users: [{id, user, name, admin, created, lastSignIn}]}
//   add   users: [{username, name?, password?}]   or   lines: "username, name\n..."
//                                          -> {created: [{user, pw}], skipped: [...], failed: [...]}
//   reset id | username, password?         -> {pw}
//   remove id | username                   -> {}
//   stores                                 -> {stores: [{name, has_password, is_open, updated_at}]}
//   store-password store, password?        -> {pw}
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const DOMAIN = "users.xlri-map.app";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function newPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes (l/1, o/0)
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}
const cleanUser = (u: unknown) => String(u ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "use POST" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "campus_view" }, auth: { persistSession: false } });

  // --- who is calling: an API key, or a signed-in admin
  let callerId: string | null = null;
  const key = req.headers.get("x-admin-key");
  if (key) {
    const { data } = await admin.from("admin_api_keys").select("id").eq("key_hash", await sha256(key)).maybeSingle();
    if (!data) return json({ ok: false, error: "admin" }, 403);
  } else {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const { data: who } = token ? await admin.auth.getUser(token) : { data: null };
    if (!who?.user || who.user.app_metadata?.role !== "admin" || !who.user.email?.endsWith("@" + DOMAIN)) return json({ ok: false, error: "admin" }, 403);
    callerId = who.user.id;
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action;

  async function allUsers() {
    const out = [];
    for (let page = 1; page < 200; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      out.push(...data.users.filter((u: any) => u.email?.endsWith("@" + DOMAIN)));   // only this site\'s logins: the project is shared
      if (data.users.length < 1000) break;
    }
    return out;
  }
  const view = (u: any) => ({
    id: u.id,
    user: u.email?.endsWith("@" + DOMAIN) ? u.email.slice(0, -DOMAIN.length - 1) : u.email,
    name: u.user_metadata?.name || "",
    admin: u.app_metadata?.role === "admin",
    created: u.created_at,
    lastSignIn: u.last_sign_in_at,
  });
  async function findId(b: any) {
    if (b.id) return (await allUsers()).find((u) => u.id === String(b.id))?.id || null;   // ids from other sites are refused
    const email = `${cleanUser(b.username)}@${DOMAIN}`;
    return (await allUsers()).find((u) => u.email === email)?.id || null;
  }

  try {
    if (action === "list") return json({ ok: true, users: (await allUsers()).map(view) });

    if (action === "add") {
      const wanted: { username: string; name?: string; password?: string }[] = Array.isArray(body.users)
        ? body.users
        : String(body.lines || "").split(/\r?\n/).map((line) => { const [u, ...rest] = line.split(","); return { username: u, name: rest.join(",").trim() }; });
      const have = new Set((await allUsers()).map((u) => u.email));
      const created = [], skipped = [], failed = [];
      for (const w of wanted.slice(0, 2000)) {
        const user = cleanUser(w.username);
        if (!user) continue;
        const email = `${user}@${DOMAIN}`;
        if (have.has(email)) { skipped.push(user); continue; }
        const pw = w.password && String(w.password).length >= 6 ? String(w.password) : newPassword();
        const { error } = await admin.auth.admin.createUser({
          email, password: pw, email_confirm: true,
          user_metadata: { name: String(w.name || "").trim() },
          app_metadata: { member: true },
        });
        if (error) failed.push(`${user} (${error.message})`);
        else { have.add(email); created.push({ user, pw }); }
      }
      return json({ ok: true, created, skipped, failed });
    }

    if (action === "reset" || action === "remove") {
      const id = await findId(body);
      if (!id) return json({ ok: false, error: "no such user" }, 404);
      if (id === callerId) return json({ ok: false, error: "not on your own account" }, 400);
      const target = (await admin.auth.admin.getUserById(id)).data.user;
      if (target?.app_metadata?.role === "admin") return json({ ok: false, error: "admins are changed in Supabase directly" }, 400);
      if (action === "remove") {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) throw error;
        return json({ ok: true });
      }
      const pw = body.password && String(body.password).length >= 6 ? String(body.password) : newPassword();
      const { error } = await admin.auth.admin.updateUserById(id, { password: pw });
      if (error) throw error;
      return json({ ok: true, pw });
    }

    if (action === "stores") {
      const { data, error } = await admin.rpc("admin_store_list");
      if (error) throw error;
      return json({ ok: true, stores: data });
    }
    if (action === "store-password") {
      const pw = body.password && String(body.password).length >= 4 ? String(body.password) : newPassword();
      const { data, error } = await admin.rpc("admin_set_store_pw", { p_store: String(body.store || ""), p_pw: pw });
      if (error) throw error;
      if (!data) return json({ ok: false, error: "no such store" }, 404);
      return json({ ok: true, pw });
    }
    return json({ ok: false, error: "unknown action" }, 400);
  } catch (err) {
    return json({ ok: false, error: String((err as Error).message || err) }, 500);
  }
});
