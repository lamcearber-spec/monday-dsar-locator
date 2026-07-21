import { describe, expect, it } from "vitest";
// @vitest-environment jsdom
import { loadJson, saveJson } from "./storage";

describe("storage helpers", () => {
  it("returns a fallback when storage has no value", async () => {
    const storage = {
      async getItem() {
        return { data: { value: null } };
      },
      async setItem() {
        throw new Error("should not save");
      }
    };

    await expect(loadJson(storage, "missing", { enabled: false })).resolves.toEqual({ enabled: false });
  });

  it("parses string values and saves JSON strings", async () => {
    const writes: unknown[] = [];
    const storage = {
      async getItem() {
        return { data: { value: "{\"enabled\":true}" } };
      },
      async setItem(_key: string, value: unknown) {
        writes.push(value);
        return { data: { value } };
      }
    };

    await expect(loadJson(storage, "config", { enabled: false })).resolves.toEqual({ enabled: true });
    await saveJson(storage, "config", { enabled: true });
    expect(writes).toEqual(["{\"enabled\":true}"]);
  });

  it("removes active markup and control characters before writing nested values", async () => {
    const writes: unknown[] = [];
    const storage = {
      async getItem() {
        return { data: { value: null } };
      },
      async setItem(_key: string, value: unknown) {
        writes.push(value);
        return { data: { value } };
      }
    };

    await saveJson(storage, "reports", {
      query: '<script>alert("x")</script><b>maria@example.com</b>',
      hits: [{ valueSnippet: "safe\u0000 text" }]
    });

    expect(JSON.parse(String(writes[0]))).toEqual({
      query: "maria@example.com",
      hits: [{ valueSnippet: "safe text" }]
    });
  });
});
