import { buildSearchProfile, normalizePhone, normalizeText, snippetFor, valueToText } from "./normalize";
import type {
  DsarBoard,
  DsarColumnValue,
  DsarHit,
  DsarItem,
  DsarMatchType,
  DsarReport,
  DsarSearchProfile,
  DsarSourceKind,
  DsarUpdate
} from "./types";

type HitInput = Omit<DsarHit, "id" | "timestamp" | "manualAction" | "dedupeKey"> & {
  rawValue: unknown;
};

function countItems(items: DsarItem[]): number {
  return items.reduce((total, item) => total + 1 + countItems(item.subitems ?? []), 0);
}

function matchValue(value: unknown, profile: DsarSearchProfile): DsarMatchType | null {
  const text = valueToText(value);
  const normalized = normalizeText(text);
  const nameTerms = profile.normalizedText.split(/[^a-z0-9]+/).filter((term) => term.length >= 3);

  if (profile.email && normalized.includes(profile.email)) {
    return "email";
  }

  const candidatePhone = normalizePhone(text);
  if (profile.phone && candidatePhone?.includes(profile.phone)) {
    return "phone";
  }

  if (profile.normalizedText.length >= 3 && normalized.includes(profile.normalizedText)) {
    return "name";
  }

  if (!profile.email && !profile.phone && nameTerms.some((term) => normalized.includes(term))) {
    return "name";
  }

  return null;
}

function sourceKindForColumn(value: DsarColumnValue): DsarSourceKind {
  const type = normalizeText(value.type ?? "");
  if (type.includes("mirror") || (value.mirroredItems?.length ?? 0) > 0) {
    return "mirror";
  }

  if (type.includes("relation") || type.includes("connect") || (value.linkedItems?.length ?? 0) > 0) {
    return "relation";
  }

  return "column";
}

function manualActionFor(hit: HitInput): string {
  if (hit.sourceKind === "update") {
    return `Review update ${hit.updateId} on item ${hit.itemName}; if erasure is approved, edit or remove the update manually in monday.`;
  }

  if (hit.sourceKind === "mirror" && hit.sourceItemName) {
    return `Review source item ${hit.sourceItemName}; this mirror value is derived and should be corrected at the source.`;
  }

  if (hit.sourceKind === "relation" && hit.sourceItemName) {
    return `Review linked item ${hit.sourceItemName}; remove or update the relation/source record manually if erasure is approved.`;
  }

  if (hit.sourceKind === "item" || hit.sourceKind === "subitem") {
    return `Review the item name for ${hit.itemName}; rename or remove the item manually if erasure is approved.`;
  }

  return `Review column ${hit.columnTitle ?? hit.columnId ?? "value"} on item ${hit.itemName}; edit or clear it manually if erasure is approved.`;
}

function dedupeKeyFor(hit: HitInput, profile: DsarSearchProfile): string {
  const query = profile.email ?? profile.phone ?? profile.normalizedText;

  if ((hit.sourceKind === "mirror" || hit.sourceKind === "relation") && hit.sourceItemId) {
    return `source:${hit.sourceItemId}:${hit.columnId ?? ""}:${query}`;
  }

  return [
    hit.boardId,
    hit.parentItemId ?? "",
    hit.itemId,
    hit.sourceKind,
    hit.columnId ?? "",
    hit.updateId ?? "",
    normalizeText(hit.rawValue),
    query
  ].join("|");
}

function addHit(hits: DsarHit[], seen: Set<string>, hit: HitInput, profile: DsarSearchProfile, generatedAt: string): void {
  const dedupeKey = dedupeKeyFor(hit, profile);
  if (seen.has(dedupeKey)) {
    return;
  }

  const { rawValue: _rawValue, ...hitFields } = hit;
  void _rawValue;
  seen.add(dedupeKey);
  hits.push({
    ...hitFields,
    id: `hit-${hits.length + 1}`,
    timestamp: generatedAt,
    valueSnippet: snippetFor(hit.rawValue, profile),
    manualAction: manualActionFor(hit),
    dedupeKey
  });
}

function scanCandidate(
  hits: DsarHit[],
  seen: Set<string>,
  profile: DsarSearchProfile,
  generatedAt: string,
  candidate: HitInput
): void {
  const matchType = matchValue(candidate.rawValue, profile);
  if (!matchType) {
    return;
  }

  addHit(hits, seen, { ...candidate, matchType }, profile, generatedAt);
}

