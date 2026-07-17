"use client";

import { createClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Download,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;
const ADMIN_PAGE_SIZE = 20;

export default function AdminPage() {
  const [rows, setRows] = useState([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualForm, setManualForm] = useState(defaultManualForm());
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [producerFilter, setProducerFilter] = useState("all");
  const [page, setPage] = useState(1);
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
        if (producerFilter === "all") return true;
        if (producerFilter === "itextsharp") return isITextSharpProducer(row.pdf_producer);
        if (producerFilter === "non-itextsharp") return row.pdf_producer && !isITextSharpProducer(row.pdf_producer);
        if (producerFilter === "missing") return !row.pdf_producer;
        return true;
      })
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
  }, [rows, search, status, producerFilter]);

  const pages = Math.max(1, Math.ceil(filteredRows.length / ADMIN_PAGE_SIZE));
  const visibleRows = filteredRows.slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, status, producerFilter]);

  useEffect(() => {
    setPage((current) => Math.min(current, pages));
  }, [pages]);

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
      row.pdf_producer || "not captured",
      row.pdf_page_count || "not captured",
      row.generated_on || "not captured"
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

  async function deleteEntry(row) {
    const label = row.reddit_username || row.application_no_masked || "this entry";
    if (!window.confirm(`Delete ${label} from the verified list?`)) return;

    if (!supabase) {
      const nextRows = rows.filter((item) => item.id !== row.id);
      localStorage.setItem("verified_students", JSON.stringify(nextRows));
      setRows(nextRows);
      return;
    }

    const response = await fetch("/api/admin/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id })
    });
    const data = await readApiResponse(response);
    if (!response.ok) {
      setError(data.error || "Could not delete this entry.");
      return;
    }
    setRows((current) => current.filter((item) => item.id !== row.id));
  }

  async function approveEntry(row) {
    const label = row.reddit_username || row.application_no_masked || "this entry";
    if (!window.confirm(`Approve ${label} and mark it clean?`)) return;

    if (!supabase) {
      const nextRows = rows.map((item) => item.id === row.id
        ? { ...item, tamper_status: "clear", tamper_flags: [] }
        : item
      );
      localStorage.setItem("verified_students", JSON.stringify(nextRows));
      setRows(nextRows);
      return;
    }

    const response = await fetch("/api/admin/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id })
    });
    const data = await readApiResponse(response);
    if (!response.ok) {
      setError(data.error || "Could not approve this entry.");
      return;
    }
    setRows((current) => current.map((item) => item.id === row.id
      ? { ...item, tamper_status: "clear", tamper_flags: [] }
      : item
    ));
  }

  async function addManualEntry(event) {
    event.preventDefault();
    setManualSaving(true);
    setError("");

    try {
      if (!supabase) {
        const record = manualRecordForLocal(manualForm);
        const duplicate = rows.some((row) =>
          (record.application_no_masked !== "0" && row.application_no_masked === record.application_no_masked) ||
          (record.reddit_username && row.reddit_username?.toLowerCase() === record.reddit_username.toLowerCase())
        );
        if (duplicate) throw new Error("This application number or Reddit username is already present.");
        const nextRows = [record, ...rows];
        localStorage.setItem("verified_students", JSON.stringify(nextRows));
        setRows(nextRows);
      } else {
        const response = await fetch("/api/admin/manual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(manualForm)
        });
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error || "Could not add manual entry.");
        await loadRows();
      }
      setManualForm(defaultManualForm());
      setManualOpen(false);
    } catch (manualError) {
      setError(manualError.message || "Could not add manual entry.");
    } finally {
      setManualSaving(false);
    }
  }

  function updateManualField(field, value) {
    setManualForm((current) => ({ ...current, [field]: value }));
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

      <section className="panel manual-panel">
        <div className="manual-head">
          <div>
            <p className="eyebrow">Manual entry</p>
            <h2>Add student without PDF</h2>
          </div>
          <button className="ghost-action" type="button" onClick={() => setManualOpen((open) => !open)}>
            <PlusCircle />
            {manualOpen ? "Close" : "Add manually"}
          </button>
        </div>
        {manualOpen && (
          <form className="manual-form" onSubmit={addManualEntry}>
            <label>
              <span>Application number</span>
              <input
                value={manualForm.applicationNo}
                onChange={(event) => updateManualField("applicationNo", event.target.value)}
                placeholder="Use 0 if unknown"
                required
              />
            </label>
            <label>
              <span>Reddit username</span>
              <input
                value={manualForm.redditUsername}
                onChange={(event) => updateManualField("redditUsername", event.target.value)}
                placeholder="u/username"
              />
            </label>
            <label>
              <span>College</span>
              <input
                value={manualForm.college}
                onChange={(event) => updateManualField("college", event.target.value)}
                placeholder="College name"
                required
              />
            </label>
            <label>
              <span>Branch</span>
              <input
                value={manualForm.branch}
                onChange={(event) => updateManualField("branch", event.target.value)}
                placeholder="Branch name"
                required
              />
            </label>
            <label>
              <span>Round</span>
              <input
                type="number"
                min="1"
                value={manualForm.roundNo}
                onChange={(event) => updateManualField("roundNo", event.target.value)}
                placeholder="5"
              />
            </label>
            <label>
              <span>Rank used</span>
              <input
                type="number"
                min="0"
                value={manualForm.rankUsed}
                onChange={(event) => updateManualField("rankUsed", event.target.value)}
                placeholder="Use 0 if unknown"
              />
            </label>
            <label>
              <span>Show branch publicly</span>
              <select value={manualForm.showBranch} onChange={(event) => updateManualField("showBranch", event.target.value)}>
                <option value="true">Yes, show branch</option>
                <option value="false">No, hide branch</option>
              </select>
            </label>
            <button className="primary-action" type="submit" disabled={manualSaving}>
              {manualSaving ? "Adding..." : "Add manual entry"}
            </button>
          </form>
        )}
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
          <select aria-label="Producer filter" value={producerFilter} onChange={(event) => setProducerFilter(event.target.value)}>
            <option value="all">All producers</option>
            <option value="non-itextsharp">Non-iTextSharp only</option>
            <option value="itextsharp">iTextSharp only</option>
            <option value="missing">Missing producer</option>
          </select>
        </div>

        {error && <div className="admin-error">{error}</div>}

        <div className="review-list">
          {loading ? (
            <div className="empty-cell">Loading review queue...</div>
          ) : visibleRows.length ? visibleRows.map((row) => (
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
                <dd>{metadataValue(row.pdf_producer)}</dd>
                <dt>Pages</dt>
                <dd>{metadataValue(row.pdf_page_count)}</dd>
                <dt>Generated</dt>
                <dd>{metadataValue(row.generated_on)}</dd>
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
                {(row.tamper_status || "clear") === "review" && (
                  <button className="approve-action" type="button" onClick={() => approveEntry(row)}>
                    <CheckCircle2 />
                    Approve entry
                  </button>
                )}
                <button className="danger-action" type="button" onClick={() => deleteEntry(row)}>
                  <Trash2 />
                  Delete entry
                </button>
              </div>
            </article>
          )) : (
            <div className="empty-cell">No entries match this filter.</div>
          )}
        </div>
        <div className="pager">
          <button className="icon-button" type="button" title="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </button>
          <span>Page {page} of {pages} ({filteredRows.length})</span>
          <button className="icon-button" type="button" title="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            <ChevronRight />
          </button>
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

function metadataValue(value) {
  return value || "Not captured. Re-upload after schema update.";
}

function isITextSharpProducer(value) {
  return /iTextSharp/i.test(String(value || ""));
}

function defaultManualForm() {
  return {
    applicationNo: "",
    redditUsername: "",
    college: "",
    branch: "",
    roundNo: "5",
    rankUsed: "0",
    showBranch: "true"
  };
}

function manualRecordForLocal(form) {
  const applicationNo = form.applicationNo.trim();
  const reddit = normalizeReddit(form.redditUsername);
  const internalId = applicationNo === "0" ? `0-${crypto.randomUUID()}` : applicationNo;
  return {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    application_no_masked: maskApplication(applicationNo),
    application_no: internalId,
    reddit_username: reddit || null,
    college: form.college.trim(),
    branch: form.showBranch === "true" ? form.branch.trim() : null,
    show_branch: form.showBranch === "true",
    round_no: form.roundNo ? Number(form.roundNo) : null,
    rank_used: form.rankUsed ? Number(form.rankUsed) : null,
    generated_on: "Manual admin entry",
    pdf_page_count: null,
    pdf_producer: "Manual admin entry",
    tamper_status: "review",
    tamper_flags: ["Manually added by admin without PDF upload."]
  };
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
  return `${value.slice(0, 4)}${"*".repeat(Math.max(0, value.length - 8))}${value.slice(-4)}`;
}

function csvCell(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

async function readApiResponse(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { error: text || response.statusText };
  }
}
