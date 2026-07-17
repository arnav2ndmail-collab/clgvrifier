import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const SESSION_COOKIE = "josaa_admin_session";

export async function POST(request) {
  const authError = await requireAdmin(request);
  if (authError) return authError;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Admin approve is not configured." }, { status: 503 });
  }

  const { id } = await request.json().catch(() => ({}));
  if (!id) return NextResponse.json({ error: "Missing entry id." }, { status: 400 });

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false }
  });
  const { error } = await supabase
    .from("verified_students")
    .update({ tamper_status: "clear", tamper_flags: [] })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

async function requireAdmin(request) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = request.cookies.get(SESSION_COOKIE)?.value || "";
  if (!secret || !token || !await isValidSession(token, secret)) {
    return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  }
  return null;
}

async function isValidSession(token, secret) {
  const [username, expiresAt, signature] = token.split(".");
  if (!username || !expiresAt || !signature) return false;
  if (Number(expiresAt) < Date.now()) return false;
  const expected = await sign(`${username}.${expiresAt}`, secret);
  return signature === expected;
}

async function sign(value, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
