# Pocketbook

A family budget app: each person exports from Axio, Pocketbook cleans the rows with household rules, and shows one family view plus each person's view. Android only, sideloaded APK. Same stack and layout as Dad Bod.

- `docs/PRD.md`: what it does and why
- `docs/DESIGN.md`: colours, type, and the one-action-per-screen rule
- `docs/CURSOR_PROMPT.md`: build order for Cursor
- `shared/`: categories, groups, rules, theme. This is the only copy; the API and the app both use it.
- `api/`: Vercel functions (`auth/password`, `me`, `import`, summary, trends, habits, regulars, transactions, review). Helpers are in `api/_lib/`. The import parser is `api/import.py` (pdfplumber + csv).
- `db/migrations/`: schema `pocketbook` only (Neon is shared with other apps)
- `app/`: the Expo app (`com.sanjay.pocketbook`)

## Setup

Node 22.

```powershell
copy .env.example .env      # fill in the values below
npm install
npm test
npm run migrate
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon connection string (same database as Dad Bod; schema `pocketbook` only) |
| `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |

Add the same variables in the Vercel project settings, then deploy (`npx vercel --prod`, or push to `main` once the repo is connected). `requirements.txt` at the repo root lists `pdfplumber` for the Python import function.

For the Android app, set `EXPO_PUBLIC_API_BASE_URL` to this Vercel project's URL (see `app/.env.example` once the app is scaffolded).

## API

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/auth/password` | `{ mode: signin\|signup, username, password, name?, invite_code?, family_name? }` → `{ jwt, user, family }` |
| GET | `/api/me` | Bearer → user, family, members with coverage dates |
| POST | `/api/import` | Bearer. `{ url }` or multipart file → summary and review items |
| GET | `/api/review` | Bearer. Open review items |
| POST | `/api/review/:id` | Bearer. Answer; optional `{ make_rule }` |
| GET | `/api/summary` | Bearer. `?month=&view=` Home summary |
| GET | `/api/trends` | Bearer. `?view=` Trends |
| GET | `/api/habits` | Bearer. Habits |
| GET | `/api/regulars` | Bearer. Regulars and big one-offs |
| GET | `/api/transactions` | Bearer. `?category=&month=` Category sheet spends |
| PATCH | `/api/transactions/:id` | Bearer. `{ category, is_expense, apply_to_payee }` |

## Android app

From `app/`:

```powershell
npm install
copy .env.example .env      # set EXPO_PUBLIC_API_BASE_URL to this Vercel project
npx eas-cli login
npx eas-cli init            # writes extra.eas.projectId into app.config.ts
npx eas-cli build --profile preview --platform android
```

`preview` produces a sideload APK (`com.sanjay.pocketbook`), not a Play Store bundle. The same profile is what you send to a phone. A dev client is `npx eas-cli build --profile development --platform android`, then `npx expo start` on the same wifi.

Set `EXPO_PUBLIC_API_BASE_URL` for EAS as well (expo.dev → the project → Environment variables), for both `preview` and `development`. The share sheet accepts an Axio link, a CSV, or a PDF. Light is the default theme; Light / Dark is saved on the phone.

## Deploy

The API is this repo's Vercel project. `vercel.json` runs `npm run migrate:ci` on deploy, which applies `db/migrations` and refuses any change outside schema `pocketbook`.

1. Create or link the project: `npx vercel link`.
2. In the Vercel project settings, set `DATABASE_URL` (the same Neon database as Dad Bod) and `JWT_SECRET`.
3. Deploy with `npx vercel --prod`, or push `main` once the repo is connected. Do not commit `.env`, `fixtures/private/`, or `docs/mockup/`.
4. Python dependencies (`pdfplumber`, `psycopg`) come from the root `requirements.txt`. The import function is `api/import.py`.
5. Put the production URL in `EXPO_PUBLIC_API_BASE_URL`, then build the APK.

Axio links are downloaded on the server and only accepted when they start with `https://storage.googleapis.com/walnut_reports/`.
