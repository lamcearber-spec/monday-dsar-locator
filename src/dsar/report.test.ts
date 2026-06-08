import { describe, expect, it } from "vitest";
import { reportToCsv, reportToHtml } from "./report";
import { scanBoards } from "./scanner";
import type { DsarBoard } from "./types";

const board: DsarBoard = {
  id: "b1",
  name: "Requests",
  columns: [{ id: "email", title: "Email", type: "email" }],
  items: [
    {
      id: "i1",
      name: "Request",
      columnValues: [{ id: "email", title: "Email", type: "email", text: "maria@example.com" }]
    }
  ]
};

describe("report exports", () => {
  it("creates CSV and regulator-facing HTML sections", () => {
    const report = scanBoards([board], "maria@example.com", "2026-06-08T10:00:00Z");

    expect(reportToCsv(report)).toContain("generated_at,query,match_type");
    expect(reportToCsv(report)).toContain("maria@example.com");
    expect(reportToHtml(report)).toContain("GDPR DSAR Evidence Pack");
    expect(reportToHtml(report)).toContain("Erasure Checklist");
  });
});
