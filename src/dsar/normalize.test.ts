import { describe, expect, it } from "vitest";
import { buildSearchProfile, normalizeEmail, normalizePhone, normalizeText, valueToText } from "./normalize";

describe("DSAR normalization", () => {
  it("normalizes emails, phones, accents, and whitespace", () => {
    expect(normalizeEmail("  MARIA.KELLER@Example.COM  ")).toBe("maria.keller@example.com");
    expect(normalizePhone("+49 171 555 0199")).toBe("491715550199");
    expect(normalizeText("  María   Keller ")).toBe("maria keller");
  });

  it("extracts searchable text from monday-like JSON values", () => {
    expect(valueToText({ label: "Done", email: "maria@example.com" })).toBe("Done maria@example.com");
    expect(valueToText([{ name: "Maria" }, { text: "Deletion request" }])).toBe("Maria Deletion request");
  });

  it("builds a profile for exact identifiers", () => {
    expect(buildSearchProfile("maria@example.com")).toMatchObject({
      raw: "maria@example.com",
      normalizedText: "maria@example.com",
      email: "maria@example.com"
    });
  });
});
