export type DsarColumn = {
  id: string;
  title: string;
  type: string;
};

export type DsarLinkedItem = {
  id: string;
  name: string;
  boardId?: string;
};

export type DsarMirroredItem = {
  linkedItem?: DsarLinkedItem;
  valueText?: string;
};

export type DsarColumnValue = {
  id: string;
  title?: string;
  type?: string;
  text?: string | null;
  value?: unknown;
  displayValue?: string | null;
  linkedItems?: DsarLinkedItem[];
  mirroredItems?: DsarMirroredItem[];
  updatedAt?: string | null;
};

export type DsarUpdate = {
  id: string;
  text: string;
  createdAt?: string | null;
};

export type DsarItem = {
  id: string;
  name: string;
  url?: string;
  groupTitle?: string;
  columnValues: DsarColumnValue[];
  updates?: DsarUpdate[];
  subitems?: DsarItem[];
};

export type DsarBoard = {
  id: string;
  name: string;
  workspaceName?: string;
  columns: DsarColumn[];
  items: DsarItem[];
};

export type DsarSearchProfile = {
  raw: string;
  normalizedText: string;
  email?: string;
  phone?: string;
};

export type DsarMatchType = "email" | "phone" | "name";

export type DsarSourceKind = "item" | "column" | "mirror" | "relation" | "update" | "subitem";

export type DsarHit = {
  id: string;
  matchType: DsarMatchType;
  sourceKind: DsarSourceKind;
  boardId: string;
  boardName: string;
  itemId: string;
  itemName: string;
  itemUrl?: string;
  parentItemId?: string;
  parentItemName?: string;
  columnId?: string;
  columnTitle?: string;
  updateId?: string;
  sourceItemId?: string;
  sourceItemName?: string;
  valueSnippet: string;
  timestamp: string;
  manualAction: string;
  dedupeKey: string;
};

export type DsarReportSummary = {
  boardsScanned: number;
  itemsScanned: number;
  hits: number;
  emailHits: number;
  phoneHits: number;
  nameHits: number;
  mirrorOrRelationHits: number;
  updateHits: number;
};

export type DsarReport = {
  id: string;
  generatedAt: string;
  query: string;
  search: DsarSearchProfile;
  summary: DsarReportSummary;
  hits: DsarHit[];
};
