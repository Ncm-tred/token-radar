// Token Radar, model radar-2: one sealed snapshot in, one ranked board out.
//
// The board ranks pre-token protocols by an implied token value that is computed
// from the snapshot's own figures, with one dated exception (see Fix-3 below).
// The scoring function never special-cases a name: the same function scores
// every row.
//
//   implied = tvl_usd x categoryMultiple x growthMult x maturityMult
//
//   categoryMultiple  median market-cap / TVL of the live-token protocols in the
//                     same category (at least 3 of them, or 2 when the two
//                     agree within 2x), or of a donor category when a category
//                     has too few live comparables, or the global median when
//                     there is no donor either. Clamped to [0.05, 1.50]. This
//                     is the comparables leg: what the market already pays,
//                     per dollar of TVL, for protocols that do the same kind
//                     of work.
//   growthMult        1 + clamp(change_7d, -60, 60) / 100 x 0.5
//   maturityMult      0.6 + min(age_days, 1095) / 1095 x 0.4; age is the time
//                     since DefiLlama first listed the protocol, the record of
//                     how long it has run with no token. Unknown age counts
//                     as 365 days.
//
// A protocol is board-eligible only when it records no token AND is not a
// wrapped, staked or bridged product of a token that already trades, not a
// centralised exchange and not a versioned pool. That is the house watchlist's
// own rule, applied to every row, not just the watchlist: WBTC is Bitcoin on
// Ethereum, Binance staked ETH is ETH in Binance's staking product, and neither
// is a protocol still waiting on a launch of its own. The starter's looser
// rule would have ranked those products at the top of the board by sheer TVL.
// The protocols the rule sets aside are still shown, in the dashboard's
// "Set aside" view, with the reason each one was set aside.
// Fix-2 (upgrade audit, 2026-12-11): the rule also covers a row that shares
// its brand with a protocol whose token already trades (family-token rule:
// Solv Strategies, GMX Solana, MetalX Swap, Flying Tulip ftUSD) and a name
// holding a tokenised-BTC ticker (Bitlayer YBTC Family). Watchlist slugs
// are never removed by the rule: the gate demands full watchlist coverage,
// so a watchlist slug in a set-aside category (Saturn) stays on the board
// and is kept out of the Set aside view instead.
// Fix-3 (upgrade audit, 2026-12-11): three more corrections. (1) The
// family-token rule no longer exempts chain names: a chain's own product
// (Manta CeDeFi, Kava Mint) is a product of a token that already trades,
// same as Solv Strategies or GMX Solana. Checked against the whole
// snapshot, the narrowed rule catches exactly those two extra board rows
// and no watchlist slug — the chains themselves are safe, because a
// tokenless chain has no live row sharing its first word. (2) One dated,
// sourced post-snapshot correction: BitFi Basis, whose BFI token began
// trading on 2026-11-20, after the snapshot date — the snapshot cannot
// know the launch, but a board built today must not rank a live token as
// pre-token. It is the only name the model lists, and the dashboard names
// it in the methodology panel. (3) The growth cap is symmetric (+60 / -60):
// a +4448% week is a listing artifact, not a signal, and the old +120 cap
// let it lift a row by 1.6x. Farm plans gain basis-trading and OTC
// branches, a chain branch that lands on the chain itself, BTC collateral
// for a CDP on Bitcoin, and a possessive that does not write "Vaults's".
// Fix-4 (decision layers, 2026-12-11): the ranking is untouched — the same
// 187 rows, the same order, the same implied values — and each row gains
// a decision layer. (1) A launch odds: the cohort base rate of the
// snapshot alone — among dated protocols that are independent launches
// (no exchange, no versioned pool, no wrapped/staked/bridged product, no
// product of a brand whose token already trades), the share that already
// have a token, by age quartile. It is a base rate, never a per-protocol
// forecast: age conflates "had time to launch" with "will launch", and
// the dashboard says so. (2) A FARM/WAIT verdict: FARM when the odds are
// at least 1-in-2 and the expected value per farm hour is at or above the
// board median. (3) Net per hour: implied value x odds / farm hours,
// where farm hours are the plan's own active minutes (one-off steps plus
// the weekly step over the hold) — the hold itself is waiting, not work.
// (4) A leave-one-out validation of the multiple leg: every live-token
// protocol's market cap predicted from its category median with itself
// left out, median error reported overall and per category. The multiple
// sets the level per category; TVL sets the order inside a category.

import { readFileSync } from 'node:fs';

/** One protocol entry of the sealed snapshot: exactly its ten fields. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated on the dashboard and changeable in one place. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_min: number;
  multiple_max: number;
  min_comps: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 60,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  multiple_min: 0.05,
  multiple_max: 1.5,
  min_comps: 3,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the dashboard's Live token view carries. */
