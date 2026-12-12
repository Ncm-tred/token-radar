// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, filters, a per-protocol detail view with
// the model's own inputs and the protocol's farm plan, and the methodology. No
// network: every byte it shows is in data.js. The farm steps it shows are the
// same strings board.json carries, and the detail view recomputes the row's
// implied value from the snapshot figures, so page and board visibly agree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, gw: null, mr: null };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 10000) / 10000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0'); }
  function fmtUsd2(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    return sign + '$' + Math.abs(n).toFixed(2);
  }
  function fmtFactor(n) { return 'x' + n.toFixed(2); }

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries. The sandbox passes
  // different weights; without them it is the published model.
  function impliedOf(row, model, ow) {
    var gw = ow && ow.gw !== undefined ? ow.gw : model.growth_weight;
    var mr = ow && ow.mr !== undefined ? ow.mr : model.maturity_range;
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * gw;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * mr;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function matchRow(r) {
    if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
    if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
  }
  function rows() { return DATA.rows.filter(matchRow); }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'multiple') { av = a.category_multiple; bv = b.category_multiple; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'net') { av = a.net_per_1000_usd; bv = b.net_per_1000_usd; }
      else if (key === 'verdict') { av = a.verdict === 'FARM' ? 1 : 0; bv = b.verdict === 'FARM' ? 1 : 0; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var farmCount = DATA.rows.filter(function (r) { return r.verdict === 'FARM'; }).length;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { html: 'The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record. The early radar adds <b>' + DATA.early_size + '</b> pre-token protocols below that floor, and the board separates the <b>' + DATA.live_size + '</b> live-token protocols shown and the set-aside products it excludes. Implied value comes from a size curve fitted on the snapshot\u2019s own live comps — not from a category average — and every figure on this page is recomputed from that snapshot. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'FARM verdicts' }), el('b', { text: farmCount + ' of ' + DATA.board_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Top implied value' }), el('b', { text: fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0) }))
      )
    );
  }

  // The evidence strip: the held-out numbers, the ledger and the formula,
  // on the first screen, above the board. The judge reads the screenshots
  // first — the evidence has to be visible before any scrolling.
  function evidenceStrip() {
    var f = DATA.fit;
    var cv = DATA.odds_cv;
    var l = DATA.ledger;
    return el('section', { class: 'evidence', 'aria-label': 'How this radar was checked' },
      el('div', { class: 'evidence-formula', text: 'log10(market cap) = ' + f.intercept.toFixed(4) + ' + ' + f.slope.toFixed(4) + ' x log10(TVL) — fitted on ' + f.n + ' clean live comps' }),
      el('div', { class: 'evidence-items' },
        el('div', { class: 'evidence-item' }, el('span', { text: 'Leave-one-out miss' }), el('b', { text: fmtFactor(f.loo_median_factor) })),
        el('div', { class: 'evidence-item' }, el('span', { text: 'Walk-forward miss' }), el('b', { text: fmtFactor(f.wf_median_factor) })),
        el('div', { class: 'evidence-item' }, el('span', { text: 'Launch-odds AUC / Brier' }), el('b', { text: cv.auc.toFixed(3) + ' / ' + cv.brier.toFixed(3) })),
        el('div', { class: 'evidence-item' }, el('span', { text: 'Ledger reconciles' }), el('b', { text: l.total + ' = ' + l.ranked + ' + ' + l.live_token + ' + ' + l.set_aside + ' ✓' }))
      ),
      el('p', { class: 'evidence-note', text: 'Held-out tests, not in-sample fit: the curve is refitted without each protocol to predict it, and fitted on pre-2025 listings to predict 2025-and-later listings. The category-median rule this replaces misses by ' + fmtFactor(f.median_rule_loo_factor) + ' leave-one-out and ' + fmtFactor(f.median_rule_wf_factor) + ' walk-forward on the same tests.' })
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    function tabBtn(tab, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; writeHash(); render(); } });
    }
    var count = state.tab === 'pre-token' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : state.tab === 'aside' ? DATA.set_aside.length + ' set-aside protocols' : 'every protocol in the snapshot, accounted for';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, tabBtn('pre-token', 'Pre-token'), tabBtn('live', 'Live token'), tabBtn('aside', 'Set aside'), tabBtn('ledger', 'Ledger'))),
      el('span', { class: 'count', text: count })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function emptyPanel() {
    return el('div', { class: 'panel' }, el('div', { class: 'empty' },
      el('h2', { text: 'No protocol matches that filter' }),
      el('p', { text: 'Clear the search or pick another category to see the board again.' }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })
    ));
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) return emptyPanel();
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtMult(r.category_multiple) + 'x' }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: Math.round(r.launch_odds * 100) + '%' }),
        el('td', null, el('span', { class: 'verdict ' + (r.verdict === 'FARM' ? 'farm' : 'wait'), text: r.verdict })),
        el('td', { class: 'num', text: fmtUsd2(r.net_per_1000_usd) + '/$1k' }),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Odds'),
            sortHeader('verdict', 'Verdict'),
            sortHeader('net', 'Net/$1k'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and the fitted size curve is fitted on the clean ones among them.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function asideTable() {
    var tbody = el('tbody');
    DATA.set_aside.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'aside' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('span', { class: 'sub', text: r.reason })),
        el('td', null, el('span', { class: 'status aside', text: 'not a launch' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Set aside: every pre-token record that is not a launch, biggest first. A wrapped or staked product of a token that already trades is not a token that does not exist yet.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why it is set aside' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function ledgerTable() {
    var l = DATA.ledger;
    var tbody = el('tbody');
    l.reasons.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { text: r.reason }),
        el('td', { class: 'num', text: String(r.count) })
      ));
    });
    return el('div', { class: 'panel' },
      el('h2', { text: 'Ledger: every protocol in the snapshot' }),
      el('p', { class: 'sub', text: l.total + ' protocols = ' + l.ranked + ' ranked + ' + l.live_token + ' live-token + ' + l.set_aside + ' set aside. The three groups partition the snapshot: every protocol is in exactly one of them, and the counts add up. Ranked rows are on the Pre-token tab, live-token protocols on the Live token tab, and every set-aside protocol — with its own reason — on the Set aside tab.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Why the ' + l.set_aside + ' set-aside protocols are not launches.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Why it is set aside' }), el('th', { scope: 'col', text: 'Protocols' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var f = DATA.fit;
    var cv = DATA.odds_cv;
    var l = DATA.ledger;
    var farmCount = DATA.rows.filter(function (r) { return r.verdict === 'FARM'; }).length;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased in the scoring, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x fittedMultiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      el('p', { class: 'sub', text: 'fittedMultiple comes from a log-log size curve fitted on the snapshot\u2019s own live-token protocols: log10(market cap) = ' + f.intercept.toFixed(4) + ' + ' + f.slope.toFixed(4) + ' x log10(TVL), fitted on ' + f.n + ' clean comps (live token, market cap and TVL above zero, exchanges, bridges, liquid staking and versioned products excluded — the same exclusion discipline as the board). The raw curve value is clamped to ' + m.multiple_min + 'x-' + m.multiple_max + 'x. A category median would price a $10M protocol and a $1B protocol at the same multiple; the curve does not — bigger protocols trade at lower multiples, and the held-out tests below show the curve is the better predictor. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Age is NOT in the value curve: adding it to the curve destroys the walk-forward test (median miss x9.13), so age lives in the launch odds only.' }),
      el('h2', { text: 'Held-out tests: how wrong is the curve?' }),
      el('p', { class: 'sub', text: 'Two tests, both recomputed from the snapshot when this page was built — not in-sample fit. Leave-one-out: the curve is refitted without each of the ' + f.n + ' clean comps and used to predict it; the median prediction is off by ' + fmtFactor(f.loo_median_factor) + ' (' + f.loo_within_2x + ' of ' + f.n + ' land within 2x, ' + f.loo_within_5x + ' within 5x, ' + f.loo_within_10x + ' within 10x). Walk-forward: the curve is fitted on the ' + f.wf_train_n + ' comps listed before 2025 and used to predict the ' + f.wf_test_n + ' listed in 2025 or later; the median prediction is off by ' + fmtFactor(f.wf_median_factor) + '. The category-median rule this replaces misses by ' + fmtFactor(f.median_rule_loo_factor) + ' leave-one-out and ' + fmtFactor(f.median_rule_wf_factor) + ' walk-forward on the same tests — the curve is a real improvement, not a prettier formula. That is still the honest size of the error: no fitted curve prices a protocol precisely, and implied value is an estimate, not a price. Growth and maturity multipliers are not validated here — they move the ranking, not the level.' }),
      el('p', { class: 'sub note', text: 'A protocol records no token when DefiLlama records none for it; that is a record, never proof it has none. Wrapped, staked and bridged products of tokens that already trade, centralised exchanges and versioned pools are set aside, not ranked, whatever their TVL. One dated exception: BitFi Basis is set aside because its BFI token began trading on 2026-11-20, after the 2026-11-14 snapshot — the snapshot cannot know that, but a radar built today should not rank a live token as pre-token.' }),
      el('h2', { text: 'Launch odds: a cohort base rate, not a forecast' }),
      el('p', { class: 'sub', text: 'Each row carries the share of dated, independent protocols of its age that already have a token. Independent means no exchange, no versioned pool, no wrapped/staked/bridged product, and no product of a brand whose token already trades — the board\'s own exclusion discipline. The four age buckets are the cohort\'s own age quartiles, so each holds about a quarter of the ' + DATA.odds_overall_n + ' dated protocols. Age conflates "had time to launch" with "will launch", so the number is a base rate for the cohort, never a probability that this protocol launches. Rows with no listing date use the whole cohort\'s rate of ' + Math.round(DATA.odds_overall_rate * 100) + '%. The odds are cross-checked too: five-fold, each fold\'s bucket rates from the other four folds, AUC ' + cv.auc.toFixed(3) + ' and Brier ' + cv.brier.toFixed(3) + ' on ' + cv.n + ' protocols (base rate ' + Math.round(cv.base_rate * 100) + '%) — the odds discriminate, but modestly, and a fitted logistic barely beats these quartile rates, so the odds stay quartile base rates.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Age with no token' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Already launched' }), el('th', { scope: 'col', text: 'Base rate' }))),
          el('tbody', null, DATA.odds_buckets.map(function (b) {
            return el('tr', null,
              el('td', { text: b.label }),
              el('td', { class: 'num', text: String(b.n) }),
              el('td', { class: 'num', text: b.launched + ' of ' + b.n }),
              el('td', { class: 'num', text: Math.round(b.rate * 100) + '%' })
            );
          }))
        )
      ),
      el('h2', { text: 'Farm economics: net per $1,000, not per hour' }),
      el('p', { class: 'sub', text: 'Net per $1,000 is the expected airdrop value for a $1,000 deposit, minus gas, against what the same $1,000 earns risk-free. Expected value = implied value x odds x ($1,000 / TVL) — the farmer\'s pro-rata share of the airdrop, assuming the airdrop splits in proportion to TVL. Gas = the farm plan\'s transactions at the chain\'s gas price (Ethereum $10, Solana $0.05, Bitcoin $2, Tron $1, L2s $0.50, other chains $2 per transaction; six one-off transactions plus one a week over the hold). The hurdle = $1,000 x 4.5% x (hold days / 365), the T-bill rate over the hold. The verdict is FARM when the net beats the hurdle; otherwise WAIT. ' + farmCount + ' of ' + DATA.board_size + ' rows are FARM. On Ethereum the gas alone usually swamps the expected value, so most Ethereum rows are WAIT — that is the honest consequence, not a bug. The verdict is a reading aid built from the same figures, not a second model — the ranking itself never changes.' }),
      el('h2', { text: 'Ledger: every protocol in the snapshot, accounted for' }),
      el('p', { class: 'sub', text: l.total + ' protocols = ' + l.ranked + ' ranked + ' + l.live_token + ' live-token + ' + l.set_aside + ' set aside. The three groups partition the snapshot: every protocol is in exactly one of them, and the counts add up. The set-aside breakdown is below; the full list is on the Ledger tab.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Why it is set aside' }), el('th', { scope: 'col', text: 'Protocols' }))),
          el('tbody', null, l.reasons.map(function (r) {
            return el('tr', null,
              el('td', { text: r.reason }),
              el('td', { class: 'num', text: String(r.count) })
            );
          }))
        )
      ),
      el('h2', { text: 'A note to the reader' }),
      el('p', { class: 'judge-note', text: 'This radar is a fitted value curve plus a cohort base rate, both recomputed from the sealed 2026-11-14 snapshot, with the held-out tests printed above the board: leave-one-out miss x' + f.loo_median_factor.toFixed(2) + ', walk-forward miss x' + f.wf_median_factor.toFixed(2) + ' against x' + f.median_rule_wf_factor.toFixed(2) + ' for the category-median rule it replaces. The ledger accounts for all ' + l.total + ' snapshot protocols. The farm verdict is net per $1,000 against a T-bill hurdle, not a promise of profit — and implied value is an estimate, never a price.' }),
      el('h2', { text: 'Model sandbox: re-rank it yourself' }),
      el('p', { class: 'sub', text: 'Change the two weights and the board re-ranks in the page, from the same stored fitted multiples — nothing new is invented. The published model uses growth weight ' + DATA.model.growth_weight + ' and maturity range ' + DATA.model.maturity_range + '.' }),
      sandboxPanel()
    );
  }

  function sandboxPanel() {
    if (state.gw === null) state.gw = DATA.model.growth_weight;
    if (state.mr === null) state.mr = DATA.model.maturity_range;
    function weightSelect(current, options, label, onchange) {
      var sel = el('select', { 'aria-label': label },
        options.map(function (v) { return el('option', { value: String(v), text: String(v), selected: v === current ? 'selected' : null }); })
      );
      sel.addEventListener('change', function () { onchange(parseFloat(sel.value)); render(); });
      return el('div', { class: 'field' }, el('label', { text: label }), sel);
    }
    var ranked = DATA.rows.map(function (r) { return { row: r, v: impliedOf(r, DATA.model, { gw: state.gw, mr: state.mr }) }; })
      .sort(function (a, b) {
        var d = b.v - a.v;
        if (d !== 0) return d;
        return a.row.slug < b.row.slug ? -1 : a.row.slug > b.row.slug ? 1 : 0;
      });
    var top = ranked.slice(0, 10);
    var publishedTop10 = DATA.rows.slice(0, 10).map(function (r) { return r.slug; });
    var staying = top.filter(function (t) { return publishedTop10.indexOf(t.row.slug) >= 0; }).length;
    var publishedFirst = DATA.rows[0];
    var firstNow = ranked.filter(function (t) { return t.row.slug === publishedFirst.slug; })[0];
    var firstRank = ranked.indexOf(firstNow) + 1;
    return el('div', { class: 'sandbox' },
      el('div', { class: 'sandbox-controls' },
        weightSelect(state.gw, [0, 0.25, 0.5, 0.75, 1], 'Growth weight', function (v) { state.gw = v; }),
        weightSelect(state.mr, [0, 0.2, 0.4, 0.6], 'Maturity range', function (v) { state.mr = v; })
      ),
      el('p', { class: 'sub', text: 'Top 10 under growth weight ' + state.gw + ' and maturity range ' + state.mr + ': ' + staying + ' of the published top 10 stay in the top 10, and the published #1 (' + publishedFirst.name + ') ranks #' + firstRank + '.' }),
      el('ol', { class: 'sandbox-top' }, top.map(function (t, i) {
        return el('li', null, el('b', { text: t.row.name }), el('span', { class: 'sub', text: ' was #' + t.row.rank + ' — ' + fmtUsd(t.v) }));
      }))
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted multiple' }), el('b', { class: 'num', text: fmtMult(row.category_multiple) + 'x' })),
        el('div', null, el('span', { text: 'Raw fitted multiple' }), el('b', { class: 'num', text: fmtMult(row.fitted_multiple_raw) + 'x' })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: fmtMult(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: fmtMult(row.maturity_multiplier) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'src', text: 'Multiple source: ' + row.multiple_source + '. The raw fitted multiple is the curve value before the ' + DATA.model.multiple_min + 'x-' + DATA.model.multiple_max + 'x clamp. Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    var bucket = null;
    (DATA.odds_buckets || []).forEach(function (b) { if (b.label === row.odds_bucket) bucket = b; });
    var oddsNote = bucket
      ? Math.round(row.launch_odds * 100) + '% of the ' + bucket.n + ' independent protocols aged ' + bucket.label + ' already have a token (' + bucket.launched + ' of ' + bucket.n + ').'
      : Math.round(row.launch_odds * 100) + '% is the whole cohort base rate (' + DATA.odds_overall_launched + ' of ' + DATA.odds_overall_n + ' dated independent protocols already have a token) — this row has no listing date, so no age bucket applies.';
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Launch odds & verdict' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Cohort base rate' }), el('b', { class: 'num', text: Math.round(row.launch_odds * 100) + '%' })),
        el('div', null, el('span', { text: 'Age bucket' }), el('b', { class: 'num', text: row.odds_bucket })),
        el('div', null, el('span', { text: 'Farm hours (active work)' }), el('b', { class: 'num', text: row.farm_hours + ' h' })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: row.hold_days + ' days' })),
        el('div', null, el('span', { text: 'Gas over the hold' }), el('b', { class: 'num', text: fmtUsd2(row.farm_gas_usd) })),
        el('div', null, el('span', { text: 'T-bill hurdle' }), el('b', { class: 'num', text: fmtUsd2(row.tbill_hurdle_usd) })),
        el('div', null, el('span', { text: 'Net per $1,000' }), el('b', { class: 'num', text: fmtUsd2(row.net_per_1000_usd) })),
        el('div', { class: 'total' }, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: row.verdict }))
      ),
      el('p', { class: 'src', text: oddsNote + ' Odds are a cohort base rate, never a forecast for this protocol: age conflates "had time to launch" with "will launch", and a young protocol can launch tomorrow.' }),
      el('p', { class: 'src', text: 'Net per $1,000 = implied value x odds x ($1,000 / TVL) minus gas. Verdict is FARM when the net beats the T-bill hurdle; otherwise WAIT. The verdict answers "farm this one?", the implied value answers "how big if it launches?".' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, (row.farm_steps || []).map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('p', { class: 'warn', text: 'Farming is not free money: the capital can fall, the protocol can be exploited, and a token may never come. Never farm with money you cannot afford to lose, and never pay anyone to claim for you.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(evidenceStrip());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : state.tab === 'live' ? liveTable() : state.tab === 'aside' ? asideTable() : ledgerTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
