import { valueToText } from "../dsar/normalize";
import type { DsarBoard, DsarColumn, DsarColumnValue, DsarItem, DsarUpdate } from "../dsar/types";

export type MondayApi = (
  query: string,
  options?: { variables?: Record<string, unknown> }
) => Promise<{ data?: unknown; errors?: Array<{ message?: string }> }>;

type ApiColumn = {
  id: string;
  title: string;
  type: string;
};

type ApiBoardSummary = {
  id: string;
  name: string;
  columns?: ApiColumn[];
};

type ApiLinkedItem = {
  id: string;
  name: string;
};

type ApiMirroredItem = {
  linked_item?: ApiLinkedItem | null;
  mirrored_value?: unknown;
};

type ApiColumnValue = {
  id: string;
  text?: string | null;
  value?: unknown;
  type?: string | null;
  display_value?: string | null;
  linked_item_ids?: string[];
  linked_items?: ApiLinkedItem[];
  mirrored_items?: ApiMirroredItem[];
  updated_at?: string | null;
};

type ApiUpdate = {
  id: string;
  text_body?: string | null;
  body?: string | null;
  created_at?: string | null;
};

type ApiGroup = {
  id?: string;
  title?: string;
};

type ApiItem = {
  id: string;
  name: string;
  url?: string;
  group?: ApiGroup | null;
  column_values?: ApiColumnValue[];
  updates?: ApiUpdate[];
  subitems?: ApiItem[];
};

type ApiItemsPage = {
  cursor?: string | null;
  items?: ApiItem[];
};

type ApiBoard = ApiBoardSummary & {
  items_page?: ApiItemsPage;
};

export type MondayScanOptions = {
  boardLimit?: number;
  itemLimit?: number;
  maxBoardPages?: number;
  onProgress?: (progress: MondayScanProgress) => void;
  onLog?: (entry: MondayScanLogEntry) => void;
};

export type MondayScanProgress = {
  completed: number;
  total: number;
  boardName: string;
};

export type MondayScanLogLevel = "info" | "success" | "warning" | "error";

export type MondayScanLogEntry = {
  timestamp: string;
  level: MondayScanLogLevel;
  stage: "scan" | "board-discovery" | "board-items" | "item-pagination";
  message: string;
  details?: Record<string, string | number | boolean>;
};

type LogContext = {
  stage: MondayScanLogEntry["stage"];
  details?: MondayScanLogEntry["details"];
  onLog?: MondayScanOptions["onLog"];
};

function emitLog(
  onLog: MondayScanOptions["onLog"],
  stage: MondayScanLogEntry["stage"],
  level: MondayScanLogLevel,
  message: string,
  details?: MondayScanLogEntry["details"]
): void {
  onLog?.({
    timestamp: new Date().toISOString(),
    level,
    stage,
    message,
    ...(details && Object.keys(details).length > 0 ? { details } : {})
  });
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown monday API error";
  return message.replace(/\s+/g, " ").trim().slice(0, 240);
}

const columnValueFields = `
  id
  text
  value
  type
  ... on MirrorValue {
    display_value
    mirrored_items {
      linked_item { id name }
    }
  }
  ... on BoardRelationValue {
    display_value
    linked_item_ids
    linked_items { id name }
    updated_at
  }
`;

const itemFields = `
  id
  name
  url
  group { id title }
  column_values { ${columnValueFields} }
  updates { id text_body body created_at }
  subitems {
    id
    name
    url
    column_values { ${columnValueFields} }
    updates { id text_body body created_at }
  }
`;

function dataRecord(response: { data?: unknown; errors?: Array<{ message?: string }> }): Record<string, unknown> {
  if (response.errors?.length) {
    throw new Error(response.errors.map((error) => error.message ?? "monday API error").join("; "));
  }

  if (!response.data || typeof response.data !== "object") {
    throw new Error("monday API returned no data.");
  }

  return response.data as Record<string, unknown>;
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  return /rate|cursor|timeout|temporar/i.test(error.message);
}

