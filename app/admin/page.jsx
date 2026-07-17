"use client";

import { createClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  Users
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

export default function AdminPage() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadRows();
  }, []);

  const stats = useMemo(() => {
    const total = rows.length;
    const review = rows.filter((row) => (row.tamper_status || "clear") === "review").length;
    return {
      total,
      review,
      clean: total - review
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows
      .filter((row) => status === "all" || (row.tamper_status || "clear") === status)
      .filter((row) => {
        if (!query) return true;
        return [
          row.reddit_username,
          row.college,
          row.branch,
          row.application_no_masked,
          row.generated_on,
          row.pdf_producer,
          ...normalizeFlags(row.tamper_flags)
        ].join(" ").toLowerCase().includes(query);
      });
  }, [rows, search, status]);

  async function loadRows() {
    setLoading(true);
    setError("");
    if (!supabase) {
      setRows(JSON.parse(localStorage.getItem("verified_students") || "[]"));
      setLoading(false);
      return;
    }

    const { data, error: loadError } = await supabase
      .from("verified_students_public")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10000);

    if (loadError) {
      setError(loadError.message);
      setRows([]);
    } else {
      setRows(data || []);
    }
    setLoading(false);
  }

  function exportCsv() {
    const header = ["reddit", "application", "college", "branch", "status", "flags", "producer", "pages", "generated"];
    const lines = filteredRows.map((row) => [
      row.reddit_username || "",
      row.application_no_masked || "",
      row.college || "",
      row.branch || "",
      row.tamper_status || "clear",
      normalizeFlags(row.tamper_flags).join("; "),
      row.pdf_producer || "",
      row.pdf_page_count || "",
      row.generated_on || ""
    ]);
    const csv = [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `josaa-review-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.assign("/admin/login");
  }

  return (
    <main className="shell admin-shell">
      <section className="admin-top">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>PDF review queue</h1>
        </div>
        <div className="admin-actions">
          <Link className="ghost-action" href="/">Verifier</Link>
          <button className="ghost-action" type="button" onClick={loadRows}>
            <RefreshCw />
            Refresh
          </button>
          <button className="primary-action export-button" type="button" onClick={exportCsv} disabled={!filteredRows.length}>
            <Download />
            Export CSV
          </button>
          <button className="ghost-action" type="button" onClick={logout}>Logout</button>
        </div>
      </section>

      <section className="stats-grid" aria-label="Review stats">
        <StatCard icon={<Users />} label="Total entries" value={stats.total} />
        <StatCard icon={<ShieldAlert />} label="Manual review" value={stats.review} tone="review" />
        <StatCard icon={<CheckCircle2 />} label="Clean" value={stats.clean} tone="clean" />
      </section>

      <section className="panel admin-panel">
        <div className="admin-filters">
          <label className="search-box">
            <Search />
            <input
              type="search"
              placeholder="Search Reddit, college, review reason"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select aria-label="Review status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="review">Manual review only</option>
            <option value="all">All statuses</option>
            <option value="clear">Clean only</option>
          </select>
        </div>

        {error && <div className="admin-error">{error}</div>}

        <div className="review-list">
          {loading ? (
            <div className="empty-cell">Loading review queue...</div>
          ) : filteredRows.length ? filteredRows.map((row) => (
            <article className="review-item" key={row.id || `${row.application_no_masked}-${row.reddit_username}`}>
              <div className="review-item-main">
                <span className={`review-mark ${(row.tamper_status || "clear") === "review" ? "review" : "clear"}`}>
                  {(row.tamper_status || "clear") === "review" ? <AlertTriangle /> : <CheckCircle2 />}
                  {(row.tamper_status || "clear") === "review" ? "Manual review" : "Clean"}
                </span>
                <h2>{row.college || "Unknown college"}</h2>
                <p>{row.branch || "Branch hidden or unavailable"}</p>
              </div>

              <dl className="admin-dl">
                <dt>Reddit</dt>
                <dd>{row.reddit_username || "Hidden"}</dd>
                <dt>Application</dt>
                <dd>{row.application_no_masked || "Masked"}</dd>
                <dt>Producer</dt>
                <dd>{row.pdf_producer || "Not available"}</dd>
                <dt>Pages</dt>
                <dd>{row.pdf_page_count || "Not available"}</dd>
                <dt>Generated</dt>
                <dd>{row.generated_on || "Not available"}</dd>
              </dl>

              <div className="flag-box">
                <strong>Review reason</strong>
                {normalizeFlags(row.tamper_flags).length ? (
                  <ul>
                    {normalizeFlags(row.tamper_flags).map((flag) => <li key={flag}>{flag}</li>)}
                  </ul>
                ) : (
                  <p>No suspicious PDF signals found.</p>
                )}
              </div>
            </article>
          )) : (
            <div className="empty-cell">No entries match this filter.</div>
          )}
        </div>
      </section>
    </main>
  );
}

function StatCard({ icon, label, value, tone = "" }) {
  return (
    <div className={`stat-card ${tone}`}>
      <span>{icon}</span>
      <div>
        <strong>{value}</strong>
        <small>{label}</small>
      </div>
    </div>
  );
}

function normalizeFlags(flags) {
  if (Array.isArray(flags)) return flags;
  if (typeof flags === "string") {
    try {
      const parsed = JSON.parse(flags);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return flags ? [flags] : [];
    }
  }
  return [];
}

function csvCell(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