function scanUpdate(
  hits: DsarHit[],
  seen: Set<string>,
  profile: DsarSearchProfile,
  generatedAt: string,
  board: DsarBoard,
  item: DsarItem,
  update: DsarUpdate,
  parent?: DsarItem
): void {
  scanCandidate(hits, seen, profile, generatedAt, {
    matchType: "name",
    sourceKind: "update",
    boardId: board.id,
    boardName: board.name,
    itemId: item.id,
    itemName: item.name,
    itemUrl: item.url,
    parentItemId: parent?.id,
    parentItemName: parent?.name,
    updateId: update.id,
    rawValue: update.text,
    valueSnippet: ""
  });
}

function scanColumn(
  hits: DsarHit[],
  seen: Set<string>,
  profile: DsarSearchProfile,
  generatedAt: string,
  board: DsarBoard,
  item: DsarItem,
  column: DsarColumnValue,
  parent?: DsarItem
): void {
  const sourceKind = sourceKindForColumn(column);
  const hasStructuredSource =
    (sourceKind === "mirror" && (column.mirroredItems?.length ?? 0) > 0) ||
    (sourceKind === "relation" && (column.linkedItems?.length ?? 0) > 0);
  const base = {
    sourceKind,
    boardId: board.id,
    boardName: board.name,
    itemId: item.id,
    itemName: item.name,
    itemUrl: item.url,
    parentItemId: parent?.id,
    parentItemName: parent?.name,
    columnId: column.id,
    columnTitle: column.title ?? column.id,
    valueSnippet: ""
  };

  const scalarValues = hasStructuredSource ? [column.text, column.value] : [column.text, column.value, column.displayValue];

  for (const rawValue of scalarValues) {
    if (rawValue === undefined || rawValue === null || rawValue === "") {
      continue;
    }

    scanCandidate(hits, seen, profile, generatedAt, {
      ...base,
      matchType: "name",
      rawValue
    });
  }

  for (const linkedItem of column.linkedItems ?? []) {
    scanCandidate(hits, seen, profile, generatedAt, {
      ...base,
      matchType: "name",
      sourceKind: "relation",
      sourceItemId: linkedItem.id,
      sourceItemName: linkedItem.name,
      rawValue: linkedItem.name
    });
  }

  for (const mirroredItem of column.mirroredItems ?? []) {
    const rawValue = [mirroredItem.linkedItem?.name, mirroredItem.valueText].filter(Boolean).join(" ");
    scanCandidate(hits, seen, profile, generatedAt, {
      ...base,
      matchType: "name",
      sourceKind: "mirror",
      sourceItemId: mirroredItem.linkedItem?.id,
      sourceItemName: mirroredItem.linkedItem?.name,
      rawValue
    });
  }
}

function scanItem(
  hits: DsarHit[],
  seen: Set<string>,
  profile: DsarSearchProfile,
  generatedAt: string,
  board: DsarBoard,
  item: DsarItem,
  parent?: DsarItem
): void {
  scanCandidate(hits, seen, profile, generatedAt, {
    matchType: "name",
    sourceKind: parent ? "subitem" : "item",
    boardId: board.id,
    boardName: board.name,
    itemId: item.id,
    itemName: item.name,
    itemUrl: item.url,
    parentItemId: parent?.id,
    parentItemName: parent?.name,
    rawValue: item.name,
    valueSnippet: ""
  });

  for (const column of item.columnValues) {
    scanColumn(hits, seen, profile, generatedAt, board, item, column, parent);
  }

  for (const update of item.updates ?? []) {
    scanUpdate(hits, seen, profile, generatedAt, board, item, update, parent);
  }

  for (const subitem of item.subitems ?? []) {
    scanItem(hits, seen, profile, generatedAt, board, subitem, item);
  }
}

export function scanBoards(boards: DsarBoard[], identifier: string, generatedAt = new Date().toISOString()): DsarReport {
  const profile = buildSearchProfile(identifier);
  const hits: DsarHit[] = [];
  const seen = new Set<string>();

  for (const board of boards) {
    for (const item of board.items) {
      scanItem(hits, seen, profile, generatedAt, board, item);
    }
  }

  const emailHits = hits.filter((hit) => hit.matchType === "email").length;
  const phoneHits = hits.filter((hit) => hit.matchType === "phone").length;
  const nameHits = hits.filter((hit) => hit.matchType === "name").length;

  return {
    id: `dsar-${generatedAt.replace(/\D/g, "").slice(0, 14)}`,
    generatedAt,
    query: identifier.trim(),
    search: profile,
    hits,
    summary: {
      boardsScanned: boards.length,
      itemsScanned: boards.reduce((total, board) => total + countItems(board.items), 0),
      hits: hits.length,
      emailHits,
      phoneHits,
      nameHits,
      mirrorOrRelationHits: hits.filter((hit) => hit.sourceKind === "mirror" || hit.sourceKind === "relation").length,
      updateHits: hits.filter((hit) => hit.sourceKind === "update").length
    }
  };
}