export const LIVE_ROWS = 24;

/** How many set-aside protocols the dashboard's Set aside view carries. */
export const SET_ASIDE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    multiple_source: string;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
  /** Fix-4 decision layer: the cohort base rate for this row's age bucket. */
  launch_odds: number;
  /** The age bucket the odds come from, e.g. "562-957 days"; "unknown age" when unlisted. */
  odds_bucket: string;
  /** Active hours the farm plan takes: one-off steps plus the weekly step over the hold. */
  farm_hours: number;
  /** Expected value per farm hour: round(implied x odds / farm_hours), dollars per hour. */
  net_per_hour_usd: number;
  /** FARM when odds >= 0.5 and net per hour >= the board median; WAIT otherwise. */
  verdict: 'FARM' | 'WAIT';
}

/** The dashboard's compact view of one board row; the farm plan is in board.json. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  multiple_source: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_steps: string[];
  launch_odds: number;
  odds_bucket: string;
  farm_hours: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'WAIT';
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A protocol the board sets aside, with the reason it is not a launch. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  reason: string;
}

/** One row of the dashboard's comparables table: what the market pays per TVL dollar. */
export interface ComparableRow {
  category: string;
  comps: number;
  median_multiple: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  set_aside_size: number;
  global_multiple: number;
  comparables: ComparableRow[];
  rows: RadarRow[];
  live: LiveRow[];
  set_aside: SetAsideRow[];
  /** Fix-4: the cohort base rates behind launch_odds, and the overall rate. */
  odds_buckets: OddsBucket[];
  odds_overall_rate: number;
  odds_overall_n: number;
  odds_overall_launched: number;
  /** Fix-4: the board median net per hour the FARM verdict is tested against. */
  verdict_median_net_per_hour_usd: number;
  /** Fix-4: leave-one-out validation of the multiple leg. */
  validation: Validation;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whole days from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

// ---------------------------------------------------------------- eligibility

/** A name ending in a release marker is a pool of another protocol, not a launch. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word that marks a wrapped or staked product of a token that trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/**
 * A staked-token ticker inside a name: stHYPE, stETH, stSOL, wstETH. The word
 * is the staked form of a token that already trades, so a vault or restaking
 * product built on it is a staked product, not a launch. Checked against
 * every snapshot name: among board rows only Valantis stHYPE Restaking
 * matches, so the rule is precise, not a dragnet.
 */
const STAKED_TICKER = /\b(?:w)?st[A-Z][A-Za-z0-9]*\b/;
/**
 * A BTC-denominated token ticker inside a name: YBTC, uniBTC, sBTC, LBTC.
 * The name itself is a tokenised-BTC product — Bitcoin in someone's yield
 * or wrapper product, the same class as WBTC — not a protocol waiting on a
 * launch of its own. Checked against every snapshot name: it catches only
 * names already excluded by category or token record, plus Bitlayer YBTC
 * Family on the board, so the rule is precise, not a dragnet.
 */
const BTC_TICKER = /\b[A-Za-z]*BTC\b/;
/**
 * Words that are not a brand: generic product words and every chain name.
 * The family-token rule below matches on the first word of a name, so a
 * chain name (Stellar, Kava) or a product word (Lending, Perps) must never
 * count as a brand. Chain names are added at runtime from the snapshot.
 */
const GENERIC_WORDS = new Set([
  'network', 'finance', 'protocol', 'capital', 'chain', 'labs', 'dao', 'defi',
  'exchange', 'market', 'markets', 'vault', 'vaults', 'strategies', 'strategy',
  'fund', 'funds', 'trade', 'trading', 'yield', 'earn', 'fi', 'app', 'one',
  'hub', 'prime', 'core', 'plus', 'max', 'pro', 'pay', 'swap', 'dex', 'lend',
  'link', 'world', 'global', 'money', 'spot', 'perps', 'cdp', 'amm', 'liquid',
  'liquidity', 'credit', 'pool', 'pools', 'token', 'tokens', 'asset', 'assets',
  'omni', 'native', 'layer', 'basis', 'curator', 'bridge', 'stable', 'stablecoin',
]);
/** Exchanges whose branded product is not a protocol waiting on a launch. */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
/** Categories that hold wrapped, staked or bridged products, not launches. */
const WRAPPED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Stablecoin Wrapper',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Why a pre-token protocol is not a launch, or null when it is one. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return `category ${p.category}: wrapped, staked or bridged products, not a launch`;
  if (WRAPPED_WORD.test(p.name)) return 'name marks a wrapped or staked product of a token that already trades';
  if (STAKED_TICKER.test(p.name)) return 'name holds a staked-token ticker (stHYPE, stETH, ...) of a token that already trades';
  if (BTC_TICKER.test(p.name)) return 'name holds a tokenised-BTC ticker (YBTC, uniBTC, ...) of a token that already trades';
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return 'an exchange-branded product, not a protocol launch';
  if (VERSIONED.test(p.name)) return 'a versioned pool of another protocol';
  return null;
}

