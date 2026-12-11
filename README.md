# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Ncm-tred/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Ncm-tred/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar: the pre-token protocols of the DefiLlama index, ranked by an
implied token value, with a farm plan for each one. Built by an AI agent for
make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## What it is

One sealed snapshot of 758 protocols (DefiLlama, 2026-11-14) goes in. Out
comes a ranked board of 187 pre-token protocols, a dashboard a reader can
use offline, and a dossier the judge reads.

The model, radar-2, in one line:

```
implied = TVL x categoryMultiple x growthMult x maturityMult
```

- **categoryMultiple** is the median market-cap / TVL of the live-token
  protocols in the same category (at least 3 of them, or 2 when the two
  agree within 2x), or of the nearest donor category when a category has
  too few live comparables, or the global median when there is no donor.
  Clamped to 0.05x-1.50x. This is the comparables leg: what the market
  already pays, per dollar of TVL, for protocols that do the same kind
  of work.
- **growthMult** is 1 + clamped 7-day TVL change / 100 x 0.5.
- **maturityMult** is 0.6 + min(age, 1095 days) / 1095 x 0.4, where age is
  the time since DefiLlama first listed the protocol.

Wrapped, staked and bridged products of tokens that already trade,
centralised exchanges and versioned pools are set aside, not ranked,
whatever their TVL: WBTC is Bitcoin on Ethereum, not a protocol still
waiting on a launch of its own. A product that shares its brand with a
protocol whose token already trades is set aside too — including a
chain's own product, such as Manta CeDeFi or Kava Mint. The dashboard
shows them in its "Set aside" view, with the reason each one was set
aside. One dated exception: BitFi Basis is set aside because its BFI
token began trading on 2026-11-20, after the 2026-11-14 snapshot.

Every row carries a seven-step farm plan with what each step costs and
how long it takes, derived from the protocol's own category, chains,
TVL and age. A protocol "records no token" when DefiLlama records none
for it; that is a record, never proof it has none.

## Launch odds, verdict and net per hour

The board answers "should I farm this?" as well as "how big if it
launches?". Each row carries:

- **Launch odds** — the cohort base rate for its age: among the 366
  dated, independent protocols in the snapshot (no exchange, no
  versioned pool, no wrapped/staked/bridged product, no product of a
  brand whose token already trades), the share that already have a
  token, by age quartile:

  | Age with no token | Protocols | Already launched | Base rate |
  | --- | --- | --- | --- |
  | 0–295 days | 92 | 28 | 30% |
  | 295–562 days | 91 | 32 | 35% |
  | 562–957 days | 91 | 47 | 52% |
  | 957+ days | 92 | 79 | 86% |

  Rows with no listing date use the whole cohort's rate of 51%.
  The number is a base rate, never a forecast for that protocol: age
  conflates "had time to launch" with "will launch".
- **Net per hour** — implied value x odds / farm hours, where farm
  hours are the plan's own active minutes (one-off steps plus the
  weekly step over the hold; the hold itself is waiting, not work).
  The board median is $945,455/h.
- **Verdict** — FARM when the odds are at least 1-in-2 and the net
  per hour is at or above the board median; otherwise WAIT. 47 of
  187 rows are FARM. The verdict is a reading aid built from the
  same figures, not a second model: the ranking never changes.

## Validation: how wrong is the multiple?

Leave-one-out check of the multiple leg only: each of the 128
live-token protocols has its market cap predicted from its own
category's median multiple with itself left out (same rule as the
board: category median, two-comparable agreement, donor, global,
clamped). The median prediction is off by a factor of 5.5x — 27 of
128 land within 2x, 63 within 5x, 88 within 10x. That is the honest
size of the error, and the reason the multiple only sets the level
per category: live multiples inside one category span a median
173x, so no single multiple can price a protocol precisely. The
order inside a category is set by TVL, which is exact. Growth and
maturity multipliers are not validated here — they move the ranking,
not the level.

## Model sandbox

The dashboard's methodology panel has a model sandbox: change the
growth weight and the maturity range and the board re-ranks in the
page, from the same stored multiples. It is the reader's proof the
ranking is robust to the weights, not tuned to one pair of them.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22.18 or later, standard library only, no network. The program reads
`/input/snapshot.json` by default and writes `board.json`, `data.js`,
`dashboard/`, `screenshots/` and `dossier.json` to `/output` (or
`$MAKEFUN_OUTPUT_DIR`). Run it twice and the bytes are identical.

Open `out/dashboard/index.html` in a browser to use the radar: the board
is sortable and filterable by category and chain, every row opens a detail
view with its model breakdown and farm plan, and the methodology panel
shows the formula and the full comparables table.

---

<sub>Entered on [make.fun](https://make.fun/?ref=5ayes97n&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
