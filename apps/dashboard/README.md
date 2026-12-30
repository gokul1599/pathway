# Pathway Web Dashboard

Isolated Next.js App Router web dashboard for **Pathway**, reusing Pathway's existing remote GitHub scanning engine directly from `dist/`.

## Run Locally

From the repository root:

```bash
npm install
npm run build
npm --prefix apps/dashboard install
npm run dev:dashboard
```

Open `http://localhost:3000`.

## Environment Configuration

Optional server-side token for private repositories or higher GitHub API rate limits (see `.env.example`):

```env
GITHUB_TOKEN=your_read_only_token
```

Never prefix `GITHUB_TOKEN` with `NEXT_PUBLIC_`. The token is never sent to browser code or persisted in `localStorage`.

## Scripts

- `npm run dev:dashboard` — Start dev server on `http://localhost:3000`
- `npm run build:dashboard` — Build root core library + Next.js production bundle
- `npm run typecheck:dashboard` — Strict TypeScript check
- `npm run test:dashboard` — Offline Vitest tests for API security, rate limits, scanner reuse, and local history

## Local History

Recent scan summaries (max 10) are stored locally in the user's browser `localStorage`. No database or cloud sync is used. Tokens and raw file contents are never stored.