function shouldReducePageSize(error: unknown): boolean {
  return error instanceof Error
    && /complexity|budget|request timed out|gateway timeout|internal server error|dependencyunreachable|graphql validation errors?/i.test(error.message);
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

async function queryWithRetry(
  api: MondayApi,
  query: string,
  variables: Record<string, unknown>,
  logContext: LogContext,
  retries = 2
): Promise<Record<string, unknown>> {
  let attempt = 0;

  while (true) {
    try {
      return dataRecord(await api(query, { variables }));
    } catch (error) {
      if (attempt >= retries || !isRetryable(error)) {
        throw error;
      }

      attempt += 1;
      emitLog(logContext.onLog, logContext.stage, "warning", "Retrying monday API request", {
        ...logContext.details,
        attempt,
        error: safeErrorMessage(error)
      });
      await pause(500 * attempt);
    }
  }
}

async function queryWithAdaptiveLimit(
  api: MondayApi,
  query: string,
  variables: Record<string, unknown>,
  initialLimit: number,
  logContext: LogContext
): Promise<{ data: Record<string, unknown>; limit: number }> {
  let limit = initialLimit;

  while (true) {
    try {
      return {
        data: await queryWithRetry(api, query, { ...variables, limit }, logContext),
        limit
      };
    } catch (error) {
      if (!shouldReducePageSize(error) || limit <= 25) {
        emitLog(logContext.onLog, logContext.stage, "error", "monday API request failed", {
          ...logContext.details,
          limit,
          error: safeErrorMessage(error)
        });
        throw error;
      }

      const nextLimit = Math.max(25, Math.floor(limit / 2));
      emitLog(logContext.onLog, logContext.stage, "warning", "Reduced page size after monday API error", {
        ...logContext.details,
        previousLimit: limit,
        nextLimit,
        error: safeErrorMessage(error)
      });
      limit = nextLimit;
    }
  }
}

function parseColumnValue(raw: unknown): unknown {
  if (typeof raw !== "string") {
    return raw;
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function normalizeColumns(columns: ApiColumn[] | undefined): DsarColumn[] {
  return (columns ?? []).map((column) => ({
    id: column.id,
    title: column.title,
    type: column.type
  }));
}

function columnMap(columns: DsarColumn[]): Map<string, DsarColumn> {
  return new Map(columns.map((column) => [column.id, column]));
}

function normalizeColumnValue(value: ApiColumnValue, columns: Map<string, DsarColumn>): DsarColumnValue {
  const column = columns.get(value.id);

  return {
    id: value.id,
    title: column?.title ?? value.id,
    type: value.type ?? column?.type ?? "",
    text: value.text ?? "",
    value: parseColumnValue(value.value),
    displayValue: value.display_value ?? null,
    linkedItems: (value.linked_items ?? []).map((item) => ({ id: item.id, name: item.name })),
    mirroredItems: (value.mirrored_items ?? []).map((item) => ({
      linkedItem: item.linked_item ? { id: item.linked_item.id, name: item.linked_item.name } : undefined,
      valueText: valueToText(item.mirrored_value)
    })),
    updatedAt: value.updated_at ?? null
  };
}

function normalizeUpdate(update: ApiUpdate): DsarUpdate {
  return {
    id: update.id,
    text: update.text_body ?? update.body ?? "",
    createdAt: update.created_at ?? null
  };
}

function normalizeItem(item: ApiItem, columns: Map<string, DsarColumn>): DsarItem {
  return {
    id: item.id,
    name: item.name,
    url: item.url,
    groupTitle: item.group?.title,
    columnValues: (item.column_values ?? []).map((value) => normalizeColumnValue(value, columns)),
    updates: (item.updates ?? []).map(normalizeUpdate),
    subitems: (item.subitems ?? []).map((subitem) => normalizeItem(subitem, columns))
  };
}

function normalizeBoard(board: ApiBoard): DsarBoard {
  const columns = normalizeColumns(board.columns);
  const byColumnId = columnMap(columns);

  return {
    id: board.id,
    name: board.name,
    columns,
    items: (board.items_page?.items ?? []).map((item) => normalizeItem(item, byColumnId))
  };
}

async function fetchBoardSummaries(
  api: MondayApi,
  boardLimit: number,
  maxBoardPages: number,
  onLog?: MondayScanOptions["onLog"]
): Promise<ApiBoardSummary[]> {
  const summaries: ApiBoardSummary[] = [];
  const seenBoardIds = new Set<string>();
  let pageLimit = boardLimit;

  for (let page = 1; page <= maxBoardPages; page += 1) {
    const result = await queryWithAdaptiveLimit(api, `
      query BoardSummaries($limit: Int!, $page: Int!) {
        boards(limit: $limit, page: $page) {
          id
          name
        }
      }
    `, { page }, pageLimit, {
      stage: "board-discovery",
      details: { page },
      onLog
    });
    const data = result.data;
    pageLimit = result.limit;

    const boards = data.boards;
    if (!Array.isArray(boards) || boards.length === 0) {
      break;
    }

    const newBoards = (boards as ApiBoardSummary[]).filter((board) => {
      if (seenBoardIds.has(board.id)) {
        return false;
      }

      seenBoardIds.add(board.id);
      return true;
    });
    summaries.push(...newBoards);
    emitLog(onLog, "board-discovery", "info", "Board discovery page loaded", {
      page,
      pageLimit,
      returnedBoards: boards.length,
      newBoards: newBoards.length
    });

    if (newBoards.length === 0) {
      break;
    }

    if (boards.length < pageLimit) {
      break;
    }
  }

  return summaries;
}

async function fetchBoardItems(
  api: MondayApi,
  summary: ApiBoardSummary,
  itemLimit: number,
  onLog?: MondayScanOptions["onLog"]
): Promise<DsarBoard> {
  const firstResult = await queryWithAdaptiveLimit(api, `
    query BoardItems($boardId: [ID!]!, $limit: Int!) {
      boards(ids: $boardId) {
        id
        name
        columns { id title type }
        items_page(limit: $limit) {
          cursor
          items { ${itemFields} }
        }
      }
    }
  `, { boardId: [summary.id] }, itemLimit, {
    stage: "board-items",
    details: { boardId: summary.id },
    onLog
  });
  const firstPage = firstResult.data;
  let pageLimit = firstResult.limit;

  const boards = firstPage.boards;
  if (!Array.isArray(boards) || !boards[0]) {
    throw new Error(`Board ${summary.name} was not found or access is missing.`);
  }

  const board = boards[0] as ApiBoard;
  const normalized = normalizeBoard(board);
  let cursor = board.items_page?.cursor ?? null;
  let itemPage = 1;

  emitLog(onLog, "board-items", "info", "First item page loaded", {
    boardId: summary.id,
    itemPage,
    itemLimit: pageLimit,
    items: normalized.items.length,
    hasNextPage: Boolean(cursor)
  });

  while (cursor) {
    itemPage += 1;
    const nextResult = await queryWithAdaptiveLimit(api, `
      query NextItems($cursor: String!, $limit: Int!) {
        next_items_page(cursor: $cursor, limit: $limit) {
          cursor
          items { ${itemFields} }
        }
      }
    `, { cursor }, pageLimit, {
      stage: "item-pagination",
      details: { boardId: summary.id, itemPage },
      onLog
    });
    const nextPage = nextResult.data;
    pageLimit = nextResult.limit;

    const next = nextPage.next_items_page as ApiItemsPage | undefined;
    const nextItems = (next?.items ?? []).map((item) => normalizeItem(item, columnMap(normalized.columns)));
    normalized.items.push(...nextItems);
    cursor = next?.cursor ?? null;
    emitLog(onLog, "item-pagination", "info", "Additional item page loaded", {
      boardId: summary.id,
      itemPage,
      itemLimit: pageLimit,
      items: nextItems.length,
      hasNextPage: Boolean(cursor)
    });
  }

  return normalized;
}

export async function scanMondayAccount(api: MondayApi, options: MondayScanOptions = {}): Promise<DsarBoard[]> {
  const boardLimit = Math.min(100, Math.max(1, options.boardLimit ?? 100));
  const itemLimit = Math.min(500, Math.max(1, options.itemLimit ?? 500));
  const maxBoardPages = options.maxBoardPages === undefined
    ? Number.POSITIVE_INFINITY
    : Math.max(1, options.maxBoardPages);
  emitLog(options.onLog, "scan", "info", "Scan started", {
    boardLimit,
    itemLimit,
    maxBoardPages: Number.isFinite(maxBoardPages) ? maxBoardPages : "all"
  });

  try {
    const summaries = await fetchBoardSummaries(api, boardLimit, maxBoardPages, options.onLog);
    emitLog(options.onLog, "board-discovery", "success", "Board discovery completed", {
      boards: summaries.length
    });

    const boards: DsarBoard[] = [];
    for (const [index, summary] of summaries.entries()) {
      const position = index + 1;
      options.onProgress?.({ completed: index, total: summaries.length, boardName: summary.name });
      emitLog(options.onLog, "board-items", "info", "Loading board", {
        boardId: summary.id,
        position,
        totalBoards: summaries.length
      });
      const board = await fetchBoardItems(api, summary, itemLimit, options.onLog);
      boards.push(board);
      emitLog(options.onLog, "board-items", "success", "Board loaded", {
        boardId: summary.id,
        position,
        totalBoards: summaries.length,
        items: board.items.length
      });
      options.onProgress?.({ completed: position, total: summaries.length, boardName: summary.name });
    }

    emitLog(options.onLog, "scan", "success", "Scan completed", {
      boards: boards.length,
      items: boards.reduce((total, board) => total + board.items.length, 0)
    });
    return boards;
  } catch (error) {
    emitLog(options.onLog, "scan", "error", "Scan failed", {
      error: safeErrorMessage(error)
    });
    throw error;
  }
}