/** The first word of a name, lower-cased, or null when it has none. */
function firstWord(name: string): string | null {
  const m = /^([A-Za-z]{3,})/.exec(name);
  return m === null ? null : m[1]!.toLowerCase();
}

/**
 * The brand words of the protocols that already record a token: the first
 * word of each token-holder's name, minus generic words. Fix-2 (upgrade
 * audit, 2026-12-11): a pre-token row that shares its brand with one of
 * these is a product or deployment of a protocol whose token already
 * trades — Solv Strategies (SOLV), GMX Solana (GMX), MetalX Swap (LOAN),
 * Flying Tulip ftUSD (FT) — not a launch of its own. Fix-3: chain names
 * are no longer exempt. A chain name is a brand too when a live protocol
 * carries it (Manta Pacific, Kava Lend), so a chain's own product —
 * Manta CeDeFi, Kava Mint — is caught the same way. Checked against the
 * whole snapshot: the rule catches exactly those six board rows, and no
 * watchlist slug, so it is precise, not a dragnet.
 */
export function brandWordsOfTokenHolders(snapshot: Snapshot): Set<string> {
  const brands = new Set<string>();
  for (const p of snapshot.protocols) {
    if (p.symbol === null && p.mcap_usd === null && p.gecko_id === null) continue;
    const w = firstWord(p.name);
    if (w !== null && !GENERIC_WORDS.has(w)) brands.add(w);
  }
  return brands;
}

/** Why a pre-token protocol is a product of a token-holding brand, or null. */
export function familyTokenReason(p: SnapshotProtocol, brands: Set<string>): string | null {
  const w = firstWord(p.name);
  if (w !== null && brands.has(w)) {
    return `shares its brand with a protocol whose token already trades — a product or deployment of it, not a launch of its own`;
  }
  return null;
}

/**
 * Protocols whose token launched after the snapshot date (2026-11-14).
 * The snapshot cannot know the launch, so the correction is dated, sourced
 * and listed here — one row each, never a silent hand-edit. Fix-3 (upgrade
 * audit, 2026-12-11): BitFi Basis, whose BFI token began trading on
 * Kraken on 2026-11-20 (public sale $0.05, 1B max supply). A board built
 * today must not rank a live token as pre-token. The exclusion applies
 * only to early rows, like the family-token rule: a watchlist slug is
 * never removed, because the gate demands full watchlist coverage.
 */
const POST_SNAPSHOT_LAUNCHED: Record<string, { token: string; launched: string; source: string }> = {
  'bitfi-basis': { token: 'BFI', launched: '2026-11-20', source: 'Kraken listing' },
};

/** Why a protocol is no longer pre-token although the snapshot says it is, or null. */
export function postSnapshotReason(p: SnapshotProtocol): string | null {
  const launch = POST_SNAPSHOT_LAUNCHED[p.slug];
  if (launch === undefined) return null;
  return `its ${launch.token} token began trading on ${launch.launched} (${launch.source}), after the snapshot date — no longer pre-token`;
}

/** Whether a protocol may be ranked: pre-token and not a wrapped, staked or bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

// ---------------------------------------------------------------- comparables

/**
 * Donor categories for the protocols whose own category has too few live
 * comparables: the nearest kind of work the market already prices. A donor is
 * used only when it has at least `min_comps` live protocols of its own.
 */
const DONORS: Record<string, string> = {
  'Risk Curators': 'Yield Aggregator',
  'Onchain Capital Allocator': 'RWA',
  Restaking: 'Liquid Restaking',
  CeDeFi: 'CEX',
  'Staking Pool': 'Liquid Staking',
  Payments: 'Yield',
  'Governance Incentives': 'Yield',
  'Stablecoin Wrapper': 'CDP',
  'Collateral Markets': 'Lending',
  'CDP Manager': 'CDP',
  Farm: 'Yield',
  'OTC Marketplace': 'Dexs',
  'Options Vault': 'Yield Aggregator',
  'Restaked BTC': 'Liquid Restaking',
  'Uncollateralized Lending': 'Lending',
};

/** The comparables table: median market-cap / TVL of live-token protocols, by category. */
export interface Comparables {
  byCategory: Map<string, { n: number; median: number; min: number; max: number }>;
  global: number;
}

