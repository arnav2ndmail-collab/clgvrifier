import { NextResponse } from "next/server";

export function middleware(request) {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    return new NextResponse("Admin login is not configured.", { status: 503 });
  }

  const authHeader = request.headers.get("authorization") || "";
  const [scheme, encoded] = authHeader.split(" ");

  if (scheme === "Basic" && encoded) {
    const [givenUser, givenPass] = atob(encoded).split(":");
    if (givenUser === username && givenPass === password) {
      return NextResponse.next();
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="JoSAA verifier admin"'
    }
  });
}

export const config = {
  matcher: ["/admin/:path*"]
};
