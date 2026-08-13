import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock3, Copy, Database, Download, FileText, Link2, ScrollText, Search, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { downloadText, reportToCsv, reportToHtml } from "./dsar/report";
import { scanBoards } from "./dsar/scanner";
import type { DsarBoard, DsarHit, DsarReport } from "./dsar/types";
import { fixtureBoards } from "./fixtures";
import { scanMondayAccount, type MondayScanLogEntry, type MondayScanProgress } from "./monday/client";
import { createMondayRuntime, isEmbeddedInMonday, type MondayRuntime } from "./monday/runtime";
import { deleteJson, loadJson, sanitizeText, saveJson } from "./storage";
import "./App.css";

const REPORTS_KEY = "dsar:reports:v1";
const defaultIdentifier = "maria@example.com";

type RunStatus = "idle" | "loading" | "ready" | "error";

function accountSlugFromContext(context: Record<string, unknown>): string | undefined {
  const account = context.account;
  if (account && typeof account === "object" && "slug" in account && typeof account.slug === "string") {
    return account.slug;
  }

  return undefined;
}

function userAccessFromContext(context: Record<string, unknown>): "member" | "guest" | "viewer" {
  const user = context.user;
  if (user && typeof user === "object") {
    if ("isViewOnly" in user && user.isViewOnly === true) {
      return "viewer";
    }
    if ("isGuest" in user && user.isGuest === true) {
      return "guest";
    }
  }

  if (context.isViewOnly === true) {
    return "viewer";
  }
  if (context.isGuest === true) {
    return "guest";
  }

  return "member";
}

function sourceLabel(hit: DsarHit): string {
  if (hit.sourceKind === "mirror") return "Mirror";
  if (hit.sourceKind === "relation") return "Connect";
  if (hit.sourceKind === "update") return "Update";
  if (hit.parentItemName) return "Subitem";
  return "Board";
}

function locationLabel(hit: DsarHit): string {
  return [hit.boardName, hit.parentItemName, hit.itemName, hit.columnTitle ?? hit.updateId].filter(Boolean).join(" / ");
}

function compactDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function retainReports(report: DsarReport, history: DsarReport[]): DsarReport[] {
  return [report, ...history.filter((entry) => entry.id !== report.id)].slice(0, 12);
}

function diagnosticLine(entry: MondayScanLogEntry): string {
  const details = entry.details
    ? Object.entries(entry.details).map(([key, value]) => `${key}=${String(value)}`).join(" ")
    : "";
  return `${entry.timestamp} ${entry.level.toUpperCase()} ${entry.stage} ${entry.message}${details ? ` | ${details}` : ""}`;
}

function appDiagnostic(level: MondayScanLogEntry["level"], message: string, error?: unknown): MondayScanLogEntry {
  const errorMessage = error instanceof Error
    ? error.message.replace(/\s+/g, " ").trim().slice(0, 240)
    : undefined;

  return {
    timestamp: new Date().toISOString(),
    level,
    stage: "scan",
    message,
    ...(errorMessage ? { details: { error: errorMessage } } : {})
  };
}

function openReport(report: DsarReport): void {
  const popup = window.open("", "_blank", "noopener,noreferrer");
  if (!popup) {
    downloadText(`${report.id}.html`, "text/html;charset=utf-8", reportToHtml(report));
    return;
  }

  popup.document.open();
  popup.document.write(reportToHtml(report));
  popup.document.close();
}

