// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";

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
  });
});
