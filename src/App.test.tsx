// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const runtimeState = vi.hoisted(() => ({
  embedded: false,
  runtime: null as null | {
    api: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    storage: {
      instance: {
        getItem: ReturnType<typeof vi.fn>;
        setItem: ReturnType<typeof vi.fn>;
        deleteItem: ReturnType<typeof vi.fn>;
      };
    };
  }
}));

vi.mock("./monday/runtime", () => ({
  isEmbeddedInMonday: () => runtimeState.embedded,
  createMondayRuntime: () => runtimeState.runtime
}));

beforeEach(() => {
  runtimeState.embedded = false;
  runtimeState.runtime = null;
});

afterEach(() => cleanup());

describe("App", () => {
  it("runs a fixture DSAR scan without monday", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "GDPR DSAR Locator" })).toBeInTheDocument();
    expect(screen.getByLabelText("Identifier")).toHaveValue("maria@example.com");

    await userEvent.click(screen.getByRole("button", { name: "Run scan" }));

    await waitFor(() => {
      expect(screen.getByText("4 appearances found")).toBeInTheDocument();
      expect(screen.getByText("Mirror/connect")).toBeInTheDocument();
    });

    expect(screen.getAllByText("maria@example.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/CRM Mirror/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();
    expect(screen.getByText(/all boards in every workspace/i)).toBeInTheDocument();
  });

  it("blocks viewer users with a descriptive monday API message", async () => {
    runtimeState.embedded = true;
    runtimeState.runtime = createRuntime({ user: { isViewOnly: true, isGuest: false } });

    render(<App />);

    expect(await screen.findByText(/viewers cannot run gdpr dsar locator/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run scan" })).toBeDisabled();
  });

  it("blocks guest users with a descriptive monday API message", async () => {
    runtimeState.embedded = true;
    runtimeState.runtime = createRuntime({ user: { isViewOnly: false, isGuest: true } });

    render(<App />);

    expect(await screen.findByText(/guests cannot run gdpr dsar locator/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run scan" })).toBeDisabled();
  });

  it("reports scan progress and records the first value-created event", async () => {
    runtimeState.embedded = true;
    runtimeState.runtime = createRuntime({ account: { slug: "radom" } });

    render(<App />);
    expect(await screen.findByText("Ready")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Run scan" }));

    await waitFor(() => {
      expect(runtimeState.runtime?.execute).toHaveBeenCalledWith("valueCreatedForUser");
    });
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText(/1 of 1 boards scanned/i)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Scan diagnostics" })).toBeInTheDocument();
    expect(screen.getByText("Scan completed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Clear diagnostics" })).toBeEnabled();
  });

  it("lets users delete retained reports from monday storage", async () => {
    runtimeState.embedded = true;
    runtimeState.runtime = createRuntime({ account: { slug: "radom" } });

    render(<App />);
    expect(await screen.findByText("Ready")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Run scan" }));
    await screen.findByRole("button", { name: "Clear reports" });

    await userEvent.click(screen.getByRole("button", { name: "Clear reports" }));

    expect(runtimeState.runtime.storage.instance.deleteItem).toHaveBeenCalledWith("dsar:reports:v1");
    expect(screen.getByText("No retained reports.")).toBeInTheDocument();
  });
});

function createRuntime(context: Record<string, unknown>) {
  const responses = [
    { data: { boards: [{ id: "b1", name: "Requests", columns: [] }] } },
    {
      data: {
        boards: [{ id: "b1", name: "Requests", columns: [], items_page: { cursor: null, items: [] } }]
      }
    }
  ];

  return {
    api: vi.fn(async () => responses.shift() ?? { data: { boards: [] } }),
    execute: vi.fn(async () => ({})),
    get: vi.fn(async () => ({ data: context })),
    storage: {
      instance: {
        getItem: vi.fn(async () => ({ data: { value: null } })),
        setItem: vi.fn(async () => ({})),
        deleteItem: vi.fn(async () => ({}))
      }
    }
  };
}
