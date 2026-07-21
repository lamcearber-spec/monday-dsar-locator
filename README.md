# GDPR DSAR Locator

A read-only monday.com Board View app that locates data-subject appearances across boards and produces a timestamped GDPR DSAR evidence pack.

## Stack

- React + TypeScript + Vite
- `monday-sdk-js` for context, GraphQL, and `monday.storage.instance`
- Vitest + Testing Library
- Client-only report generation for CSV and printable HTML/PDF workflows
- DOMPurify sanitization before reports are written to monday app storage

## Product Scope

The app searches item names, column values, subitems, updates, mirror columns, and connect-board columns for a single identifier: name, email, phone, or free-text. It returns an appearance map plus a manual erasure checklist. It never deletes or modifies monday.com data.

## Local Development

```bash
pnpm install
pnpm dev
```

Outside monday, the app uses fixture boards with email, phone, update, subitem, mirror, and connect-board matches. Inside monday, it uses monday GraphQL pagination with `items_page` and `next_items_page`.

## Verification

```bash
pnpm test
pnpm lint
pnpm build
```

## monday App Setup

1. Create a monday app named `GDPR DSAR Locator`.
2. Add a Board View feature and set the Custom URL to the deployed app URL.
3. Request only read scopes:
   - `boards:read`
   - `account:read`
   - updates read access, if shown separately in monday's scope picker
4. Do not request any write scope.
5. In marketplace review notes, state that generated reports are retained only in monday app storage as the audit trail.
6. The app emits monday's `valueCreatedForUser` event after a successful report is generated.

## Runtime And Data Handling

- The Vercel deployment serves a static React frontend; the app has no Radom UG backend or external customer database.
- Scans cover all boards and workspaces exposed by monday's read API to the installing user.
- Viewer users receive a descriptive block because monday does not provide API access to viewers.
- Report history is limited to 12 entries in `monday.storage.instance` and can be cleared from the app.
- User and board text is sanitized before storage; React and the report exporter encode output before rendering.

## Marketplace Positioning

Search terms to carry in listing copy: GDPR, DSAR, data subject request, right to erasure, personal data finder, mirror columns, connect boards, evidence pack.

Pricing should use monday-native billing:

- Starter: $39/month, limited scans and watermarked report.
- Pro: $79/month, unlimited reports, CSV, printable evidence pack, full mirror/connect traversal.
- Compliance/Agency: $149/month, retained timestamped reports and scheduled re-scan framing.