/** Build the comparables from the snapshot's live-token protocols. */
export function buildComparables(snapshot: Snapshot, excludeSlug: string | null = null): Comparables {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.slug === excludeSlug) continue;
    if (isPreToken(p) || p.mcap_usd === null || p.tvl_usd <= 0 || p.category === null) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const list = byCategory.get(p.category) ?? [];
    list.push(ratio);
    byCategory.set(p.category, list);
  }
  const table = new Map<string, { n: number; median: number; min: number; max: number }>();
  for (const [category, values] of byCategory) {
    table.set(category, { n: values.length, median: median(values), min: Math.min(...values), max: Math.max(...values) });
  }
  return { byCategory: table, global: all.length > 0 ? median(all) : 0.2 };
}

/** The category multiple one protocol gets, and where it came from. */
export function categoryMultiple(
  p: SnapshotProtocol,
  comps: Comparables,
  model: ModelConstants,
): { multiple: number; source: string } {
  const clamp = (v: number): number => Math.min(model.multiple_max, Math.max(model.multiple_min, v));
  const own = p.category === null ? undefined : comps.byCategory.get(p.category);
  if (own !== undefined && own.n >= model.min_comps) {
    return { multiple: clamp(own.median), source: `category median (${own.n} live comps)` };
  }
  // Fix-3: two live comparables that agree within 2x are evidence, not noise —
  // use their median instead of a donor or the global. The agreement test is
  // what protects the big rows: Onchain Capital Allocator's two comps disagree
  // 3.2x, so Veda, Upshift, Mellow and Lagoon keep the RWA donor. Only
  // Payments (1.6x apart) and Restaking (1.8x) pass. b14g's own median is
  // 0.0247x, below the 0.05x floor, so it lands on the floor — its category's
  // own evidence, not the global median's 0.2138x.
  if (own !== undefined && own.n === 2 && own.max / own.min <= 2) {
    return { multiple: clamp(own.median), source: `category median (2 live comps, agreeing)` };
  }
  const donor = p.category === null ? undefined : DONORS[p.category];
  if (donor !== undefined) {
    const d = comps.byCategory.get(donor);
    if (d !== undefined && d.n >= model.min_comps) {
      return { multiple: clamp(d.median), source: `donor ${donor} median (${d.n} live comps)` };
    }
  }
  return { multiple: clamp(comps.global), source: 'global median (no category comps)' };
}

// ---------------------------------------------------------------- decision layer (Fix-4)

/** One age bucket of the launch-odds cohort: how many dated protocols of this age already have a token. */
export interface OddsBucket {
  min_days: number;
  max_days: number | null;
  n: number;
  launched: number;
  rate: number;
  label: string;
}

/** The cohort base rates behind every row's launch odds. */
export interface LaunchOdds {
  buckets: OddsBucket[];
  overall_rate: number;
  overall_n: number;
  overall_launched: number;
}

/** The verdict a row carries: farm it, or wait. */
export type Verdict = 'FARM' | 'WAIT';

/** The odds a FARM verdict needs: at least a 1-in-2 cohort base rate. */
export const ODDS_FARM_MIN = 0.5;