function App() {
  const embedded = isEmbeddedInMonday();
  const runtimeRef = useRef<MondayRuntime | null>(null);
  const [identifier, setIdentifier] = useState(defaultIdentifier);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState(embedded ? "Connected mode" : "Fixture mode");
  const [accessRestricted, setAccessRestricted] = useState(false);
  const [progress, setProgress] = useState<MondayScanProgress | null>(null);
  const [accountSlug, setAccountSlug] = useState<string | undefined>(embedded ? undefined : "radom-force");
  const [report, setReport] = useState<DsarReport | null>(null);
  const [history, setHistory] = useState<DsarReport[]>([]);
  const [diagnostics, setDiagnostics] = useState<MondayScanLogEntry[]>([]);

  const appendDiagnostic = useCallback((entry: MondayScanLogEntry) => {
    setDiagnostics((current) => [...current, entry].slice(-120));
  }, []);

  useEffect(() => {
    if (!embedded) {
      return undefined;
    }

    let cancelled = false;
    const monday = createMondayRuntime();
    runtimeRef.current = monday;

    async function hydrate() {
      try {
        const [{ data: context }, savedReports] = await Promise.all([
          monday.get("context"),
          loadJson<DsarReport[]>(monday.storage.instance, REPORTS_KEY, [])
        ]);
        if (cancelled) return;

        setAccountSlug(accountSlugFromContext(context));
        const userAccess = userAccessFromContext(context);
        if (userAccess === "viewer") {
          setAccessRestricted(true);
          setStatus("error");
          setMessage("Viewers cannot run GDPR DSAR Locator because monday does not provide API access. Ask a member or admin to run the scan.");
          return;
        }
        if (userAccess === "guest") {
          setAccessRestricted(true);
          setStatus("error");
          setMessage("Guests cannot run GDPR DSAR Locator because account-wide scanning is available only to members and admins.");
          return;
        }

        setHistory(savedReports);
        setReport(savedReports[0] ?? null);
        setMessage("Ready");
      } catch (error) {
        if (!cancelled) {
          setStatus("error");
          setMessage(error instanceof Error ? error.message : "monday context could not be loaded.");
        }
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [embedded]);

  const visibleHits = useMemo(() => report?.hits.slice(0, 40) ?? [], [report]);

  async function loadBoards(): Promise<DsarBoard[]> {
    const runtime = runtimeRef.current;
    if (!embedded || !runtime) {
      return fixtureBoards;
    }

    return scanMondayAccount(runtime.api, {
      onLog: appendDiagnostic,
      onProgress: (nextProgress) => {
        setProgress(nextProgress);
        setMessage(`${nextProgress.completed} of ${nextProgress.total} boards scanned`);
      }
    });
  }

  async function handleScan() {
    const query = sanitizeText(identifier).trim().slice(0, 320);
    if (query.length < 3) {
      setStatus("error");
      setMessage("Enter an identifier with at least 3 characters.");
      return;
    }

    try {
      setDiagnostics([]);
      setStatus("loading");
      setMessage("Scanning boards");
      setProgress(embedded ? null : { completed: 0, total: 1, boardName: "Fixture workspace" });
      const boards = await loadBoards();
      if (!embedded) {
        setProgress({ completed: 1, total: 1, boardName: "Fixture workspace" });
        appendDiagnostic(appDiagnostic("success", "Fixture scan completed"));
      }
      const nextReport = scanBoards(boards, query);
      const nextHistory = retainReports(nextReport, history);
      setReport(nextReport);
      setHistory(nextHistory);

      const runtime = runtimeRef.current;
      if (embedded && runtime) {
        await saveJson(runtime.storage.instance, REPORTS_KEY, nextHistory);
        void runtime.execute("valueCreatedForUser").catch(() => undefined);
      }

      setStatus("ready");
      setMessage(`${nextReport.summary.hits} appearances found`);
    } catch (error) {
      appendDiagnostic(appDiagnostic("error", "Scan stopped", error));
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Scan failed.");
    }
  }

  async function handleClearReports() {
    const runtime = runtimeRef.current;
    if (embedded && runtime) {
      await deleteJson(runtime.storage.instance, REPORTS_KEY);
    }

    setReport(null);
    setHistory([]);
    setStatus("idle");
    setMessage("Reports cleared");
  }

  function handleCsvDownload() {
    if (!report) return;
    downloadText(`${report.id}.csv`, "text/csv;charset=utf-8", reportToCsv(report));
  }

  async function handleCopyDiagnostics() {
    if (diagnostics.length === 0) return;
    const text = diagnostics.map(diagnosticLine).join("\n");

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      downloadText("gdpr-dsar-locator-diagnostics.txt", "text/plain;charset=utf-8", text);
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow"><ShieldCheck size={16} aria-hidden="true" /> Security & Compliance</p>
          <h1>GDPR DSAR Locator</h1>
        </div>
        <div className={`status-pill status-pill--${status}`}>
          {status === "error" ? <TriangleAlert size={16} aria-hidden="true" /> : <Database size={16} aria-hidden="true" />}
          <span>{message}</span>
        </div>
      </header>

      <section className="workspace-grid" aria-label="DSAR scan workspace">
        <section className="control-panel" aria-labelledby="scan-title">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">Read-only scan</p>
              <h2 id="scan-title">Data subject</h2>
            </div>
            <strong>{embedded ? accountSlug ?? "monday" : "fixture"}</strong>
          </div>

          <label>
            Identifier
            <input
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="name, email, phone"
              aria-label="Identifier"
              maxLength={320}
              disabled={accessRestricted}
            />
          </label>

          <p className="scope-note">
            Every scan covers all boards in every workspace the current member or admin can access. It is not limited to this board or workspace.
          </p>

          <div className="scope-list" aria-label="Requested scopes">
            <span><ShieldCheck size={15} aria-hidden="true" /> boards:read</span>
            <span><ShieldCheck size={15} aria-hidden="true" /> account:read</span>
            <span><ShieldCheck size={15} aria-hidden="true" /> updates:read</span>
          </div>

          <button type="button" className="primary-button" onClick={handleScan} disabled={status === "loading" || accessRestricted}>
            <Search size={16} aria-hidden="true" />
            {status === "loading" ? "Scanning" : "Run scan"}
          </button>

          {progress && progress.total > 0 && (
            <div className="scan-progress">
              <progress
                value={progress.completed}
                max={progress.total}
                aria-label="Scan progress"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.completed}
              />
              <span>{progress.completed} of {progress.total} boards scanned</span>
            </div>
          )}

          <section className="diagnostics-block" aria-label="Scan diagnostics">
            <div className="mini-heading">
              <span><ScrollText size={15} aria-hidden="true" /> Scan diagnostics</span>
              <div className="diagnostic-actions">
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnostics()}
                  aria-label="Copy diagnostics"
                  title="Copy diagnostics"
                  disabled={diagnostics.length === 0}
                >
                  <Copy size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDiagnostics([])}
                  aria-label="Clear diagnostics"
                  title="Clear diagnostics"
                  disabled={diagnostics.length === 0}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
            {diagnostics.length === 0 ? (
              <p className="diagnostic-empty">No scan events.</p>
            ) : (
              <ol className="diagnostic-list">
                {diagnostics.slice(-10).map((entry, index) => (
                  <li className={`diagnostic-entry diagnostic-entry--${entry.level}`} key={`${entry.timestamp}-${index}`}>
                    <time>{new Date(entry.timestamp).toLocaleTimeString()}</time>
                    <span>{entry.stage}</span>
                    <strong>{entry.message}</strong>
                    {entry.details && <small>{Object.entries(entry.details).map(([key, value]) => `${key}=${String(value)}`).join(" ")}</small>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <div className="history-block">
            <div className="mini-heading">
              <span><Clock3 size={15} aria-hidden="true" /> Report history</span>
              {history.length > 0 && (
                <button type="button" onClick={() => void handleClearReports()} aria-label="Clear reports">
                  <Trash2 size={14} aria-hidden="true" /> Clear
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="empty-state">No retained reports.</p>
            ) : (
              <div className="history-list">
                {history.map((entry) => (
                  <button type="button" key={entry.id} onClick={() => setReport(entry)}>
                    <span>{entry.query}</span>
                    <strong>{entry.summary.hits}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="report-panel" aria-labelledby="report-title">
          <div className="report-toolbar">
            <div>
              <p className="panel-kicker">Evidence pack</p>
              <h2 id="report-title">{report ? report.query : "No active report"}</h2>
            </div>
            <div className="button-row">
              <button type="button" onClick={handleCsvDownload} disabled={!report}>
                <Download size={16} aria-hidden="true" /> CSV
              </button>
              <button type="button" onClick={() => report && openReport(report)} disabled={!report}>
                <FileText size={16} aria-hidden="true" /> Report
              </button>
            </div>
          </div>

          <div className="summary-grid" aria-label="Scan summary">
            <strong><span>Boards</span>{report?.summary.boardsScanned ?? 0}</strong>
            <strong><span>Items</span>{report?.summary.itemsScanned ?? 0}</strong>
            <strong><span>Hits</span>{report?.summary.hits ?? 0}</strong>
            <strong><span>Mirror/connect</span>{report?.summary.mirrorOrRelationHits ?? 0}</strong>
          </div>

          <div className="result-list" aria-label="Appearance map">
            {visibleHits.length === 0 ? (
              <p className="empty-state">Run a scan to generate the appearance map.</p>
            ) : (
              visibleHits.map((hit) => (
                <article className="result-row" key={hit.id}>
                  <div className="result-source">
                    <span>{sourceLabel(hit)}</span>
                    {(hit.sourceKind === "mirror" || hit.sourceKind === "relation") && <Link2 size={14} aria-hidden="true" />}
                  </div>
                  <div>
                    <strong>{locationLabel(hit)}</strong>
                    <p>{hit.valueSnippet}</p>
                    <small>{hit.manualAction}</small>
                  </div>
                </article>
              ))
            )}
          </div>

          {report && (
            <footer className="report-footer">
              <span>Generated {compactDate(report.generatedAt)}</span>
              <span>Manual erasure checklist only</span>
            </footer>
          )}
        </section>
      </section>
    </main>
  );
}

export default App;
