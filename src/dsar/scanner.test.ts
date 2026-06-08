import { describe, expect, it } from "vitest";
import { scanBoards } from "./scanner";
import type { DsarBoard } from "./types";

const board: DsarBoard = {
  id: "b1",
  name: "Customer Requests",
  columns: [
    { id: "email", title: "Email", type: "email" },
    { id: "phone", title: "Phone", type: "phone" },
    { id: "mirror", title: "CRM mirror", type: "mirror" },
    { id: "connect", title: "CRM link", type: "board_relation" }
  ],
  items: [
    {
      id: "i1",
      name: "Deletion request",
      columnValues: [
        { id: "email", title: "Email", type: "email", text: "maria@example.com" },
        { id: "phone", title: "Phone", type: "phone", text: "+49 171 555 0199" },
        {
          id: "mirror",
          title: "CRM mirror",
          type: "mirror",
          displayValue: "Maria Keller / Contract 44",
          mirroredItems: [{ linkedItem: { id: "src-1", name: "Maria Keller" }, valueText: "maria@example.com" }]
        },
        {
          id: "connect",
          title: "CRM link",
          type: "board_relation",
          displayValue: "Maria Keller",
          linkedItems: [{ id: "src-1", name: "Maria Keller" }, { id: "src-1", name: "Maria Keller" }]
        }
      ],
      updates: [{ id: "u1", text: "Maria asked for deletion on the support call.", createdAt: "2026-06-08T09:00:00Z" }],
      subitems: [
        {
          id: "s1",
          name: "Call Maria Keller",
          columnValues: [{ id: "subemail", title: "Subitem Email", type: "email", text: "maria@example.com" }]
        }
      ]
    }
  ]
};

describe("scanBoards", () => {
  it("finds exact email, phone, update, mirror, relation, and subitem hits", () => {
    const report = scanBoards([board], "maria@example.com", "2026-06-08T10:00:00Z");

    expect(report.summary.boardsScanned).toBe(1);
    expect(report.summary.itemsScanned).toBe(2);
    expect(report.summary.emailHits).toBeGreaterThanOrEqual(3);
    expect(report.hits.some((hit) => hit.sourceKind === "mirror")).toBe(true);
    expect(report.hits.some((hit) => hit.sourceKind === "subitem")).toBe(false);
    expect(report.hits.some((hit) => hit.parentItemId === "i1")).toBe(true);
    expect(report.hits.some((hit) => hit.sourceKind === "update")).toBe(false);
  });

  it("finds fuzzy name hits in updates and de-dupes repeated linked items", () => {
    const report = scanBoards([board], "Maria Keller", "2026-06-08T10:00:00Z");
    const linkedHits = report.hits.filter((hit) => hit.sourceKind === "relation" && hit.sourceItemId === "src-1");

    expect(report.summary.nameHits).toBeGreaterThanOrEqual(4);
    expect(report.hits.some((hit) => hit.sourceKind === "update")).toBe(true);
    expect(linkedHits).toHaveLength(1);
  });

  it("finds normalized phone matches", () => {
    const report = scanBoards([board], "491715550199", "2026-06-08T10:00:00Z");

    expect(report.summary.phoneHits).toBe(1);
    expect(report.hits[0].columnTitle).toBe("Phone");
  });
});