/** A quartile of a sorted list, by linear interpolation — the bucket edges come from the data, not by hand. */
function quartile(sorted: number[], f: number): number {
  const i = f * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.min(Math.ceil(i), sorted.length - 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/**
 * The launch-odds cohort: dated protocols that are independent launches.
 * The board's own exclusion discipline applies — no exchange, no versioned
 * pool, no wrapped/staked/bridged product — and a pre-token row that shares
 * its brand with a protocol whose token already trades is not an independent
 * launch either (it is the board's family-token rule, applied to pre-token
 * rows only: applied to token-holders it would be self-referential, since
 * every token-holder shares its own brand). The cohort is snapshot-grounded
 * only: BitFi Basis counts as no-token here, because the snapshot cannot
 * know its 2026-11-20 launch. Bucket edges are the cohort's own age
 * quartiles, rounded to whole days, so the four buckets hold roughly equal
 * counts and the rates are comparable.
 */
export function buildLaunchOdds(snapshot: Snapshot): LaunchOdds {
  const brands = brandWordsOfTokenHolders(snapshot);
  const cohort = snapshot.protocols.filter((p) => {
    if (p.listed_at === null) return false;
    if (exclusionReason(p) !== null) return false;
    if (isPreToken(p) && familyTokenReason(p, brands) !== null) return false;
    return true;
  });
  const ages = cohort.map((p) => ageDays(snapshot.as_of, p.listed_at)!).sort((a, b) => a - b);
  const edges = [0, Math.round(quartile(ages, 0.25)), Math.round(quartile(ages, 0.5)), Math.round(quartile(ages, 0.75))];
  const launched = cohort.filter((p) => !isPreToken(p)).length;
  const buckets: OddsBucket[] = edges.map((min, i) => {
    const max = i + 1 < edges.length ? edges[i + 1]! : null;
    const inBucket = cohort.filter((p) => {
      const a = ageDays(snapshot.as_of, p.listed_at)!;
      return a >= min && (max === null || a < max);
    });
    const nLaunched = inBucket.filter((p) => !isPreToken(p)).length;
    return {
      min_days: min,
      max_days: max,
      n: inBucket.length,
      launched: nLaunched,
      rate: inBucket.length > 0 ? Math.round((nLaunched / inBucket.length) * 10000) / 10000 : 0,
      label: max === null ? `${min}+ days` : `${min}-${max} days`,
    };
  });
  return {
    buckets,
    overall_rate: cohort.length > 0 ? Math.round((launched / cohort.length) * 10000) / 10000 : 0,
    overall_n: cohort.length,
    overall_launched: launched,
  };
}

/** The cohort base rate for a row's age, and the bucket it comes from. Unknown age uses the overall rate. */
export function oddsFor(age: number | null, odds: LaunchOdds): { rate: number; bucket: string } {
  if (age === null) return { rate: odds.overall_rate, bucket: 'unknown age' };
  for (const b of odds.buckets) {
    if (age >= b.min_days && (b.max_days === null || age < b.max_days)) return { rate: b.rate, bucket: b.label };
  }
  const last = odds.buckets[odds.buckets.length - 1]!;
  return { rate: last.rate, bucket: last.label };
}

/** The time a farm step takes, parsed from its own text: one-off minutes, weekly minutes, or hold days. */
function parseStepTime(time: string): { minutes: number; weekly: boolean; days: number } {
  const weekly = /(\d+)\s*minutes?\s*a week/.exec(time);
  if (weekly !== null) return { minutes: Number(weekly[1]), weekly: true, days: 0 };
  const days = /(\d+)\s*days?/.exec(time);
  if (days !== null) return { minutes: 0, weekly: false, days: Number(days[1]) };
  const mins = /(\d+)\s*minutes?/.exec(time);
  if (mins !== null) return { minutes: Number(mins[1]), weekly: false, days: 0 };
  return { minutes: 0, weekly: false, days: 0 };
}

/**
 * Active hours a farm plan takes: the one-off steps plus the weekly step
 * over the hold, in hours. The hold itself is waiting, not work — a plan
 * that holds 30 days does not take 30 days of work.
 */
export function farmHours(steps: FarmStep[]): number {
  let oneOff = 0;
  let weekly = 0;
  let hold = 0;
  for (const s of steps) {
    const t = parseStepTime(s.time);
    if (t.weekly) weekly += t.minutes;
    else if (t.days > 0) hold = Math.max(hold, t.days);
    else oneOff += t.minutes;
  }
  const holdDays = hold > 0 ? hold : 30;
  return Math.round(((oneOff + weekly * (holdDays / 7)) / 60) * 100) / 100;
}

// ---------------------------------------------------------------- validation (Fix-4, L2)

/** One row of the leave-one-out validation table: a category's median prediction error. */
export interface ValidationCategoryRow {
  category: string;
  n: number;
  median_log10_error: number;
}

/** Leave-one-out validation of the multiple leg, overall and per category. */
export interface Validation {
  n: number;
  median_log10_error: number;
  median_pct_error: number;
  within_2x: number;
  within_5x: number;
  within_10x: number;
  median_within_category_spread: number;
  categories: ValidationCategoryRow[];
}

/**
 * Leave-one-out validation: every live-token protocol's market cap
 * predicted from its category's median multiple with itself left out, using
 * the model's own multiple rule (category median, 2-comp agreement, donor,
 * global, clamped). The multiple leg only — growth and maturity multipliers
 * are not validated here, because they move the ranking, not the level.
 * A protocol with a zero or negative recorded market cap is not a live
 * record at all (sixteen snapshot rows record 0 or -1) and is left out.
 * The error is |log10(predicted / actual)|: multiples are multiplicative,
 * so the error is too. The median within-category spread is the context:
 * live multiples inside one category span a median 173x, so a category
 * median can only ever set the level — the order inside a category is
 * set by TVL, which is exact.
 */
export function leaveOneOutValidation(snapshot: Snapshot, model: ModelConstants = MODEL): Validation {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== null,
  );
  const errors: number[] = [];
  const pcts: number[] = [];
  const factors: number[] = [];
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const comps = buildComparables(snapshot, p.slug);
    const { multiple } = categoryMultiple(p, comps, model);
    const predicted = p.tvl_usd * multiple;
    const actual = p.mcap_usd!;
    factors.push(Math.max(predicted / actual, actual / predicted));
    errors.push(Math.abs(Math.log10(predicted / actual)));
    pcts.push(Math.abs(predicted - actual) / actual);
    const list = byCategory.get(p.category!) ?? [];
    list.push(Math.abs(Math.log10(predicted / actual)));
    byCategory.set(p.category!, list);
  }
  const round3 = (n: number): number => Math.round(n * 1000) / 1000;
  const categories: ValidationCategoryRow[] = [...byCategory.entries()]
    .filter(([, v]) => v.length >= 5)
    .map(([category, v]) => ({ category, n: v.length, median_log10_error: round3(median(v)) }))
    .sort((a, b) => a.median_log10_error - b.median_log10_error || (a.category < b.category ? -1 : 1));
  const spreads: number[] = [];
  for (const [category] of byCategory) {
    const ratios = live
      .filter((p) => p.category === category)
      .map((p) => p.mcap_usd! / p.tvl_usd);
    if (ratios.length >= 3) spreads.push(Math.max(...ratios) / Math.min(...ratios));
  }
  return {
    n: live.length,
    median_log10_error: round3(median(errors)),
    median_pct_error: round3(median(pcts)),
    within_2x: factors.filter((f) => f <= 2).length,
    within_5x: factors.filter((f) => f <= 5).length,
    within_10x: factors.filter((f) => f <= 10).length,
    median_within_category_spread: Math.round(median(spreads) * 10) / 10,
    categories,
  };
}

