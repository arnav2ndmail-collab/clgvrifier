"use client";

import { LockKeyhole } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<LoginShellFallback />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(searchParams.get("error") || "");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        password,
        next: searchParams.get("next") || "/admin"
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error || "Login failed.");
      setBusy(false);
      return;
    }

    window.location.assign(data.next || "/admin");
  }

  return (
    <main className="login-shell">
      <section className="login-card panel">
        <span className="login-icon"><LockKeyhole /></span>
        <p className="eyebrow">Admin</p>
        <h1>Sign in</h1>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <div className="admin-error">{error}</div>}
          <button className="primary-action" type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}

function LoginShellFallback() {
  return (
    <main className="login-shell">
      <section className="login-card panel">
        <span className="login-icon"><LockKeyhole /></span>
        <p className="eyebrow">Admin</p>
        <h1>Sign in</h1>
      </section>
    </main>
  );
}
