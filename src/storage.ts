import DOMPurify from "dompurify";

export type MondayStorageLike = {
  getItem(key: string): Promise<{ data?: { value?: unknown } }>;
  setItem(key: string, value: string): Promise<unknown>;
  deleteItem?(key: string): Promise<unknown>;
};

export function sanitizeText(value: string): string {
  return Array.from(DOMPurify.sanitize(value, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }))
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127);
    })
    .join("");
}

function sanitizeForStorage(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeText(value);
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeForStorage);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [key, sanitizeForStorage(nested)])
    );
  }

  return value;
}

export async function loadJson<T>(storage: MondayStorageLike, key: string, fallback: T): Promise<T> {
  const response = await storage.getItem(key);
  const value = response.data?.value;
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  if (typeof value === "string") {
    return JSON.parse(value) as T;
  }

  return value as T;
}

export async function saveJson<T>(storage: MondayStorageLike, key: string, value: T): Promise<void> {
  await storage.setItem(key, JSON.stringify(sanitizeForStorage(value)));
}

export async function deleteJson(storage: MondayStorageLike, key: string): Promise<void> {
  if (storage.deleteItem) {
    await storage.deleteItem(key);
    return;
  }

  await storage.setItem(key, "");
}
