# Pocketbook: design system

Light by default. The mock-up in `docs/mockup/pocketbook-mockup.html` is the picture of these rules; this file is the token list the app copies into `shared/theme.ts`.

Token names are Pocketbook's (`ink`, `line`, `coral`). They are not Dad Bod's (`text`, `border`, `danger`).

## Logo

A seafoam rounded square with a dark pocket and a white card showing. The mock-up SVG is the source until `app/assets/logo-mark.svg` exists. Tapping the icon on Home opens Account. It is not a tab.

## Colour

Palette "Lagoon". Person colours were checked for colour-blind separation in both themes. Members take colours in join order: periwinkle, apricot, then plum. The app uses the member's name and colour, not hardcoded "Sanjay" and "Mithila".

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#EEF4F1` | `#0B1517` | Screen |
| `surface` | `#FFFFFF` | `#15262A` | Cards |
| `raised` | `#E3EDE8` | `#1C3236` | Chips, tracks, inputs |
| `line` | `#CFDDD7` | `#26403F` | Hairlines |
| `ink` | `#0F2326` | `#EAF3EF` | Main text |
| `muted` | `#587074` | `#93ABA6` | Secondary text |
| `accent` | `#1E8F74` | `#5ED3B0` | The one forward action, compared months in charts |
| `onAccent` | `#FFFFFF` | `#062A22` | Text on seafoam |
| `tint` | `#CFE6DE` | `#24423C` | Earlier months in charts |
| `coral` | `#C24A38` | `#FF8A7A` | Rising spend, review, behind |
| `member1` | `#4A63D6` | `#7690F2` | First member (periwinkle) |
| `member2` | `#D9783A` | `#D97E45` | Second member (apricot) |
| `member3` | `#8E6BC8` | `#9F86DB` | Third member (plum) |

Seafoam is the forward action (Import, Continue, Finish). Sign out is not seafoam.

## Type

Manrope: 800 for headings, 700 for labels and numbers, 400 for body. Amounts use tabular figures, ₹ with Indian grouping, and lakhs as "₹1.31L" (two decimals only when needed, trailing zeros dropped).

## Shape and spacing

- Cards: 20 radius, 14–16 padding, no shadows.
- Main button: full width, 52 high, 16 radius, pinned above the tab bar.
- Chips and the view switch: pills.
- Spacing steps: 4, 8, 12, 16, 24, 32.
- Category sheet: top radius 24, scrim behind it. "Always for this payee" is a switch, on by default.

## Screen rules

1. Four tabs only: Home, Trends, Habits, Regulars. Import and Account are not tabs.
2. A number is a sentence where it can be ("₹13K under your usual ₹1.45L by the 14th").
3. A missing import is striped and labelled "not imported". It is never shown as zero.
4. Charts have no legend. Earlier months are tint; the months being compared are seafoam. Coral means the number went up, or something needs a person.
5. Copy is plain. Name the person and the date.

## Screens and their one action

| Screen | Main action | Shown otherwise |
| --- | --- | --- |
| Sign in | Continue | Username, password. Sign up adds display name, an optional invite code, and a family name when there is no code |
| Home | Import from Axio | Icon, month and dates, freshness dots, view switch, spend card, categories |
| Trends | Save the category, inside the sheet | Headline, one chart, what moved. The sheet lists this month's spends, every category, and "Always for this payee" (on) |
| Habits | None. It is for reading | Eating out, delivery, weekends, small spends, who pays |
| Regulars | Answer the one open question, when there is one | Monthly cost of repeats, the list, big one-offs |
| Import | Finish import | Rows read / new / updated, then the review cards |
| Account | Sign out | Family name, invite code, members and coverage, Light / Dark. Opened from the Home icon |
