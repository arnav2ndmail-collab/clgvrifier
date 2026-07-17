import { NextResponse } from "next/server";

const SESSION_COOKIE = "josaa_admin_session";
const SESSION_AGE_SECONDS = 60 * 60 * 8;

export async function POST(request) {
  const configuredUsername = process.env.ADMIN_USERNAME;
  const configuredPassword = process.env.ADMIN_PASSWORD;
  const secret = process.env.ADMIN_SESSION_SECRET;

  if (!configuredUsername || !configuredPassword || !secret) {
    return NextResponse.json({ error: "Admin login is not configured." }, { status: 503 });
  }

  const { username, password, next } = await request.json().catch(() => ({}));
  if (username !== configuredUsername || password !== configuredPassword) {
    return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  }

  const expiresAt = Date.now() + SESSION_AGE_SECONDS * 1000;
  const signature = await sign(`${username}.${expiresAt}`, secret);
  const token = `${username}.${expiresAt}.${signature}`;
  const response = NextResponse.json({ next: sanitizeNext(next) });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_AGE_SECONDS,
    path: "/admin"
  });
  return response;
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

function sanitizeNext(value) {
  return typeof value === "string" && value.startsWith("/admin") && !value.startsWith("/admin/login")
    ? value
    : "/admin";
}
