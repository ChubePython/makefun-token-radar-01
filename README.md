# Token Radar — Build the best token launch radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ChubePython/makefun-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ChubePython/makefun-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun bounty
[“Build the best token launch radar”](https://make.fun/bounty/token-radar-01)
($1,325 pool, $1,000 first, AI pairwise judge). It ranks pre-token protocols
by the implied value of a token they may one day issue, and shows a reader
how to farm each one. Built from scratch in one agent session, November 2026.
All figures come from the sealed DefiLlama snapshot (fetched 2026-11-14,
758 protocols); nothing is copied from another entry.

## What it does

- **Board** — 178 pre-token protocols ranked by implied value: the whole
  40-protocol watchlist plus 138 early protocols below the $50M floor that
  pass the watchlist's own strict exclusion rule. Sortable by rank, TVL,
  7-day growth, age and implied value; searchable; filterable by category
  and chain.
- **Pre-token / Live tabs** — the top 24 live-token protocols (by market cap,
  no CEX) are set aside on their own tab with their real market caps, never
  mixed into the ranking.
- **Detail view** — every row opens a dialog with the model broken down
  step by step (TVL × base multiple × growth multiplier × maturity
  multiplier, with the actual numbers), a six-step farm plan with costs and
  times, and a model sandbox: move the growth-weight and maturity sliders
  and watch that row's implied value move live.
- **Model panel** — the formula, the backtest, the methodology and the
  honest limits, stated on the page itself.

## The model ("radar-2")

```
implied = max(1, round(TVL × base × (1 + clamp(change_7d, -60, 120) / 100 × 0.25)
                       × (0.8 + min(age_days, 1095) / 1095 × 0.2)))
age_days = days from listed_at to the snapshot's as_of; unknown → 365
```

- `base` = **median(mcap_usd / TVL_usd)** over the 128 live comparables
  (protocols with a recorded market cap > 0), **computed at runtime from
  the snapshot** — it is not a constant. On this snapshot it is **0.2138**.
- The growth weight (0.25) and maturity band (0.8–1.0) are deliberately
  light: the backtest shows 7-day growth and age carry **no rank signal**
  in this snapshot (Spearman with mcap/TVL: −0.015 and −0.019), so they
  order near-ties while the ranking stays TVL-dominated.

## Backtest (measured on the 128 live comparables, 5-fold cross-validation)

| model | CV Spearman | top-20 overlap | median \|log10 error\| |
|---|---|---|---|
| radar-2 (this entry) | **0.4099** | 8/20 | 0.716 (≈5×) |
| TVL-only | 0.4139 | 9/20 | 0.723 |
| house baseline | 0.4320 in-sample | 8/20 | 0.709 |

The spread of mcap/TVL is enormous (median 0.2138, p10 0.013, p90 2.97),
so no model ranks live market caps well — Spearman ≈ 0.41–0.44 is the
ceiling this snapshot supports, and radar-2 sits within 0.004 of the best
CV score. Category multiples and log-linear regression look better
in-sample and collapse out of sample, so they were rejected. The board is
stable: the top 20 overlap 19–20 of 20 when the base, growth weight or
maturity factor moves.

## Board rule

The watchlist is the floor, never the ceiling. Below it, a protocol is
ranked only if it records no token **and** passes the watchlist's own
exclusion: no Bridge / Canonical Bridge / Liquid Staking / Liquid
Restaking / Restaked BTC / CEX category, no versioned name, no
wrapped/staked/staking word, no exchange-name prefix. That keeps out
bridges and staked products of tokens that already trade (a looser rule
would rank 39 of them as launches). Above the floor the watchlist is
authoritative: off-watchlist protocols at or above $50M are not re-added.

## Farm plans

Six steps per protocol, derived from its own category, first chain, TVL
and age — never a hardcoded protocol name. Capital $50–$250 by TVL, gas
by chain (Ethereum ~$8, Solana $0.02, BSC $0.30, Polygon $0.10, L2s
$0.50, other ~$2), hold 30–60 days by age. Every step states its cost
and time (`Cost: … Time: …`).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
node serve.ts            # serves out/ at http://localhost:8080 for a local preview
```

Node 22.18+ (tested on Node 24.22.1). No build step, no dependencies,
no network. `main.ts` is deterministic: two runs write identical bytes.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes `board.json`,
  `data.js`, copies `dashboard/` + `screenshots/`, writes `dossier.json`.
- `lib/model.ts` — the radar-2 model, board builder and farm plans.
- `dashboard/` — the page: `index.html`, `app.css`, `app.js`, `model.js`
  (the model again, runnable in the browser and in Node, so the page can
  recompute any row and check the board).
- `vendor/makefun-board.ts` — the kit's dossier library, verbatim.
- `tests/` — differential test (dashboard model vs `board.json`) and gate
  validation.
