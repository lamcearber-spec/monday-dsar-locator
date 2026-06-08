import { csvCell, escapeHtml } from "./normalize";
import type { DsarHit, DsarReport } from "./types";

const csvHeaders = [
  "generated_at",
  "query",
  "match_type",
  "source_kind",
  "board",
  "item",
  "column",
  "update_id",
  "source_item",
  "snippet",
  "manual_action"
];

function hitLocation(hit: DsarHit): string {
  const parts = [hit.boardName, hit.parentItemName, hit.itemName, hit.columnTitle ?? hit.updateId].filter(Boolean);
  return parts.join(" / ");
}

export function reportToCsv(report: DsarReport): string {
  const rows = report.hits.map((hit) => [
    report.generatedAt,
    report.query,
    hit.matchType,
    hit.sourceKind,
    hit.boardName,
    hit.itemName,
    hit.columnTitle ?? "",
    hit.updateId ?? "",
    hit.sourceItemName ?? "",
    hit.valueSnippet,
    hit.manualAction
  ]);

  return [csvHeaders, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function reportToHtml(report: DsarReport): string {
  const hitRows = report.hits.map((hit) => `
    <tr>
      <td>${escapeHtml(hit.matchType)}</td>
      <td>${escapeHtml(hit.sourceKind)}</td>
      <td>${escapeHtml(hitLocation(hit))}</td>
      <td>${escapeHtml(hit.valueSnippet)}</td>
      <td>${escapeHtml(hit.manualAction)}</td>
    </tr>
  `).join("");

  const checklist = report.hits.map((hit, index) => `
    <li>
      <strong>${index + 1}. ${escapeHtml(hitLocation(hit))}</strong>
      <span>${escapeHtml(hit.manualAction)}</span>
    </li>
  `).join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>GDPR DSAR Evidence Pack ${escapeHtml(report.id)}</title>
    <style>
      body { color: #172033; font-family: Aptos, Segoe UI, system-ui, sans-serif; margin: 32px; }
      h1 { font-size: 28px; margin: 0 0 8px; }
      h2 { border-bottom: 1px solid #d7dde8; font-size: 18px; margin-top: 28px; padding-bottom: 8px; }
      .meta, .summary { display: grid; gap: 8px; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-top: 18px; }
      .box { border: 1px solid #d7dde8; border-radius: 8px; padding: 12px; }
      .box strong { display: block; font-size: 20px; }
      table { border-collapse: collapse; margin-top: 12px; width: 100%; }
      th, td { border: 1px solid #d7dde8; font-size: 12px; padding: 8px; text-align: left; vertical-align: top; }
      th { background: #f4f6f9; }
      li { margin: 0 0 12px; }
      li span { display: block; margin-top: 4px; }
      .note { color: #5f6b7a; font-size: 12px; margin-top: 24px; }
    </style>
  </head>
  <body>
    <h1>GDPR DSAR Evidence Pack</h1>
    <p>Generated ${escapeHtml(report.generatedAt)} for query <strong>${escapeHtml(report.query)}</strong>.</p>
    <section class="summary" aria-label="Summary">
      <div class="box"><span>Boards scanned</span><strong>${report.summary.boardsScanned}</strong></div>
      <div class="box"><span>Items scanned</span><strong>${report.summary.itemsScanned}</strong></div>
      <div class="box"><span>Total hits</span><strong>${report.summary.hits}</strong></div>
      <div class="box"><span>Mirror/connect hits</span><strong>${report.summary.mirrorOrRelationHits}</strong></div>
    </section>
    <h2>Appearance Map</h2>
    <table>
      <thead>
        <tr><th>Match</th><th>Source</th><th>Location</th><th>Snippet</th><th>Manual action</th></tr>
      </thead>
      <tbody>${hitRows}</tbody>
    </table>
    <h2>Erasure Checklist</h2>
    <ol>${checklist}</ol>
    <p class="note">This report maps data locations for controller review. It does not delete monday.com data and is not legal advice.</p>
  </body>
</html>`;
}

export function downloadText(filename: string, mimeType: string, contents: string): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
