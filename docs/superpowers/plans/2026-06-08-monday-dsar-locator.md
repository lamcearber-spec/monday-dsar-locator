# monday DSAR Locator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a read-only monday.com marketplace app that finds data-subject appearances across boards and exports a GDPR DSAR evidence pack.

**Architecture:** Keep the DSAR scan engine pure and tested, with a thin monday GraphQL adapter for board/item/update enumeration. The React app runs in fixture mode locally and in monday iframe mode with `monday-sdk-js`, storing only generated report history in monday instance storage.

**Tech Stack:** React, TypeScript, Vite, Vitest, Testing Library, monday-sdk-js, lucide-react.

---

### Task 1: Scaffold and Metadata

**Files:**
- Modify: `package.json`
- Modify: `README.md`
- Modify: `public/privacy.html`
- Modify: `public/support.html`
- Modify: `public/terms.html`

- [x] **Step 1: Rename the copied app metadata**

Set `package.json` name to `monday-dsar-locator` and update README/deployment language to `GDPR DSAR Locator`.

- [x] **Step 2: Replace public support/legal pages**

Use copy that says the app is read-only, does not delete or mutate monday data, and stores no PII outside generated reports retained in monday app storage.

- [x] **Step 3: Run metadata smoke check**

Run: `rg -n "old product name|write-only mismatch" .`

Expected: no product-facing rollup references remain outside migration notes or lockfile package metadata.

### Task 2: DSAR Scan Engine

**Files:**
- Delete: `src/rollup/*`
- Create: `src/dsar/types.ts`
- Create: `src/dsar/normalize.ts`
- Create: `src/dsar/scanner.ts`
- Create: `src/dsar/report.ts`
- Test: `src/dsar/normalize.test.ts`
- Test: `src/dsar/scanner.test.ts`
- Test: `src/dsar/report.test.ts`

- [x] **Step 1: Add core DSAR types**

Define `DsarBoard`, `DsarItem`, `DsarColumnValue`, `DsarUpdate`, `DsarSearch`, `DsarHit`, and `DsarReport`.

- [x] **Step 2: Implement normalization tests**

Cover lowercased emails, digit-only phone normalization, whitespace-folded text, and identifier token extraction.

- [x] **Step 3: Implement scanner tests**

Cover exact email hit, phone hit, substring name hit, update hit, mirror display hit, board relation linked-item hit, subitem hit, and duplicate mirror-source collapse.

- [x] **Step 4: Implement scan engine**

Match against item names, column text/value/display values, mirror `display_value`, linked item names, subitems, and updates. Return source/location metadata and snippets, without mutating input data.

- [x] **Step 5: Implement report exports**

Generate a CSV string and regulator-facing HTML report string with summary, appearance map, and erasure checklist.

### Task 3: monday GraphQL Adapter

**Files:**
- Replace: `src/monday/client.ts`
- Keep: `src/monday/runtime.ts`
- Test: `src/monday/client.test.ts`

- [x] **Step 1: Query board pages**

Use `boards(limit: 100)` and per-board `items_page(limit: 500)` with `next_items_page(cursor, limit: 500)`.

- [x] **Step 2: Include typed column fragments**

Request `column_values { id text value type ... on MirrorValue { display_value mirrored_items { linked_item { id name } } } ... on BoardRelationValue { display_value linked_item_ids linked_items { id name } } }`.

- [x] **Step 3: Include item updates and subitems**

Request item `updates { id text_body created_at }` and `subitems { id name column_values { ... } updates { ... } }` where the API allows it.

- [x] **Step 4: Handle API errors and pagination**

Throw joined GraphQL errors, re-query from the start if a cursor fails, and expose a `scanMondayAccount(api, options)` helper that returns normalized boards.

### Task 4: Review-Native UI

**Files:**
- Replace: `src/App.tsx`
- Replace: `src/App.css`
- Replace: `src/fixtures.ts`
- Modify: `src/index.css`
- Test: `src/App.test.tsx`

- [x] **Step 1: Build fixture-first UI**

Render a compact operational app with one identifier input, `Run scan`, summary counters, hit table, report history, CSV download, and printable report.

- [x] **Step 2: Preserve read-only trust**

Surface read-only status, exact scopes, and "manual erasure checklist" language without claiming legal certification.

- [x] **Step 3: Add local fixture coverage**

Fixture data must include mirror/connect columns, subitems, updates, email, phone, and name matches.

- [x] **Step 4: Test user flow**

Verify the default fixture scan renders report counters and a hit for `maria@example.com`.

### Task 5: Verification and Commit

**Files:**
- All project files

- [x] **Step 1: Install dependencies**

Run: `pnpm install`

- [x] **Step 2: Run tests**

Run: `pnpm test`

- [x] **Step 3: Run lint**

Run: `pnpm lint`

- [x] **Step 4: Run build**

Run: `pnpm build`

- [x] **Step 5: Initialize git and commit**

Run: `git init`, `git add -A`, `git commit -m "feat: build monday dsar locator"`

- [x] **Step 6: Confirm clean state**

Run: `git status --short`

Expected: no output.
