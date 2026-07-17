"use client";

import { createClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  FileCheck2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  X
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const PAGE_SIZE = 25;
const REQUIRED_PHRASES = [
  "Joint Seat Allocation Authority 2026",
  "Initial Seat Allotment Intimation Slip",
  "Personal Details",
  "Allotment Details",
  "Document verification status: Completed"
];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

export default function HomePage() {
  const [file, setFile] = useState(null);
  const [redditUsername, setRedditUsername] = useState("");
  const [showBranch, setShowBranch] = useState("true");
  const [result, setResult] = useState(null);
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    loadRows();
  }, []);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const statusFiltered = reviewFilter === "all"
      ? [...rows]
      : rows.filter((row) => (row.tamper_status || "clear") === reviewFilter);
    const selected = query
      ? statusFiltered.filter((row) => [row.reddit_username, row.college, visibleBranch(row), reviewText(row)].join(" ").toLowerCase().includes(query))
      : statusFiltered;

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    selected.sort((a, b) => {
      if (sort === "college") return collator.compare(a.college || "", b.college || "");
      if (sort === "branch") return collator.compare(visibleBranch(a), visibleBranch(b));
      if (sort === "reddit") return collator.compare(a.reddit_username || "", b.reddit_username || "");
      if (sort === "rank") return (a.rank_used || 9999999) - (b.rank_used || 9999999);
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
    return selected;
  }, [rows, search, sort, reviewFilter]);

  const pages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const visibleRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function loadRows() {
    if (supabase) {
      const { data, error } = await supabase
        .from("verified_students_public")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10000);
      if (error) {
        setResult({ type: "error", message: error.message });
        setRows([]);
      } else {
        setRows(data || []);
      }
    } else {
      setRows(JSON.parse(localStorage.getItem("verified_students") || "[]"));
    }
    setPage(1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) {
      setResult({ type: "error", message: "Upload a PDF first." });
      return;
    }

    setBusy(true);
    try {
      const inspected = await inspectPdf(file);
      const parsed = parseSlip(inspected.text);
      const tamper = assessTamperRisk(parsed, inspected, file);
      const reddit = normalizeReddit(redditUsername);
      const record = {
        application_no: parsed.applicationNo,
        application_no_masked: maskApplication(parsed.applicationNo),
        reddit_username: reddit || null,
        reddit_username_norm: reddit ? reddit.toLowerCase() : null,
        candidate_name: parsed.candidateName,
        college: parsed.institute,
        branch: parsed.program,
        show_branch: showBranch === "true",
        round_no: parsed.roundNo,
        rank_used: parsed.rankUsed,
        category: parsed.category,
        quota: parsed.quota,
        generated_on: parsed.generatedOn,
        pdf_fingerprint: await sha256(inspected.text),
        pdf_file_hash: inspected.fileHash,
        pdf_page_count: inspected.pageCount,
        pdf_producer: inspected.metadata.Producer || "",
        tamper_status: tamper.status,
        tamper_flags: tamper.flags
      };

      await saveRecord(record);
      setResult({
        type: tamper.status === "review" ? "warning" : "success",
        message: tamper.status === "review"
          ? "Saved, but this PDF has signals that should be manually reviewed."
          : "Verified and saved.",
        record
      });
      setFile(null);
      setRedditUsername("");
      setShowBranch("true");
      await loadRows();
    } catch (error) {
      setResult({ type: "error", message: error.message || "Could not verify this PDF." });
    } finally {
      setBusy(false);
    }
  }

  async function saveRecord(record) {
    if (!supabase) return saveLocal(record);
    const { error } = await supabase.from("verified_students").insert(record);
    if (!error) return;
    if (error.code === "23505") {
      throw new Error("This application number, PDF, or Reddit username is already verified.");
    }
    throw new Error(error.message);
  }

  function saveLocal(record) {
    const localRows = JSON.parse(localStorage.getItem("verified_students") || "[]");
    const duplicate = localRows.some((row) =>
      row.application_no === record.application_no ||
      row.pdf_file_hash === record.pdf_file_hash ||
      (record.reddit_username_norm && row.reddit_username_norm === record.reddit_username_norm)
    );
    if (duplicate) throw new Error("This application number, PDF, or Reddit username is already verified.");
    const nextRows = [{ ...record, id: crypto.randomUUID(), created_at: new Date().toISOString() }, ...localRows];
    localStorage.setItem("verified_students", JSON.stringify(nextRows));
  }

  function updateFileList(files) {
    const [nextFile] = Array.from(files || []);
    if (nextFile) setFile(nextFile);
  }

  return (
    <main className="shell">
      <section className="workspace">
        <aside className="panel verifier-panel" aria-label="PDF verifier">
          <div className="brand-row">
            <div>
              <p className="eyebrow">JoSAA 2026</p>
              <h1>Seat letter verifier</h1>
            </div>
            <span className={`status-pill ${supabase ? "ok" : "warn"}`}>
              {supabase ? "Supabase connected" : "Local preview mode"}
            </span>
          </div>

          <div className="privacy-note">
            <strong>Privacy first</strong>
            <span>
              Your PDF is checked in your browser and is not uploaded. The full application number is masked; admins only see the masked number, Reddit name, college, branch if you allow it, and PDF check signals.
            </span>
          </div>

          <form className="verify-form" onSubmit={handleSubmit}>
            <label
              className={`drop-zone ${dragging ? "drag-over" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault();
                setDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                updateFileList(event.dataTransfer.files);
              }}
            >
              <span className="drop-icon"><FileCheck2 /></span>
              <span>
                <strong>{file ? file.name : "Upload Round 5 seat allotment letter"}</strong>
                <small>Use the JoSAA Initial Seat Allotment Intimation Slip PDF</small>
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(event) => updateFileList(event.target.files)}
              />
            </label>

            <div className="field-grid">
              <label>
                <span>Reddit username</span>
                <input
                  type="text"
                  maxLength={32}
                  placeholder="u/username"
                  autoComplete="off"
                  value={redditUsername}
                  onChange={(event) => setRedditUsername(event.target.value)}
                />
              </label>
              <label>
                <span>Show branch publicly</span>
                <select value={showBranch} onChange={(event) => setShowBranch(event.target.value)}>
                  <option value="true">Yes, show branch</option>
                  <option value="false">No, hide branch</option>
                </select>
              </label>
            </div>

            <button className="primary-action" type="submit" disabled={busy}>
              {busy ? <Loader2 /> : <ShieldCheck />}
              {busy ? "Verifying..." : "Verify and save"}
            </button>
          </form>

          {result && (
            <div className="result-card">
              <div className="result-head">
                <span className={`result-badge ${result.type}`}>
                  {result.type === "success" ? "Verified" : "Needs attention"}
                </span>
                <button className="icon-button" type="button" title="Clear result" onClick={() => setResult(null)}>
                  <X />
                </button>
              </div>
              <dl>
                {Object.entries(resultDetails(result)).map(([key, value]) => (
                  <FragmentRow label={key} value={value} key={key} />
                ))}
              </dl>
            </div>
          )}
        </aside>

        <section className="panel list-panel" aria-label="Verified student list">
          <div className="list-header">
            <div>
              <p className="eyebrow">Verified directory</p>
              <h2>Students</h2>
            </div>
            <div className="admin-actions">
              <Link className="ghost-action" href="/admin">Admin</Link>
              <button className="ghost-action" type="button" onClick={loadRows}>
                <RefreshCw />
                Refresh
              </button>
            </div>
          </div>

          <div className="filters">
            <label className="search-box">
              <Search />
              <input
                type="search"
                placeholder="Search Reddit, college, branch"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <select
              aria-label="Sort students"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(1);
              }}
            >
              <option value="newest">Newest first</option>
              <option value="college">College A-Z</option>
              <option value="branch">Branch A-Z</option>
              <option value="reddit">Reddit A-Z</option>
              <option value="rank">Best rank used</option>
            </select>
            <select
              aria-label="Review status"
              value={reviewFilter}
              onChange={(event) => {
                setReviewFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="clear">Clean only</option>
              <option value="review">Manual review only</option>
            </select>
          </div>

          <div className="student-list">
            {visibleRows.length ? visibleRows.map((row) => (
              <article className="student-row" key={row.id || `${row.application_no_masked}-${row.reddit_username}`}>
                <div>
                  <span className="row-label">Reddit</span>
                  <strong>{row.reddit_username || "Hidden"}</strong>
                </div>
                <div>
                  <span className="row-label">College</span>
                  <strong>{row.college || "-"}</strong>
                </div>
                <div>
                  <span className="row-label">Branch</span>
                  <strong>{visibleBranch(row)}</strong>
                </div>
                <div>
                  <span className="row-label">Round</span>
                  <strong>{row.round_no ? `Round ${row.round_no}` : "-"}</strong>
                </div>
                <ReviewStatus row={row} />
              </article>
            )) : (
              <div className="empty-cell">No verified students found.</div>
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
      </section>
      <footer className="site-footer">
        <a href="https://www.reddit.com/r/JEEAdv26dailyupdates/" target="_blank" rel="noreferrer">
          Reddit community
        </a>
        <a href="https://discord.gg/eacUJS4Xcq" target="_blank" rel="noreferrer">
          Discord server
        </a>
      </footer>
    </main>
  );
}

function ReviewStatus({ row }) {
  const flags = normalizeFlags(row.tamper_flags);
  const isReview = (row.tamper_status || "clear") === "review";
  return (
    <details className={`review-details ${isReview ? "review" : "clear"}`}>
      <summary>
        {isReview ? <AlertTriangle /> : <CheckCircle2 />}
        <span>{isReview ? "Manual review" : "Clean"}</span>
      </summary>
      <div className="review-body">
        {isReview ? (
          <ul>
            {flags.map((flag) => <li key={flag}>{flag}</li>)}
          </ul>
        ) : (
          <p>No suspicious PDF signals found.</p>
        )}
        <dl className="mini-dl">
          <dt>Producer</dt>
          <dd>{metadataValue(row.pdf_producer)}</dd>
          <dt>Pages</dt>
          <dd>{metadataValue(row.pdf_page_count)}</dd>
          <dt>Generated</dt>
          <dd>{metadataValue(row.generated_on)}</dd>
        </dl>
      </div>
    </details>
  );
}

function FragmentRow({ label, value }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{String(value || "-")}</dd>
    </>
  );
}

async function inspectPdf(file) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.7.76/pdf.worker.min.mjs";
  const buffer = await file.arrayBuffer();
  const fileHash = await sha256Buffer(buffer.slice(0));
  const pdf = await pdfjs.getDocument({ data: buffer }).promise;
  const metadataResult = await pdf.getMetadata().catch(() => ({ info: {} }));
  const pages = [];
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
  }
  return {
    text: pages.join("\n").replace(/\s+/g, " ").trim(),
    pageCount: pdf.numPages,
    fileHash,
    metadata: normalizePdfMetadata(metadataResult.info || {})
  };
}

function parseSlip(text) {
  const missing = REQUIRED_PHRASES.filter((phrase) => !text.includes(phrase));
  if (missing.length) throw new Error("This does not look like a completed JoSAA allotment slip.");

  const applicationNo = pick(text, /JEE\(Main\) Application No\.\s*(\d{8,})\s+JEE\(Advanced\)/i, "application number");
  const candidateName = pick(text, /Candidate's Name\s+(.+?)\s+Date of Birth/i, "candidate name");
  const institute = cleanCollege(pick(text, /Institute\s+(.+?)\s+Academic Program/i, "institute"));
  const program = cleanProgram(pick(text, /Academic Program\s+(.+?)\s+Allotted Seat Category/i, "academic program"));
  const roundNo = Number(pick(text, /Round No\.\s+(\d+)/i, "round number"));
  const rankUsed = Number(pick(text, /Rank used for Allotment\s+(\d+)/i, "rank used"));
  const category = optionalPick(text, /Allotted Seat Category\s+(.+?)\s+Allotted Seat Quota/i);
  const quota = optionalPick(text, /Allotted Seat Quota\s+(.+?)\s+Allotted Seat Pool/i);
  const generatedOn = optionalPick(text, /Generated On:\s+(.+?)\s+\(Computer generated letter\.\)/i);

  return { applicationNo, candidateName, institute, program, roundNo, rankUsed, category, quota, generatedOn };
}

function assessTamperRisk(parsed, inspected, file) {
  const flags = [];
  const producer = inspected.metadata.Producer || "";
  const created = parsePdfDate(inspected.metadata.CreationDate);
  const modified = parsePdfDate(inspected.metadata.ModDate);
  const generated = parseGeneratedDate(parsed.generatedOn);

  if (inspected.pageCount !== 1) flags.push("Expected a one-page JoSAA intimation slip.");
  if (!/iTextSharp 4\.1\.6 by 1T3XT/i.test(producer)) {
    flags.push("PDF producer does not match the original JoSAA-style sample.");
  }
  if (file.size < 1500 || file.size > 250000) {
    flags.push("PDF file size is outside the expected range for this slip type.");
  }
  if (created && modified && Math.abs(created - modified) > 60 * 1000) {
    flags.push("PDF creation and modification timestamps differ.");
  }
  if (generated && created && Math.abs(generated - created) > 10 * 60 * 1000) {
    flags.push("PDF metadata creation time is far from the generated-on time.");
  }
  if (!created || !modified) {
    flags.push("PDF creation or modification metadata is missing.");
  }

  return {
    status: flags.length ? "review" : "clear",
    flags
  };
}

function resultDetails(result) {
  if (!result.record) return { Message: result.message };
  const record = result.record;
  return {
    Message: result.message,
    "Application no.": record.application_no_masked,
    Reddit: record.reddit_username || "Not provided",
    College: record.college,
    Branch: record.show_branch ? record.branch : "Hidden publicly",
    Round: record.round_no,
    "Rank used": record.rank_used,
    "Tamper check": record.tamper_status === "review" ? record.tamper_flags.join(" ") : "No suspicious PDF signals found"
  };
}

function pick(text, regex, label) {
  const value = optionalPick(text, regex);
  if (!value) throw new Error(`Could not read ${label} from this PDF.`);
  return value;
}

function optionalPick(text, regex) {
  const match = text.match(regex);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

function cleanCollege(value) {
  return value.replace(/\bINDIAN INSTITUTE\s+OF\s+TECHNOLOGY\b/i, "Indian Institute of Technology").replace(/\s+/g, " ").trim();
}

function cleanProgram(value) {
  return value.replace(/\s*\(\s*/g, " (").replace(/\s*,\s*/g, ", ").replace(/\s+\)/g, ")").trim();
}

function normalizeReddit(value) {
  const cleaned = value.trim().replace(/^u\//i, "");
  if (!cleaned) return "";
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(cleaned)) {
    throw new Error("Reddit username must be 3-20 characters with letters, numbers, underscore, or hyphen.");
  }
  return `u/${cleaned}`;
}

function visibleBranch(row) {
  return row.show_branch === false ? "Hidden by student" : row.branch || "-";
}

function reviewText(row) {
  return [(row.tamper_status || "clear"), ...normalizeFlags(row.tamper_flags)].join(" ");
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

function maskApplication(value) {
  return `${value.slice(0, 4)}${"*".repeat(Math.max(0, value.length - 8))}${value.slice(-4)}`;
}

async function sha256(text) {
  const data = new TextEncoder().encode(text);
  return sha256Buffer(data);
}

async function sha256Buffer(data) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalizePdfMetadata(info) {
  return Object.fromEntries(Object.entries(info).map(([key, value]) => [key.replace(/^\//, ""), String(value || "")]));
}

function parsePdfDate(value) {
  const match = String(value || "").match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

function parseGeneratedDate(value) {
  if (!value) return null;
  const timestamp = Date.parse(value.replace(/(\d{1,2}:\d{2})\s*(AM|PM)$/i, "$1 $2"));
  return Number.isNaN(timestamp) ? null : timestamp;
}
