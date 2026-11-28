// Token Radar's model, as the dashboard runs it. This is the same arithmetic
// lib/model.ts runs in main.ts — TVL, 7-day growth and no-token age in, one
// implied value out — so the page can recompute any row from the snapshot
// figures and check the number board.json carries.
//
//   implied = max(1, round(tvl_usd x base_multiple
//                  x (1 + clamp(change_7d, -60, 120) / 100 x growth_weight)
//                  x (maturity_floor + min(age_days, 1095) / 1095 x maturity_range)))
//   age unknown -> 365 days. No protocol name is special-cased.
(function (root) {
  'use strict';

  var MODEL = {
    growth_weight: 0.25,
    growth_floor: -60,
    growth_cap: 120,
    maturity_floor: 0.8,
    maturity_range: 0.2,
    maturity_days: 1095,
    unknown_age_days: 365
  };

  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  function clampGrowth(change7d, model) {
    var g = (change7d === null || change7d === undefined) ? 0 : change7d;
    return Math.min(model.growth_cap, Math.max(model.growth_floor, g));
  }

  function ageFor(row, model) {
    var age = (row.age_days === null || row.age_days === undefined) ? model.unknown_age_days : row.age_days;
    return Math.max(0, Math.min(age, model.maturity_days));
  }

  // The multipliers and the implied value for one row. `overrides` lets the
  // sandbox try other weights; with none it is the board's own model.
  function impliedValue(row, model, overrides) {
    var m = model || MODEL;
    var gw = overrides && overrides.growth_weight !== undefined ? overrides.growth_weight : m.growth_weight;
    var mr = overrides && overrides.maturity_range !== undefined ? overrides.maturity_range : m.maturity_range;
    // The sandbox keeps the maturity band topped at 1.0: floor = 1 - range.
    var mf = overrides && overrides.maturity_range !== undefined ? 1 - mr : m.maturity_floor;
    var growth = clampGrowth(row.change_7d, m);
    var growthMult = 1 + (growth / 100) * gw;
    var maturityMult = mf + (ageFor(row, m) / m.maturity_days) * mr;
    var base = m.base_multiple;
    var implied = Math.max(1, Math.round(row.tvl_usd * base * growthMult * maturityMult));
    return {
      implied: implied,
      growth_pct: growth,
      growth_multiplier: round4(growthMult),
      maturity_multiplier: round4(maturityMult),
      age_days: (row.age_days === null || row.age_days === undefined) ? null : row.age_days,
      base_multiple: base
    };
  }

  // --- farm plans: derived from the row's own category, first chain, TVL and
  // age, never from a hand-written list of names. The only name a step may
  // carry is the row's own.

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }

  function gasUsd(chain) {
    var c = (chain || '').toLowerCase();
    if (c === 'ethereum') return 8;
    if (c === 'solana') return 0.02;
    if (c === 'bsc' || c === 'bnb chain' || c === 'bnb') return 0.3;
    if (c === 'polygon') return 0.1;
    if (c === 'arbitrum' || c === 'optimism' || c === 'base' || c.indexOf('l2') >= 0) return 0.5;
    return 2;
  }

  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC on ' + name + ' (' + chain + ') and leave the supply open.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Post $' + capital + ' of USDC as margin on ' + name + ' (' + chain + ') and open one small hedged position.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to the main pool on ' + name + ' (' + chain + ') and keep the LP position open.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return 'Deposit $' + capital + ' of USDC into the main vault on ' + name + ' (' + chain + ') and keep the shares.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' of the chain asset through ' + name + ' (' + chain + ') and keep the staking receipt.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then use the bridged funds inside its app.';
    if (c.indexOf('prediction') >= 0) return 'Fund ' + name + ' with $' + capital + ' on ' + chain + ' and take one market position.';
    if (c.indexOf('rwa') >= 0 || c.indexOf('reserve') >= 0 || c.indexOf('stable') >= 0) return 'Mint or hold $' + capital + ' of the yield-bearing asset on ' + name + ' (' + chain + ').';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('capital') >= 0) return 'Allocate $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the allocation receipt.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('launchpad') >= 0) return 'Join one ' + name + ' launch on ' + chain + ' with $' + capital + ' and complete its participation steps.';
    if (c.indexOf('nft') >= 0) return 'Buy or mint one entry-level item on ' + name + ' (' + chain + ') for about $' + capital + ' and hold it.';
    if (c.indexOf('payment') >= 0 || c.indexOf('card') >= 0) return 'Spend $' + capital + ' through ' + name + ' on ' + chain + ' and keep the transaction receipts.';
    if (c.indexOf('privacy') >= 0 || c.indexOf('ai') >= 0 || c.indexOf('decentralized ai') >= 0) return 'Use ' + name + ' on ' + chain + ' with $' + capital + ' of volume and keep the usage record.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'adjust the supply, borrow a small amount and repay it';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'swap a small amount and add or remove a little liquidity';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'open and close one small hedged trade';
    if (c.indexOf('bridge') >= 0) return 'bridge a small amount and use it in the destination app';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'claim rewards and restake them';
    if (c.indexOf('prediction') >= 0) return 'settle one position and open the next';
    if (c.indexOf('rwa') >= 0 || c.indexOf('stable') >= 0) return 'check the yield accrual and top up a little';
    if (c.indexOf('governance') >= 0) return 'vote on one proposal';
    return 'make one deposit, swap, vote or other on-chain action';
  }

  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
    return s;
  }

  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var gas = gasUsd(chain);
    var hold = holdDaysFor(p.age_days);
    var gasTxt = gas < 1 ? '$' + gas + ' of gas' : 'about $' + gas + ' of gas';
    return [
      { text: 'Open a fresh wallet that holds only the farming funds, and write its seed phrase on paper, never in a screenshot or a chat.', cost: 'no cost to create the wallet', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gasTxt + ' for the transaction', time: '15 minutes to set up' },
      { text: 'Once a week, ' + weeklyFor(p) + ' so the wallet stays active in the protocol\'s records.', cost: gasTxt + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity spans more than one snapshot of the protocol.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before withdrawing, open the protocol\'s own points or rewards page and claim only from the link that page publishes.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet address, the dates and every transaction hash in a farm log so the position can be repeated or unwound.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  var api = { MODEL: MODEL, impliedValue: impliedValue, farmSteps: farmSteps, gasUsd: gasUsd, stepText: stepText };
  root.RADAR_MODEL = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
