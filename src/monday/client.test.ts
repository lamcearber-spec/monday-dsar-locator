import { describe, expect, it } from "vitest";
import { scanMondayAccount, type MondayApi } from "./client";

describe("scanMondayAccount", () => {
  it("paginates boards and items using read-only monday query shapes", async () => {
    const queries: string[] = [];
    const progress: Array<{ completed: number; total: number; boardName: string }> = [];
    const responses = [
      {
        data: {
          boards: [
            {
              id: "b1",
              name: "Requests",
              workspace: { id: "w1", name: "Main" },
              columns: [{ id: "email", title: "Email", type: "email" }]
            }
          ]
        }
      },
      {
        data: {
          boards: [
            {
              id: "b1",
              name: "Requests",
              workspace: { id: "w1", name: "Main" },
              columns: [
                { id: "email", title: "Email", type: "email" },
                { id: "mirror", title: "CRM mirror", type: "mirror" }
              ],
              items_page: {
                cursor: "next-cursor",
                items: [
                  {
                    id: "i1",
                    name: "Request",
                    column_values: [
                      { id: "email", text: "maria@example.com", value: null, type: "email" },
                      {
                        id: "mirror",
                        text: "",
                        value: null,
                        type: "mirror",
                        display_value: "Maria Keller",
                        mirrored_items: [{ linked_item: { id: "src-1", name: "Maria Keller" } }]
                      }
                    ],
                    updates: [{ id: "u1", text_body: "Deletion requested", created_at: "2026-06-08T09:00:00Z" }],
                    subitems: []
                  }
                ]
              }
            }
          ]
        }
      },
      {
        data: {
          next_items_page: {
            cursor: null,
            items: [
              {
                id: "i2",
                name: "Second page item",
                column_values: [],
                updates: [],
                subitems: []
              }
            ]
          }
        }
      }
    ];

    const api: MondayApi = async (query) => {
      queries.push(query);
      const next = responses.shift();
      if (!next) throw new Error("Unexpected monday query");
      return next;
    };

    const boards = await scanMondayAccount(api, {
      boardLimit: 100,
      itemLimit: 500,
      maxBoardPages: 1,
      onProgress: (next) => progress.push(next)
    });
    const joinedQueries = queries.join("\n");

    expect(boards[0].items).toHaveLength(2);
    expect(boards[0].items[0].columnValues[1].displayValue).toBe("Maria Keller");
    expect(joinedQueries).toContain("items_page(limit: $limit)");
    expect(joinedQueries).toContain("next_items_page(cursor: $cursor, limit: $limit)");
    expect(joinedQueries).toContain("... on MirrorValue");
    expect(joinedQueries).toContain("... on BoardRelationValue");
    expect(joinedQueries).not.toContain("workspace");
    expect(progress).toEqual([
      { completed: 0, total: 1, boardName: "Requests" },
      { completed: 1, total: 1, boardName: "Requests" }
    ]);
  });
});
