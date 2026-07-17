import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const SESSION_COOKIE = "josaa_admin_session";

export async function POST(request) {
  const authError = await requireAdmin(request);
  if (authError) return authError;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Manual admin add is not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const applicationNo = String(body.applicationNo || "").trim();
  const college = String(body.college || "").trim();
  const branch = String(body.branch || "").trim();
  let reddit = "";
  try {
    reddit = normalizeReddit(String(body.redditUsername || ""));
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (!isValidApplicationNumber(applicationNo)) {
    return NextResponse.json({ error: "Enter an application number, or use 0 if unknown." }, { status: 400 });
  }
  if (!college || !branch) {
    return NextResponse.json({ error: "College and branch are required." }, { status: 400 });
  }
  if (body.rankUsed && Number(body.rankUsed) < 0) {
    return NextResponse.json({ error: "Rank used must be 0 or higher." }, { status: 400 });
  }

  const internalApplicationNo = applicationNo === "0" ? `0-${crypto.randomUUID()}` : applicationNo;
  const manualKey = `manual:${internalApplicationNo}:${college}:${branch}`;
  const record = {
    application_no: internalApplicationNo,
    application_no_masked: maskApplication(applicationNo),
    reddit_username: reddit || null,
    reddit_username_norm: reddit ? reddit.toLowerCase() : null,
    candidate_name: "Manual admin entry",
    college,
    branch,
    show_branch: body.showBranch !== "false",
    round_no: body.roundNo !== "" && body.roundNo != null ? Number(body.roundNo) : null,
    rank_used: body.rankUsed !== "" && body.rankUsed != null ? Number(body.rankUsed) : null,
    category: "Manual admin entry",
    quota: "Manual admin entry",
    generated_on: "Manual admin entry",
    pdf_fingerprint: await sha256(`${manualKey}:text`),
    pdf_file_hash: await sha256(`${manualKey}:file`),
    pdf_page_count: null,
    pdf_producer: "Manual admin entry",
    tamper_status: "review",
    tamper_flags: ["Manually added by admin without PDF upload."]
  };

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false }
  });
  const { error } = await supabase.from("verified_students").insert(record);
  if (!error) return NextResponse.json({ ok: true });
  if (error.code === "23505") {
    return NextResponse.json({ error: "This application number, PDF, or Reddit username is already present." }, { status: 409 });
  }
  return NextResponse.json({ error: error.message }, { status: 500 });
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
  return base64Url(signature);
}

async function sha256(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64Url(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function normalizeReddit(value) {
  const cleaned = value.trim().replace(/^u\//i, "");
  if (!cleaned) return "";
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(cleaned)) {
    throw new Error("Reddit username must be 3-20 characters with letters, numbers, underscore, or hyphen.");
  }
  return `u/${cleaned}`;
}

function maskApplication(value) {
  if (value === "0") return "0";
  return `${value.slice(0, 4)}${"*".repeat(Math.max(0, value.length - 8))}${value.slice(-4)}`;
}

function isValidApplicationNumber(value) {
  return value === "0" || /^\d{8,}$/.test(value);
}