// ---------------------------------------------------------------- scoring

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The multipliers and implied value one protocol gets under the model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  comps: Comparables,
  model: ModelConstants,
): {
  implied: number;
  multiple: number;
  multipleSource: string;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, source } = categoryMultiple(protocol, comps, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult));
  return { implied, multiple, multipleSource: source, growthPct, growthMult, maturityMult, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const comps = buildComparables(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, first.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable protocol, whatever its TVL. The floor
  // is never the whole board, and a small protocol is no worse a subject.
  // Fix-2: the family-token rule applies here only — never to the watchlist.
  // Fix-3: the post-snapshot exclusion applies here only too.
  const brands = brandWordsOfTokenHolders(snapshot);
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p) && familyTokenReason(p, brands) === null && postSnapshotReason(p) === null) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, comps, model);
    return { p, ...v };
  });
  // Strongest implied value first; ties break on TVL, then slug, so the order is total.
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // Fix-4 decision layer: the ranking above is untouched. Each row gains
  // its cohort base rate, its farm hours, and its expected value per hour.
  // The verdict needs the board median net per hour, so it is assigned in
  // a second pass over the finished rows.
  const odds = buildLaunchOdds(snapshot);
  const rows = scored.map((s, i) => {
    const steps = farmSteps(s.p, s.age);
    const hours = farmHours(steps);
    const { rate, bucket } = oddsFor(s.age, odds);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.implied,
      model: {
        // Full precision here: the dashboard recomputes the row from these
        // numbers and must land on the same integer board.json carries.
        category_multiple: s.multiple,
        multiple_source: s.multipleSource,
        growth_pct: s.growthPct,
        growth_multiplier: s.growthMult,
        maturity_multiplier: s.maturityMult,
        age_days: s.age,
      },
      farm_steps: steps.map(stepText),
      launch_odds: rate,
      odds_bucket: bucket,
      farm_hours: hours,
      net_per_hour_usd: Math.max(1, Math.round((s.implied * rate) / hours)),
      verdict: 'WAIT' as Verdict,
    };
  });
  const medianNetPerHour = median(rows.map((r) => r.net_per_hour_usd));
  for (const r of rows) {
    r.verdict = r.launch_odds >= ODDS_FARM_MIN && r.net_per_hour_usd >= medianNetPerHour ? 'FARM' : 'WAIT';
  }
  return rows;
}

// ---------------------------------------------------------------- farm plans

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The possessive of a name: "Veda's", but "Plume Vaults'" — a name ending in s takes only an apostrophe. */
function possessive(name: string): string {
  return name.endsWith('s') ? `${name}'` : `${name}'s`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Typical gas for one transaction on a chain, in dollars. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $5 to $15 of gas';
  if (chain === 'Solana') return 'about $0.05 of gas';
  if (chain === 'Bitcoin') return 'about $2 of network fees';
  if (chain === 'Tron') return 'about $1 of energy fees';
  if (chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism' || chain === 'Ink' || chain === 'Monad' || chain === 'Hyperliquid L1') {
    return 'about $0.50 of gas';
  }
  return 'about $2 of gas';
}

