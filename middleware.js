import { NextResponse } from "next/server";

const SESSION_COOKIE = "josaa_admin_session";

export async function middleware(request) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const loginUrl = new URL("/admin/login", request.url);

  if (!secret) {
    loginUrl.searchParams.set("error", "Admin session secret is not configured.");
    return NextResponse.redirect(loginUrl);
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value || "";
  if (token && await isValidSession(token, secret)) {
    return NextResponse.next();
  }

  loginUrl.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(loginUrl);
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

export const config = {
  matcher: ["/admin((?!/login).*)", "/api/admin/delete", "/api/admin/manual", "/api/admin/approve"]
};
