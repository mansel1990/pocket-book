# Pocketbook: product spec

## Why

Sanjay and Mithila track spending in Axio, each on their own phone. Axio doesn't sync between phones, can't show the household together, and its trends and categories are thin. Pocketbook takes both people's Axio exports, cleans them with the household's own rules, and shows one family view plus each person's view, with analysis that explains what changed.

The app does not read SMS in v1. Axio keeps doing that; Pocketbook imports its exports.

## Users and families

- Sign-in is username + password, as in Dad Bod. No Google sign-in.
- Every user belongs to one family. Sanjay creates "Family" and gets an invite code; Mithila signs up with the code and joins.
- Everything inside a family is visible to both members. There are no private transactions.
- The APK may be shared with Sanjay's brother. He signs up without a code and gets his own family. Families never see each other's data; every query filters by `family_id`.
- Android only, sideloaded APK. Not on the Play Store.

## Scope for v1

Four tabs: **Home, Trends, Habits, Regulars**. Import is reached from Home and from Android's Share menu. There is no transactions tab; spends are reached through Trends.

1. **Home.** The month as far as the imports go.
   - Top line: app icon, month and date range ("December 1–14"), and one dot per member (S, M). A green tick means that person's import is current; coral means behind. Tapping the dots shows each person's last imported date.
   - View switch: Family / Sanjay / Mithila. It applies to Home and Trends.
   - Spend card: amount spent so far, with a bar split in each person's colour (Sanjay ₹54K · Mithila ₹78K) and a mark for the usual spend by this day of the month. One line says over or under the usual, one line gives the forecast for month end ("Heading for about ₹2.25L by 31 Dec, usual month ₹2.48L").
   - By category: top categories this month, each bar split by who paid.
   - Main action: Import from Axio.
2. **Trends.** What changed and why.
   - Headline as a sentence: "Sep–Nov ran ₹3.01L a month, 26% above Jun–Aug (₹2.39L)".
   - One calm chart of monthly totals: earlier months in a soft tint, the three months being compared in full seafoam. No legend. Tapping a bar shows that month's total and its split by group (Home & bills, Food, Lifestyle, Family & care, Not sorted).
   - A line naming the two groups that rose most.
   - What moved: the six categories that changed most, last 3 months vs the 3 before, each with an 11-month sparkline and % change.
   - Tapping a category opens a sheet with its spends this month. Tapping a spend lets you change its category, with "always for this payee" on by default.
3. **Habits.** Patterns that should change behaviour (family-wide, Jan to last full month).
   - Eating out by month, peak highlighted ("October was the peak at ₹61K; a usual month is ₹36K").
   - Delivery apps by app (Swiggy, Blinkit, Zomato, Licious, Instamart, Zepto): total, order count, average order, and the split between meals and quick groceries.
   - Weekend day vs weekday spend on food, groceries, shopping and outings.
   - Small spends, always with the period: "In 11 months (Jan–Nov), 468 spends under ₹200 added up to ₹40K: about 43 a month".
   - Who pays for what: per category, split by person.
4. **Regulars.** What repeats, and big one-offs.
   - Monthly cost of everything that repeats (quarterly payments counted as a third per month).
   - Detected regulars: same payee in 4+ months at about the same amount (within 10%), with frequency and category.
   - One question at a time for regulars it can't place, e.g. "Vivish Technologies, ₹23,695 every 3 months, filed under Bills. What is it for?" with Child studies / Bills / Something else. The answer becomes a payee rule.
   - Big one-offs (₹15K and over, excluding rent and family help) listed for the year and kept out of trend averages.
5. **Import.** See below.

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

### Matching rows already imported

- Key: date + time + amount + DR/CR + normalised account, plus an occurrence number for identical rows in the same file (two NSE ₹25,000 SIPs in one minute are both real).
- The merchant name is not part of the key, because PDF names are truncated.
- New row: insert and apply the rules.
- Existing row not edited in Pocketbook: take Axio's latest category and expense flag.
- Existing row edited in Pocketbook: never overwritten.

### Rules applied on import

1. Axio's EXPENSE = No stays not an expense.
2. Category Investment is never spending, whatever the Axio flag says.
3. Transfers between Sanjay and Mithila (by name and their UPI IDs) are dropped.
4. Rent: `UPI FUNDS TRANSFER`, ₹30–40K, on the 1st–3rd of the month, or payee `RENT` → Rent. Rent is now ₹35K.
5. Veena Kannan → Family help.
6. The monthly loan payments (₹1L net banking, Canara ~₹1.08L) are ignored; they are already not-expense.
7. Credit card bill payments are not spending.
8. Income (salary, refunds, credits) is stored but never counted as spending.
9. ₹0 rows are dropped.
10. Payee rules set by the user win over Axio's category.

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

Axio mapping: Food & Drinks → Food & dining; Trip, Travel, Mauritius → Travel; Work, AI → Work & AI; Yearly → One-time / yearly; Veena → Family help; Pampering → Shopping; Unknown, Other, blank → Uncategorised. Car service and one-off repairs go to One-time / yearly; there is no Car category.

Groups (Trends tooltip only): Home & bills (Rent, Bills, One-time / yearly) · Food (Groceries, Food & dining) · Lifestyle (Shopping, Entertainment, Travel, Cricket, Fuel, Work & AI) · Family & care (Family help, Health & pet, Child studies) · Not sorted.

