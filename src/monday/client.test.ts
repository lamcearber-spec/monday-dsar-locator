import { afterEach, describe, expect, it, vi } from "vitest";
import { scanMondayAccount, type MondayApi, type MondayScanLogEntry } from "./client";

afterEach(() => {
  vi.useRealTimers();
});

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

  it("continues board pagination past 1,000 boards", async () => {
    const requestedPages: number[] = [];

    const api: MondayApi = async (query, options) => {
      const variables = options?.variables ?? {};

      if (query.includes("BoardSummaries")) {
        const page = Number(variables.page);
        requestedPages.push(page);
        return page <= 11
          ? {
              data: {
                boards: [{ id: `b${page}`, name: `Board ${page}`, columns: [] }]
              }
            }
          : { data: { boards: [] } };
      }

      const boardId = Array.isArray(variables.boardId) ? String(variables.boardId[0]) : "";
      return {
        data: {
          boards: [{
            id: boardId,
            name: `Board ${boardId.slice(1)}`,
            columns: [],
            items_page: { cursor: null, items: [] }
          }]
        }
      };
    };

    const boards = await scanMondayAccount(api, { boardLimit: 1 });

    expect(boards).toHaveLength(11);
    expect(requestedPages).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("keeps board discovery lightweight and reduces the page after monday internal errors", async () => {
    const requestedLimits: number[] = [];
    const summaryQueries: string[] = [];
    const logs: MondayScanLogEntry[] = [];

    const api: MondayApi = async (query, options) => {
      const variables = options?.variables ?? {};

      if (query.includes("BoardSummaries")) {
        const limit = Number(variables.limit);
        const page = Number(variables.page);
        requestedLimits.push(limit);
        summaryQueries.push(query);

        if (limit === 100) {
          return { errors: [{ message: "Internal Server Error" }] };
        }

        return page === 1
          ? { data: { boards: [{ id: "b1", name: "Reviewer workspace" }] } }
          : { data: { boards: [] } };
      }

      return {
        data: {
          boards: [{
            id: "b1",
            name: "Reviewer workspace",
            columns: [],
            items_page: { cursor: null, items: [] }
          }]
        }
      };
    };

    await expect(scanMondayAccount(api, {
      boardLimit: 100,
      onLog: (entry) => logs.push(entry)
    })).resolves.toHaveLength(1);
    expect(requestedLimits).toEqual([100, 50]);
    expect(summaryQueries.every((query) => !query.includes("columns"))).toBe(true);
    expect(logs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "scan", level: "info", message: "Scan started" }),
      expect.objectContaining({
        stage: "board-discovery",
        level: "warning",
        message: "Reduced page size after monday API error",
        details: expect.objectContaining({ previousLimit: 100, nextLimit: 50, page: 1 })
      }),
      expect.objectContaining({ stage: "board-discovery", message: "Board discovery completed" }),
      expect.objectContaining({ stage: "board-items", message: "Board loaded" }),
      expect.objectContaining({ stage: "scan", level: "success", message: "Scan completed" })
    ]));
    expect(JSON.stringify(logs)).not.toContain("Reviewer workspace");
  });

  it("reduces item page size after a complexity error", async () => {
    const requestedItemLimits: number[] = [];
    let summaryLoaded = false;

    const api: MondayApi = async (query, options) => {
      const variables = options?.variables ?? {};

      if (query.includes("BoardSummaries")) {
        if (summaryLoaded) {
          return { data: { boards: [] } };
        }
        summaryLoaded = true;
        return { data: { boards: [{ id: "b1", name: "Large board", columns: [] }] } };
      }

      if (query.includes("BoardItems")) {
        const limit = Number(variables.limit);
        requestedItemLimits.push(limit);
        if (limit === 500) {
          return { errors: [{ message: "Query complexity exceeded the allowed budget" }] };
        }

        return {
          data: {
            boards: [{
              id: "b1",
              name: "Large board",
              columns: [],
              items_page: { cursor: null, items: [] }
            }]
          }
        };
      }

      throw new Error("Unexpected monday query");
    };

    await expect(scanMondayAccount(api)).resolves.toHaveLength(1);
    expect(requestedItemLimits).toEqual([500, 250]);
  });

  it("reduces item page size when the SDK wraps an API timeout as a validation error", async () => {
    const requestedItemLimits: number[] = [];
    let summaryLoaded = false;

    const api: MondayApi = async (query, options) => {
      const variables = options?.variables ?? {};

      if (query.includes("BoardSummaries")) {
        if (summaryLoaded) {
          return { data: { boards: [] } };
        }
        summaryLoaded = true;
        return { data: { boards: [{ id: "b1", name: "Slow board", columns: [] }] } };
      }

      if (query.includes("BoardItems")) {
        const limit = Number(variables.limit);
        requestedItemLimits.push(limit);
        if (limit === 500) {
          throw new Error("Graphql validation errors");
        }

        return {
          data: {
            boards: [{
              id: "b1",
              name: "Slow board",
              columns: [],
              items_page: { cursor: null, items: [] }
            }]
          }
        };
      }

      throw new Error("Unexpected monday query");
    };

    await expect(scanMondayAccount(api)).resolves.toHaveLength(1);
    expect(requestedItemLimits).toEqual([500, 250]);
  });

  it("uses item column metadata without querying the rate-limited boards.columns field", async () => {
    const queries: string[] = [];
    let summaryLoaded = false;

    const api: MondayApi = async (query) => {
      queries.push(query);

      if (query.includes("BoardSummaries")) {
        if (summaryLoaded) {
          return { data: { boards: [] } };
        }
        summaryLoaded = true;
        return { data: { boards: [{ id: "b1", name: "Requests" }] } };
      }

      return {
        data: {
          boards: [{
            id: "b1",
            name: "Requests",
            items_page: {
              cursor: null,
              items: [{
                id: "i1",
                name: "Request",
                column_values: [{
                  id: "email",
                  column: { id: "email", title: "Email address", type: "email" },
                  text: "maria@example.com",
                  value: null,
                  type: "email"
                }],
                updates: [],
                subitems: []
              }]
            }
          }]
        }
      };
    };

    const boards = await scanMondayAccount(api);
    const boardItemsQuery = queries.find((query) => query.includes("BoardItems")) ?? "";

    expect(boardItemsQuery).not.toContain("columns { id title type }");
    expect(boardItemsQuery).toContain("column { id title type }");
    expect(boards[0].columns).toEqual([{ id: "email", title: "Email address", type: "email" }]);
    expect(boards[0].items[0].columnValues[0].title).toBe("Email address");
  });

  it("waits through temporary tooManyRequests responses and resumes the same board", async () => {
    vi.useFakeTimers();
    const logs: MondayScanLogEntry[] = [];
    let summaryLoaded = false;
    let boardAttempts = 0;

    const api: MondayApi = async (query) => {
      if (query.includes("BoardSummaries")) {
        if (summaryLoaded) {
          return { data: { boards: [] } };
        }
        summaryLoaded = true;
        return { data: { boards: [{ id: "b1", name: "Large account board" }] } };
      }

      boardAttempts += 1;
      if (boardAttempts <= 3) {
        throw Object.assign(new Error("Graphql validation errors"), {
          data: {
            errors: [{
              message: "Rate limit already blocked for board-columns-errors",
              extensions: { code: "tooManyRequests", retry_in_seconds: 2, status_code: 400 }
            }]
          }
        });
      }

      return {
        data: {
          boards: [{
            id: "b1",
            name: "Large account board",
            items_page: { cursor: null, items: [] }
          }]
        }
      };
    };

    const scan = scanMondayAccount(api, { onLog: (entry) => logs.push(entry) });
    await vi.runAllTimersAsync();

    await expect(scan).resolves.toHaveLength(1);
    expect(boardAttempts).toBe(4);
    expect(logs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        stage: "board-items",
        level: "warning",
        message: "Waiting for monday rate limit",
        details: expect.objectContaining({ attempt: 3, delaySeconds: 2 })
      })
    ]));
  });
});