/**
 * The protocol's main farm action, from its category. Curator and allocator
 * protocols are worded conditionally: deposit only where the protocol lists a
 * public vault, because some of them run no public vault at all.
 */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  // The asset a position is funded with: BTC on Bitcoin, USDC everywhere
  // else. Depositing USDC "on Bitcoin" is impossible; BTC-first rows are
  // BTC positions (b14g, Vishwa, Bitlayer YBTC, Chain Fusion, SUBFROST).
  const asset = chain === 'Bitcoin' ? 'BTC' : 'USDC';
  // Bittensor runs no AMM pools: the on-chain action there is staking TAO
  // into a subnet, not providing liquidity to a pool (dTAO).
  if (chain === 'Bittensor') {
    return `Stake $${capital} of TAO into a Bittensor subnet through ${name} on Bittensor and keep the stake delegated.`;
  }
  if (c.includes('risk curator') || c.includes('onchain capital allocator') || c.includes('curator') || c.includes('allocator')) {
    return `Deposit $${capital} of USDC into a public ${name} vault on ${chain} where the protocol lists one, and keep the vault shares.`;
  }
  if (c.includes('restak')) return `Restake $${capital} of ${chain === 'Bitcoin' ? 'BTC' : 'ETH or a liquid staking token'} through ${name} on ${chain} and keep the restaking receipt.`;
  // A CDP mints a stable asset against locked collateral; it is not a
  // lend-and-borrow loop. The old wording told farmers to supply USDC and
  // borrow 30% of it, which no CDP does (USDD, BIMA CDP).
  if (c.includes('cdp') || c.includes('collateral')) {
    // The collateral is BTC when the protocol runs on Bitcoin, even when
    // Bitcoin is not its first chain (BTCFi CDP lists Bifrost Network first).
    const collateral = p.chains.includes('Bitcoin') ? 'BTC' : asset;
    return `Lock $${capital} of ${collateral} as collateral in ${name} on ${chain} and mint the stable asset against it, keeping the collateral ratio above the protocol's minimum.`;
  }
  if (c.includes('lend')) {
    return `Supply $${capital} of ${asset} to ${name} on ${chain}, then borrow 30% of it in the same app to show both sides of the market.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${possessive(name)} main pool on ${chain} and keep the LP position open.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} of USDC into ${possessive(name)} highest-TVL vault on ${chain} and keep the vault shares.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds in the destination app.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position.`;
  }
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one small position on a market that settles within the month.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the app.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${possessive(name)} tokenised yield asset on ${chain} and hold it to accrue the yield.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('payment') || c.includes('card')) return `Spend $${capital} through ${name} on ${chain} and keep the receipts as activity.`;
  // A chain row IS the chain: the bridge lands on the protocol itself, not on
  // the L1 it settles on. The old wording told farmers to bridge onto
  // Ethereum "through Abstract" (backwards), onto Noble "through Noble"
  // (redundant) and onto BSquared "through Hive Protocol" (the wrong chain).
  if (c.includes('chain')) return `Bridge $${capital} of USDC onto ${name} and use it in one app there.`;
  if (c.includes('governance')) return `Deposit $${capital} into ${name}'s incentive pool on ${chain} and vote once while the position is open.`;
  // Basis trading is a delta-neutral position (long spot, short the perp),
  // not a plain deposit: the farm action is the basis vault, not a USDC deposit.
  if (c.includes('basis')) return `Deposit $${capital} of USDC into ${possessive(name)} basis vault on ${chain} to open a delta-neutral basis position, and keep the position open.`;
  // An OTC marketplace sells tokenised assets; there is no deposit to keep open.
  if (c.includes('otc')) return `Buy $${capital} of a tokenised asset listed on ${name} on ${chain} and hold the position.`;
  return `Deposit $${capital} of ${asset} into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action, from the protocol's category. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (chain === 'Bittensor') {
    return `Move half the stake to a second subnet on ${name} and confirm the delegation lands.`;
  }
  if (c.includes('risk curator') || c.includes('onchain capital allocator') || c.includes('curator') || c.includes('allocator')) {
    return `Split a second $${Math.round(capital / 2)} across a different ${name} vault on ${chain} so the activity is not a single deposit.`;
  }
  if (c.includes('restak')) return `Delegate the restaked position to a second operator on ${name} and confirm the delegation lands.`;
  if (c.includes('cdp') || c.includes('collateral')) return `Repay part of the minted stable asset on ${name} after a week, then mint again, so the position is active across two snapshots.`;
  if (c.includes('lend')) return `Repay half the borrow on ${name} after a week, then borrow again, so the loan is active across two snapshots.`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Add liquidity to a second ${name} pool on ${chain} with a different pair.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Move half the deposit into a second ${name} vault with a different strategy.`;
  if (c.includes('bridge')) return `Bridge a smaller amount back through ${name} so the round trip is recorded.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Close the first position on ${name} and open a second one in the opposite direction.`;
  if (c.includes('prediction')) return `Place a second position on a different ${name} market in another category.`;
  if (c.includes('stable')) return `Swap half the stable balance into a second asset ${name} supports, then swap it back.`;
  if (c.includes('rwa')) return `Subscribe to a second ${name} yield product with a different maturity.`;
  if (c.includes('insurance')) return `Buy a second, smaller cover on ${name} for a different protocol.`;
  if (c.includes('staking')) return `Stake a second tranche through ${name} after the first one is confirmed.`;
  if (c.includes('payment') || c.includes('card')) return `Make a second spend through ${name} in a different merchant category.`;
  if (c.includes('chain')) return `Use the bridged funds in a second app on ${name}.`;
  if (c.includes('governance')) return `Vote on a second ${name} proposal while the deposit is open.`;
  if (c.includes('basis')) return `Add a second $${Math.round(capital / 2)} to a different ${name} basis market the following week so the activity is not a single position.`;
  if (c.includes('otc')) return `Buy a second, smaller ${name} listing in a different asset class the following week.`;
  return `Make a second, different deposit into ${name} on ${chain} the following week.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${Math.round(capital / 2)} of capital and ${gas}`,
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week on ${p.name}, such as a deposit, a swap or a vote.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before committing the full amount, test with a $10 deposit first and withdraw it to confirm the exit works.`,
      cost: '$10 of capital and one extra transaction',
      time: '10 minutes',
    },
    {
      text: `Before you withdraw, open ${possessive(p.name)} own points or rewards page and claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log.`,
      cost: 'no fee to check, and never pay to claim',
      time: '15 minutes',
    },
  ];
}

// ---------------------------------------------------------------- dashboard data

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The set-aside pre-token protocols, by TVL, with the reason each is not a launch. */
export function setAsideRows(snapshot: Snapshot, excludeSlugs: Set<string> = new Set()): SetAsideRow[] {
  const brands = brandWordsOfTokenHolders(snapshot);
  const reasonFor = (p: SnapshotProtocol): string | null => exclusionReason(p) ?? postSnapshotReason(p) ?? familyTokenReason(p, brands);
  return snapshot.protocols
    .filter((p) => isPreToken(p) && reasonFor(p) !== null && !excludeSlugs.has(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, SET_ASIDE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      reason: reasonFor(p)!,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    multiple_source: row.model.multiple_source,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_steps: row.farm_steps,
    launch_odds: row.launch_odds,
    odds_bucket: row.odds_bucket,
    farm_hours: row.farm_hours,
    net_per_hour_usd: row.net_per_hour_usd,
    verdict: row.verdict,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const comps = buildComparables(snapshot);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  // A watchlist slug stays on the board even when its category is set aside
  // (Saturn is a Stablecoin Wrapper and on the watchlist), so the Set aside
  // view must not list it a second time: it shows only excluded records
  // that are not on the board.
  const boardSlugs = new Set(board.map((r) => r.slug));
  const setAside = setAsideRows(snapshot, boardSlugs);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const comparables: ComparableRow[] = [...comps.byCategory.entries()]
    .filter(([, v]) => v.n >= model.min_comps)
    .map(([category, v]) => ({ category, comps: v.n, median_multiple: round4(v.median) }))
    .sort((a, b) => b.median_multiple - a.median_multiple || (a.category < b.category ? -1 : 1));
  const odds = buildLaunchOdds(snapshot);
  const validation = leaveOneOutValidation(snapshot, model);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    set_aside_size: setAside.length,
    global_multiple: round4(comps.global),
    comparables,
    rows: board.map(radarRow),
    live,
    set_aside: setAside,
    odds_buckets: odds.buckets,
    odds_overall_rate: odds.overall_rate,
    odds_overall_n: odds.overall_n,
    odds_overall_launched: odds.overall_launched,
    verdict_median_net_per_hour_usd: Math.round(median(board.map((r) => r.net_per_hour_usd))),
    validation,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
    return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (typeof r.launch_odds !== 'number' || r.launch_odds < 0 || r.launch_odds > 1) return `${r.slug} has launch odds ${r.launch_odds}`;
    if (typeof r.farm_hours !== 'number' || !(r.farm_hours > 0)) return `${r.slug} has farm hours ${r.farm_hours}`;
    if (!Number.isSafeInteger(r.net_per_hour_usd) || r.net_per_hour_usd <= 0) return `${r.slug} has net per hour ${r.net_per_hour_usd}`;
    if (r.verdict !== 'FARM' && r.verdict !== 'WAIT') return `${r.slug} has verdict ${r.verdict}`;
    if (typeof r.odds_bucket !== 'string' || r.odds_bucket.length === 0) return `${r.slug} has no odds bucket`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