## When one person is behind

Each member's coverage date is the date of their newest imported transaction.

- The header range runs to the newest coverage date in the family.
- A member whose coverage is older than the start of the shown month is "behind": coral dot, and a note on Home ("Mithila's spends stop at 30 Nov. December shows only Sanjay's spends until she shares her Axio report.").
- Their missing part of the spend bar is striped and labelled "not imported", never zero.
- Pace compares only members with data, against their own usual by that day. The family forecast waits until everyone is current.
- Trends and Habits use only fully covered months.

## Definitions

- **Usual by day N:** average spend from day 1 to day N across the full months in the data.
- **Forecast:** spent so far ÷ usual by day N × average full month.
- **Usual month:** average of full months in the data.
- **Last 3 vs 3 before:** the last three full months against the three before them.
- **Delivery apps:** payee contains Swiggy, Zomato, Blinkit, Zepto, Instamart or Licious. Meals = Swiggy, Zomato; quick groceries = the rest.
- **Small spend:** under ₹200.

## Design

- Palette "Lagoon", light by default with a dark theme:

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background | `#EEF4F1` | `#0B1517` | Screen |
| surface | `#FFFFFF` | `#15262A` | Cards |
| raised | `#E3EDE8` | `#1C3236` | Chips, tracks |
| line | `#CFDDD7` | `#26403F` | Hairlines |
| ink | `#0F2326` | `#EAF3EF` | Main text |
| muted | `#587074` | `#93ABA6` | Secondary text |
| accent (seafoam) | `#1E8F74` | `#5ED3B0` | Main action, compared months in charts |
| tint | `#CFE6DE` | `#24423C` | Other months in charts |
| coral | `#C24A38` | `#FF8A7A` | Rising spend, review, behind |
| Sanjay (periwinkle) | `#4A63D6` | `#7690F2` | Sanjay's share |
| Mithila (apricot) | `#D9783A` | `#D97E45` | Mithila's share |

- Person colours were checked for colour-blind separation in both themes.
- Type: Manrope, 800 for headings, 700 for labels and numbers, 400 body. Amounts in tabular figures, ₹ with Indian grouping, lakhs as "₹1.31L".
- Cards 20 radius, no shadows; main button full width, 52 high, pinned above the tab bar.
- Every number is a sentence where possible ("₹13K under your usual ₹1.45L by the 14th"), not a bare figure.
- Clickable mock-up: `docs/mockup/pocketbook-mockup.html` (git-ignored: it holds real spending data).

## Stack

Same layout as Dad Bod and AllSquare.

- `app/`: Expo SDK 57, expo-router, Android-only APK through EAS, EAS Update for over-the-air changes, expo-sqlite for offline reading, expo-secure-store for the JWT, an Android share intent filter for links, CSV and PDF.
- `api/`: Vercel Node functions with zod and jose (90-day JWT), username + password with scrypt. The import parser is one Vercel **Python** function (`api/import.py`, pdfplumber), reusing the reader already checked against both exports.
- `db/`: the shared Neon database also used by Dad Bod, in its own schema `pocketbook`. Migrations refuse to touch anything outside that schema.
- `shared/`: categories, groups, rules, theme.

## Data model (schema `pocketbook`)

- `users` (id, username, password_hash, name, created_at)
- `families` (id, name, invite_code, created_at)
- `family_members` (family_id, user_id, colour, joined_at)
- `accounts` (id, family_id, user_id, axio_name)
- `transactions` (id, family_id, user_id, account_id, occurred_at, amount, dr_cr, payee, payee_norm, category, is_expense, axio_category, axio_expense, source, import_key, edited_by_user, note, created_at, updated_at)
- `rules` (id, family_id, payee_pattern, category, is_expense, created_by)
- `imports` (id, family_id, user_id, source, file_name, range_from, range_to, rows_read, rows_new, rows_updated, created_at)
- `review_items` (id, import_id, transaction_id, kind, resolved_at, answer)
- `regulars` (id, family_id, payee_norm, amount, every_months, category) — recomputed after each import

Unique index on `(family_id, user_id, import_key)`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/password` | `{ mode: signin\|signup, username, password, invite_code? }` → `{ jwt, user, family }` |
| GET | `/api/me` | User, family, members and each member's coverage date |
| POST | `/api/import` | `{ url }` or multipart file → summary and review items |
| GET | `/api/review` | Open review items |
| POST | `/api/review/:id` | Answer; optional `{ make_rule }` |
| GET | `/api/summary?month=&view=` | Home: spent, split by person, usual by day, forecast, categories |
| GET | `/api/trends?view=` | Monthly totals, group split, movers with sparklines |
| GET | `/api/habits` | Eating out by month, delivery by app, weekend vs weekday, small spends, who pays |
| GET | `/api/regulars` | Regulars, open question, big one-offs |
| GET | `/api/transactions?category=&month=` | Spends for the category sheet |
| PATCH | `/api/transactions/:id` | `{ category, is_expense, apply_to_payee }` |

## Open questions

- Whether Vivish Technologies is child studies (the app will ask).
- Web dashboard: after v1, on the same API.
