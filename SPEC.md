# THE ZOMBIE AD FINDER — engine specification (EP51, frozen 2026-12-06)

Audits the ad platform's monthly campaign export against the owner's own media plan and
answers one question: how much of this ad spend happened where the plan says it shouldn't —
campaigns still spending after the plan's end date, campaigns that appear in no plan row,
months spent before a campaign's start, and months over their own cap. It also keeps two
honest side lists: months that bought no lead, and planned campaigns that went silent.
All money in INTEGER CENTS; conversions in INTEGER HUNDREDTHS. The engine is a pure
function: `audit(planCsv, adsCsv, dials) → report`. It joins by campaign name (case-folded,
whitespace-collapsed), and it never reads the wall clock — "newest" means the newest month
in the ads file.

## Input files

### 1. plan.csv — the owner's media plan. Header exactly these 4 names (any order, case-insensitive, trimmed)
`Campaign, Starts, Ends, Monthly Cap`
- **Campaign**: non-empty after trim. Join key = lowercase, internal whitespace collapsed
  to single spaces. A repeated key → the row sorting first by (Starts, Monthly Cap cents,
  Ends, raw name) is kept and the rest are **HELD** (shown, excluded from everything).
  In this sort a blank Ends sorts BEFORE any date (compare as the empty string).
- **Starts**: strict `YYYY-MM-DD`, a real calendar date → else refusal.
- **Ends**: blank (ongoing) or a strict date. `Ends < Starts` → refusal (`ends before it starts`).
- **Monthly Cap**: dollars — optional `$`, optional thousands commas, 0–2 decimals,
  strictly > 0 → else refusal. Parse to cents.

### 2. ads.csv — the platform's monthly campaign report. Header `Month, Campaign, Status, Spend, Clicks, Conversions`
- **Month**: strict `YYYY-MM`, month 01–12 → else refusal.
- **Campaign**: non-empty (same key normalization).
- **Status**: one of Enabled / Paused / Removed, case-insensitive → else refusal. Status
  is reported, never used to exclude a row: paused campaigns' past spend is still money.
- **Spend**: dollars ≥ 0, `$`/commas allowed, 0–2 decimals → cents.
- **Clicks**: integer ≥ 0, commas allowed.
- **Conversions**: number ≥ 0, up to 2 decimals (ad platforms report fractional
  conversions), commas allowed → integer hundredths.
- A repeated (Month, key) pair → the row sorting first by (Spend cents, Clicks,
  Conversions hundredths, Status lowercased, raw name) is kept, the rest **HELD**.
- The **newest month** = the maximum Month among kept ads rows (after dedup, before the
  window is applied). With `windowMonths = 0` the window starts at the minimum kept Month.
  No kept ads rows at all → audited = 0, leak = 0, verdict GREEN, every list empty (both
  implementations must agree on this degenerate case).

General CSV: RFC-ish quoted CSV, `\r\n` or `\n`. A row whose parsed field count differs
from the header's → refusal. Refusals carry file + 1-based line number + reason, and join
no total. Blank lines are skipped silently. Header names are matched case-insensitively
after trimming; a missing or extra header column → the whole file is refused: one refusal
`{file, line: 1, why: "header mismatch — expected: <the expected names>"}`, zero kept
rows from that file, and the self-audit's refusal check FAILS (→ WITHHELD).

**Canonical ads order** = Month ascending, then key ascending, then Spend cents ascending.
Wherever this spec says "first", it means this order, never storage order.

## Dials
- `windowMonths` ∈ {6, 12, 0}, default 12 (0 = every month in the file) — the audit
  covers the last N calendar months ending at the newest month in the ads file. Rows
  outside the window are OUT OF WINDOW: parsed and counted in `outOfWindow`, but they
  join no bucket, no total and no finding.
- `tolCents` ∈ {0, 2500, 10000}, default 2500 — a month may run this much past its
  campaign's cap before it is flagged.
- `noLeadCents` ∈ {5000, 10000, 25000}, default 10000 — a zero-conversion month must have
  spent at least this much to join the "bought no lead" list.

## Findings — each kept, in-window ads row gets AT MOST ONE flag, tested in this order:
1. **NOT IN YOUR PLAN**: the campaign key is on no kept plan row. Money = full month
   Spend. Leak.
2. **ENDED — STILL SPENDING** (zombie): the kept plan row has an Ends date and the row's
   Month > the month of Ends (a month that merely contains the end date is sanctioned).
   Money = full Spend. Leak.
