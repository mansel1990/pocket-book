# Prompt for Cursor

Build Pocketbook, a family budget app, in this repo.

Read these first, fully, before writing code:
1. `docs/PRD.md`: the spec. It is the source of truth for scope, import rules, categories, definitions, design tokens, data model and API.
2. `docs/mockup/pocketbook-mockup.html`: the clickable mock-up. Open it in a browser. Match its screens, copy, colours, spacing and behaviour (view switch, who-paid split bars, pace mark, "behind" state, category sheet, review cards). It embeds real data; use it only as a visual reference.
3. `docs/reference/axio_pdf.py`: an Axio PDF reader already checked against the CSV export. Reuse its logic in the import function.
4. `C:\Projects\dad-bod`: copy its structure and conventions exactly: `api/` (Vercel functions, `_lib/` helpers for db, http, errors, jwt, password, zod schemas), `db/` (client.ts, migrate.ts with one schema and a schema_migrations table, numbered SQL migrations), `shared/`, `app/` (Expo SDK 57, expo-router, expo-sqlite, expo-secure-store, EAS), `vercel.json`, `.env.example`, `vitest`, README style. Username + password auth is in `dad-bod/api/auth/password.ts` and `db/migrations/002_password_auth.sql`.

Rules:
- Database schema is `pocketbook` only; the migration script must refuse changes outside it (as dad-bod does). The Neon database is shared with other apps.
- The import parser is a Vercel Python function `api/import.py` (pdfplumber + csv). Everything else is TypeScript.
- Axio links: download server-side, and only accept `https://storage.googleapis.com/walnut_reports/...`.
- Light theme by default, Manrope font, tokens from the PRD's Design table in `shared/theme.ts`.
- Android only. Register a share intent for text links, CSV and PDF.
- Never commit anything in `fixtures/private/` or `docs/mockup/` (already in .gitignore).

Work in this order and stop for my review after each step:
1. Scaffold: package.json, tsconfig, vercel.json, .env.example, db client + migrate, README.
2. Migration `001_init.sql` with the PRD data model; families with invite codes; unique `(family_id, user_id, import_key)`.
3. Auth (`/api/auth/password` with optional invite_code) and `/api/me` with each member's coverage date.
4. `api/import.py` + rules engine + review items. Write tests with the files in `fixtures/private/`:
   - `sanjay.csv` and `sanjay.pdf` must give the same 1,349 rows and the same expense total (₹12,95,925.39 before rules).
   - `mithila.pdf` must give 2,102 rows.
   - Importing the same file twice adds 0 rows; importing an overlapping 3-month export only adds new rows.
   - Rent, Veena, investments, transfers between Sanjay and Mithila, loan and ₹0 rules as in the PRD.
5. Read APIs: summary, trends, habits, regulars, transactions, review; with the PRD definitions (usual by day N, forecast, last 3 vs 3 before, behind state).
6. Expo app: sign-in/sign-up with invite code, Home, Trends (with category sheet), Habits, Regulars, Import (share, paste, file) and review.
7. EAS build profile for an Android APK, and deploy notes.

If anything in the PRD is unclear or conflicts with the mock-up, ask me instead of guessing.
