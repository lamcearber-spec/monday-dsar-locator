import type { DsarSearchProfile } from "./types";

const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

function objectText(value: Record<string, unknown>, seen: WeakSet<object>): string {
  const preferred = ["text", "label", "name", "title", "email", "phone", "display_value"];
  const parts: string[] = [];

  for (const key of preferred) {
    const nested = value[key];
    if (nested !== undefined && nested !== null) {
      parts.push(valueToText(nested, seen));
    }
  }

  if (parts.length > 0) {
    return parts.join(" ");
  }

  return Object.values(value).map((nested) => valueToText(nested, seen)).join(" ");
}

export function valueToText(value: unknown, seen = new WeakSet<object>()): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((nested) => valueToText(nested, seen)).filter(Boolean).join(" ");
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "";
    }

    seen.add(value);
    return objectText(value as Record<string, unknown>, seen);
  }

  return "";
}

export function normalizeText(value: unknown): string {
  return valueToText(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeEmail(value: unknown): string | undefined {
  const match = valueToText(value).match(emailPattern);
  return match?.[0].toLowerCase();
}

export function normalizePhone(value: unknown): string | undefined {
  const digits = valueToText(value).replace(/\D+/g, "");
  if (digits.length < 6) {
    return undefined;
  }

  if (digits.startsWith("00") && digits.length > 8) {
    return digits.slice(2);
  }

  return digits;
}

export function buildSearchProfile(identifier: string): DsarSearchProfile {
  const raw = identifier.trim();

  return {
    raw,
    normalizedText: normalizeText(raw),
    email: normalizeEmail(raw),
    phone: normalizePhone(raw)
  };
}

export function escapeHtml(value: unknown): string {
  return valueToText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function csvCell(value: unknown): string {
  const text = valueToText(value).replace(/\r?\n/g, " ");
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, "\"\"")}"`;
  }

  return text;
}

export function snippetFor(value: unknown, profile: DsarSearchProfile, radius = 56): string {
  const text = valueToText(value).replace(/\s+/g, " ").trim();
  const normalized = normalizeText(text);
  const needle = profile.email ?? profile.phone ?? profile.normalizedText;
  const normalizedNeedle = profile.phone ? profile.phone : normalizeText(needle);
  const index = normalized.indexOf(normalizedNeedle);

  if (index < 0 || text.length <= radius * 2) {
    return text.slice(0, radius * 2);
  }

  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + normalizedNeedle.length + radius);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < text.length ? "..." : "";

  return `${prefix}${text.slice(start, end)}${suffix}`;
}