3. **BEFORE ITS START**: the row's Month < the month of Starts. Money = full Spend. Leak.
4. **OVER ITS CAP**: Spend > Monthly Cap + tolCents. Money = Spend − Cap (the full
   excess over the cap, not over cap+tolerance). Leak. The remainder of the month is clean.
5. Otherwise the row is **CLEAN**: its full Spend is clean money.

A row with Spend = 0 can only be CLEAN (flags 1–3 would carry $0.00; they are not raised
on zero-spend rows).

### Evidence lists (no dollars join the leak)
- **BOUGHT NO LEAD**: kept, in-window rows with Conversions = 0 and Spend ≥ noLeadCents,
  including flagged rows (annotation, independent of the ladder). If total Conversions
  across ALL kept in-window rows = 0, this list is SUPPRESSED and replaced by the note
  `conversion tracking looks broken — no month recorded a single conversion` (a zero-lead
  lens is meaningless when tracking records nothing).
- **PLANNED BUT SILENT**: for each kept plan campaign and each month in the window that
  lies inside [month(Starts), month(Ends) or ∞], if the ads file has no kept row for that
  (campaign, month) — or a kept row with Spend = 0 — the month joins this campaign's
  silent list. Only campaigns with ≥ 1 silent month are listed. (The months universe is
  the window's calendar months from window start to the newest ads month, whether or not
  any row exists in them.)

## Account numbers
- `audited` = Σ Spend of kept in-window rows.
- `leak` = Σ finding money (flags 1–4).
- `clean` = Σ of each kept in-window row's clean portion: a CLEAN row's full Spend; an
  OVER ITS CAP row's Cap; $0.00 for rows flagged 1–3. By construction clean + leak =
  audited, and the self-audit re-checks it to the cent.
- `cpl` = audited ÷ (Σ Conversions/100) over kept in-window rows, half-up to cents; null
  when conversions total 0.
- `spanMonths` = number of calendar months in the window; `newestMonth`, `windowStart`.

## Verdict
- leak as a share of audited spend. **Past 10.0%** (strictly greater), the banner reads
  **DO NOT BUY ANOTHER MONTH**. 0 < share ≤ 10.0% → amber summary banner. leak = 0 →
  green banner.

## Self-audit — every run; ANY failure → `DO NOT TRUST THIS AUDIT`, every finding withheld
1. Refusals ≤ 10% of data rows per file (plan and ads separately, counting HELD as kept).
2. Conservation to the cent: clean + leak = audited.
3. Re-add: leak = notInPlan + zombie + beforeStart + capExcess (each bucket's own sum).
4. Determinism: the whole pipeline re-run with the parsed rows order-shuffled
   (deterministic shuffle) produces the identical report.
5. Every kept in-window row landed in exactly one ladder outcome (one flag or CLEAN).

## Report (JSON-serializable, exact field names)
```
{
  dials: {windowMonths, tolCents, noLeadCents},
  months: {newest, start, span},
  audited, leak, clean, cpl,                 // cents; cpl null when no conversions
  leakPct,                                   // leak/audited in tenths of a percent, half-up (integer); null when audited=0
  buckets: {notInPlan:{n,cents}, zombie:{n,cents}, beforeStart:{n,cents}, overCap:{n,cents}},
  findings: [{month, campaign, flag, cents, why}],      // canonical order; flag ∈ NOT_IN_PLAN|ZOMBIE|BEFORE_START|OVER_CAP
  noLead: {suppressed:bool, note, rows:[{month, campaign, cents}], cents, n},
  silent: [{campaign, months:[..], n}],                 // key-sorted
  held: [{file, line, why}], refused: [{file, line, why}],
  outOfWindow: {n, cents},
  verdict: "RED"|"AMBER"|"GREEN"|"WITHHELD",
  selfAudit: {pass:bool, checks:[{name, pass, detail}]}
}
```
`why` strings (exact): NOT_IN_PLAN `appears in no plan row`; ZOMBIE
`the plan ended this campaign on <Ends>`; BEFORE_START `the plan starts this campaign on
<Starts>`; OVER_CAP `$<spend> against a $<cap> cap`. Dollar strings use commas and 2
decimals. When WITHHELD: findings, noLead.rows, silent are emptied; buckets/leak/clean
keep their computed values in selfAudit.detail only; top-level audited stays, leak/clean/
leakPct/cpl are null; verdict WITHHELD.

Sorting: findings in canonical ads order; noLead.rows likewise; silent campaigns by key;
held/refused by file then line.
