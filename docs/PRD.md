# Pocketbook: product spec

## Why

Sanjay and Mithila track spending in Axio, each on their own phone. Axio doesn't sync between phones, can't show the household together, and its trends and categories are thin. Pocketbook takes both people's Axio exports, cleans them with the household's own rules, and shows one family view plus each person's view, with analysis that explains what changed.

The app does not read SMS in v1. Axio keeps doing that; Pocketbook imports its exports.

## Users and families

- Sign-in is username + password, as in Dad Bod. No Google sign-in.
- Sign up asks for a display name and the name as it appears on bank rows (prefilled from the display name; two words or more is better). That bank name is stored in `bank_names`. An invite code joins that family. No code starts a new family; the family name defaults to "{name}'s family" and can be typed over (Sanjay's is "Family").
- Every user belongs to one family. Everything inside a family is visible to both members. There are no private transactions.
- The view switch and the copy use each member's display name and their colour. "Sanjay" and "Mithila" are this household, not hardcoded labels.
- The APK may be shared with Sanjay's brother. He signs up without a code and gets his own family. Families never see each other's data; every query filters by `family_id`.
- Android only, sideloaded APK. Not on the Play Store. Package name `com.sanjay.pocketbook`.

## Scope for v1

Four tabs: **Home, Trends, Habits, Regulars**. Import is reached from Home and from Android's Share menu. Account is reached by tapping the app icon on Home. Neither is a tab. There is no transactions tab; spends are reached through Trends.

1. **Home.** The month as far as the imports go.
   - Top line: app icon, month and date range ("December 1–14"), and one dot per member. A green tick means that person's import is current; coral means behind. Tapping the dots shows each person's last imported date.
   - View switch: Family, then each member by name. It applies to Home and Trends.
   - Spend card: amount spent so far, with a bar split in each person's colour and a mark for the usual spend by this day of the month. One line says over or under the usual, one line gives the forecast for month end ("Heading for about ₹2.25L by 31 Dec, usual month ₹2.48L").
   - By category: top categories this month, each bar split by who paid.
   - Main action: Import from Axio.
2. **Trends.** What changed and why.
   - Headline as a sentence: "Sep–Nov ran ₹3.01L a month, 26% above Jun–Aug (₹2.39L)".
   - One calm chart of monthly totals: earlier months in a soft tint, the three months being compared in full seafoam. No legend. Tapping a bar shows that month's total and its split by group (Home & bills, Food, Lifestyle, Family & care, Not sorted).
   - A line naming the two groups that rose most.
   - What moved: the six categories that changed most, last 3 months vs the 3 before, each with an 11-month sparkline and % change.
   - Tapping a category opens a sheet with its spends this month. Tapping a spend shows every Pocketbook category. "Always for this payee" is on by default; turning it off changes only that row.
3. **Habits.** Patterns that should change behaviour (family-wide, January through the last full month).
   - Eating out by month, peak highlighted ("October was the peak at ₹61K; a usual month is ₹36K").
   - Delivery apps by app (Swiggy, Blinkit, Zomato, Licious, Instamart, Zepto): total, order count, average order, and the split between meals and quick groceries.
   - Weekend day vs weekday spend on food, groceries, shopping and outings.
   - Small spends, always with the period: "In 11 months (Jan–Nov), 468 spends under ₹200 added up to ₹40K: about 43 a month".
   - Who pays for what: every category that has spend in that window, largest first, split by person.
4. **Regulars.** What repeats, and big one-offs.
   - Monthly cost of everything that repeats (quarterly payments counted as a third per month).
   - Detected regulars: same payee in 4+ months at about the same amount (within 10%), with frequency and category.
   - One question at a time for regulars it can't place, e.g. "Vivish Technologies, ₹23,695 every 3 months, filed under Bills. What is it for?" with Child studies / Bills / Something else. The answer becomes a payee rule.
   - Big one-offs (₹15K and over, excluding rent and family help) listed for the year and kept out of trend averages.
5. **Import.** See below.
6. **Account.** Family name, invite code, members with coverage dates, your own bank names and UPI handles (add and remove), Light / Dark (saved on the phone, default Light), and Sign out. Not a tab. Changing bank names or UPI handles reclassifies this family's unedited rows: a row that now matches a transfer stays in the table with `is_expense` false and category Uncategorised.

Later: web dashboard on the same Vercel project, budgets and alerts, SMS reading on both phones (then Axio can go), splitting shared costs.

## Import

### Getting the file in

Each person exports from Axio on their own phone (Money Manager → filter → date range → export, or Profile → Email Statements). The default range is **last 3 months**, any day of the month. Pocketbook accepts:

- **Share:** Axio's link or file shared to Pocketbook from the Android Share menu.
- **Paste:** an Axio link on the clipboard; the app offers to import it.
- **File:** a CSV or PDF picked from Downloads, or shared from an email attachment.

Axio links are signed Google Storage URLs that expire in about 12 hours. The server downloads them itself and accepts only `https://storage.googleapis.com/walnut_reports/...`.

### Reading the file

- CSV and PDF exports carry the same columns: `DATE, TIME, PLACE, AMOUNT, DR/CR, ACCOUNT, EXPENSE, INCOME, CATEGORY, TAGS, NOTE`.
- The PDF reader is checked against the CSV: Sanjay's PDF and CSV gave the same 1,349 rows and the same expense total (₹12,95,925.39).
- PDF quirks: merchant names cut at 15 characters; page 1 has a different layout from later pages; time and notes wrap onto two lines; some amounts have float noise.
- Amounts have thousands commas; empty cells are `'-`; account names may have double spaces (normalise).
- `docs/reference/axio_pdf.py` is the checked reference. Port its behaviour into `api/import.py`. Do not paste that file in as production code.

### Matching rows already imported

- Dates and times in the export are Asia/Kolkata.
- Key: date + time + amount + DR/CR + normalised account, plus an occurrence number for identical rows in the same file (two NSE ₹25,000 SIPs in one minute are both real).
- The merchant name is not part of the key, because PDF names are truncated.
- `payee_norm`: Unicode NFKC, uppercase, then any run that is not a letter or digit becomes a single space, then trim. Used for rules and transfer matching, not for the import key.
- New row: insert and apply the rules.
- Existing row not edited in Pocketbook: take Axio's latest category and expense flag.
- Existing row edited in Pocketbook: never overwritten.

### Rules applied on import

1. Axio's EXPENSE = No stays not an expense.
2. Category Investment is never spending, whatever the Axio flag says.
3. Transfers between members are dropped on import. A one-word bank name or UPI handle matches only when it is the whole `payee_norm`, or that payee with nothing after it except a UPI bank suffix (`OKAXIS`, `OKICICI`, `OKHDFCBANK`, `OKSBI`, `YBL`, `IBL`, `PAYTM`, `UPI`, and the like). Two or more words still match as whole tokens in order, so "Mithila Kannan" matches `MITHILA KANNAN` and `MITHILA KANNAN OKAXIS`, but not `MITHILA SERVICES`, and "Sanjay" does not match `SANJAY KUMAR` or `SANJAYKUMAR`. The names and handles live on the user and are edited on Account.
4. This household's rent, family-help, and loan rules are rows in `rules`, not hardcoded, so another family does not get them. Seed them with `scripts/seed-household-rules.ts` from `fixtures/private/household-rules.json`: `UPI FUNDS TRANSFER` ₹30–40K on day 1–3 → Rent; payee `RENT` → Rent; `VEENA KANNAN` and `VEENAKANN` → Family help; `NET BANKING` for exactly ₹1,00,000 → not an expense; `CANARA BANK` for ₹1,05,000–₹1,12,000 → not an expense. The most specific matching rule wins (more amount/day conditions, then the longer pattern).
5. Payee rules set by the user are the same kind of row and win over Axio's category when they are the best match.
6. Payee `CREDIT CARD BILL PAYMENT`, or Axio category `BILL PAYMENT`, is not spending. This is generic, for every family.
7. Income (salary, refunds, credits) is stored but never counted as spending.
8. ₹0 rows are dropped.

### Review list

After each import the app lists rows that look wrong, each answered once:

- Investment category marked as expense → "Is this an expense?"
- Transfer category marked as expense → "Which category?" (e.g. V3 Automotives ₹18,509 → One-time / yearly)
- Payment to a person over ₹10K with no category
- Investment-like names (Zerodha, NSE, Groww, mutual fund, SIP, insurance) marked as expense
- Uncategorised spends

Each answer can become a payee rule. The import ends with a summary such as "Last 3 months: 418 rows · 33 new · 4 updated · 3 to review".

### History

The first import covers Jan 2026 onwards. Categories before January are mostly empty in Axio.

## Categories

Rent · Bills · Groceries · Food & dining · Shopping · Travel · Health & pet · Fuel · Cricket · Work & AI · Entertainment · Family help · Child studies · One-time / yearly · Uncategorised

The category sheet lists all of these. Axio mapping: Food & Drinks → Food & dining; Trip, Travel, Mauritius → Travel; Work, AI → Work & AI; Yearly → One-time / yearly; Veena → Family help; Pampering → Shopping; Unknown, Other, blank → Uncategorised. Car service and one-off repairs go to One-time / yearly; there is no Car category.

Groups (Trends tooltip and the "biggest rises" line only): Home & bills (Rent, Bills, One-time / yearly) · Food (Groceries, Food & dining) · Lifestyle (Shopping, Entertainment, Travel, Cricket, Fuel, Work & AI) · Family & care (Family help, Health & pet, Child studies) · Not sorted (Uncategorised).

## When one person is behind

Each member's coverage date is the Asia/Kolkata calendar date of their newest imported transaction.

- The header range runs to the newest coverage date in the family.
- A member whose coverage is older than the start of the shown month is "behind": coral dot, striped "not imported" (never zero), and a note on Home ("Mithila's spends stop at 30 Nov. December shows only Sanjay's spends until she shares her Axio report.").
- In the family view, pace compares only through the oldest coverage among members who have data in the shown month. If those dates differ, the pace line says "up to {date}" and the note names who stopped earlier ("Mithila's spends stop at 5 Dec"). Their bar is real spend up to that day, not a stripe. A single-person view uses that person's own coverage.
- The family forecast stays hidden until every member's coverage reaches the header date.
- Trends and Habits use only fully covered months. A month is full when every member's coverage is on or after that month's last day. The month in progress is never full. A family of one only needs that member.

## Definitions

- **Usual by day N:** average spend from day 1 to day N across the full months in the data. Day N is the day of the month in Asia/Kolkata.
- **Forecast:** spent so far ÷ usual by day N × average full month. Hidden for the family view until every member is current.
- **Usual month:** average of full months in the data.
- **Last 3 vs 3 before:** the last three full months against the three before them.
- **Delivery apps:** payee contains Swiggy, Zomato, Blinkit, Zepto, Instamart or Licious. Meals = Swiggy, Zomato; quick groceries = the rest.
- **Small spend:** under ₹200.
- **Who pays:** every category with spend in the habits window, largest first.

## Design

Colours, type, shape, and the one action per screen are in `docs/DESIGN.md`. The clickable mock-up is `docs/mockup/pocketbook-mockup.html` (git-ignored: it holds real spending data).

## Stack

Same layout as Dad Bod and AllSquare.

- `app/`: Expo SDK 57, expo-router, Android-only APK through EAS, EAS Update for over-the-air changes, expo-sqlite for the read cache below, expo-secure-store for the JWT, an Android share intent filter for links, CSV and PDF.
- `api/`: Vercel Node functions with zod and jose (90-day JWT), username + password with scrypt. The import parser is one Vercel Python function, `api/import.py`, using pdfplumber and the CSV reader. `requirements.txt` at the repo root lists pdfplumber. `vercel.json` deploys that function with the Node functions.
- `db/`: the same Neon database Dad Bod uses, schema `pocketbook` only. Migrations set the search path and refuse to touch any other schema.
- `shared/`: categories, groups, rules, theme. `shared/theme.ts` uses the token names in `docs/DESIGN.md`.

### Offline

Online first. The phone stores the last successful Home, Trends, Habits, Regulars, and category-sheet responses in expo-sqlite, so those screens still open with no signal. Import, review answers, and category edits need the network. If a write fails, the app says so and does not change the rows already saved. There is no sync protocol in v1.

## Environment

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | Neon connection string (same database as Dad Bod) |
| `JWT_SECRET` | API | App JWT, 90 days |
| `EXPO_PUBLIC_API_BASE_URL` | App | This Vercel project's URL |

## Data model (schema `pocketbook`)

- `users` (id, username, password_hash, name, bank_names text[], upi_handles text[], created_at)
- `families` (id, name, invite_code, created_at)
- `family_members` (family_id, user_id, colour, joined_at)
- `accounts` (id, family_id, user_id, axio_name)
- `transactions` (id, family_id, user_id, account_id, occurred_at, amount, dr_cr, payee, payee_norm, category, is_expense, axio_category, axio_expense, source, import_key, edited_by_user, note, created_at, updated_at)
- `rules` (id, family_id, payee_pattern, category, is_expense, amount_min, amount_max, day_min, day_max, created_by) — amount and day bounds are optional
- `imports` (id, family_id, user_id, source, file_name, range_from, range_to, rows_read, rows_new, rows_updated, created_at)
- `review_items` (id, import_id, transaction_id, kind, resolved_at, answer)
- `regulars` (id, family_id, payee_norm, amount, every_months, category) — recomputed after each import

`bank_names` starts as the bank name given at sign-up. `upi_handles` starts empty. Both are edited on Account. Theme is not a column; it stays on the phone.

Unique index on `(family_id, user_id, import_key)`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/password` | `{ mode: signin\|signup, username, password, name?, invite_code?, family_name? }` → `{ jwt, user, family }` |
| GET | `/api/me` | User (including own bank names and UPI handles), family name, invite code, members (name, colour, coverage date) |
| PATCH | `/api/me` | `{ bank_names, upi_handles }` for the signed-in user, then reclassify unedited family rows |
| POST | `/api/import` | `{ url }` or multipart file → summary and review items |
| GET | `/api/review` | Open review items |
| POST | `/api/review/:id` | Answer; optional `{ make_rule }` |
| GET | `/api/summary?month=&view=` | Home: spent, split by person, usual by day, forecast, categories |
| GET | `/api/trends?view=` | Monthly totals, group split, movers with sparklines |
| GET | `/api/habits` | Eating out by month, delivery by app, weekend vs weekday, small spends, who pays |
| GET | `/api/regulars` | Regulars, open question, big one-offs |
| GET | `/api/transactions?category=&month=` | Spends for the category sheet |
| PATCH | `/api/transactions/:id` | `{ category, is_expense, apply_to_payee }` — `apply_to_payee` defaults to true |

## Open questions

- Vivish Technologies: the Regulars question asks, and the answer becomes a rule. Not a build blocker.
- Web dashboard: after v1, on the same API.
