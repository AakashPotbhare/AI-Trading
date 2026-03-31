import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildSymbolDecision } from '../src/services/symbol-decision-engine.ts';
import { buildTradeAlertSnapshot } from '../src/services/trade-alerts.ts';
import { buildOpportunityPrioritySnapshot } from '../src/services/opportunity-priority.ts';
import type { TradeIdeaSnapshot } from '../src/services/trade-ideas.ts';
import type { SectorRotationSnapshot } from '../src/services/sector-rotation.ts';
import type { TradingPreferences } from '../src/services/trading-preferences.ts';

const pulse = [
  { symbol: '^NSEI', name: 'Nifty 50', display: 'NIFTY', price: 22000, change: 0.8, currency: 'INR' },
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries', display: 'RELIANCE', price: 3020, change: 2.3, currency: 'INR' },
  { symbol: 'ONGC.NS', name: 'Oil and Natural Gas', display: 'ONGC', price: 312, change: 2.1, currency: 'INR' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank', display: 'HDFCBANK', price: 1680, change: -0.5, currency: 'INR' },
  { symbol: 'SBIN.NS', name: 'State Bank of India', display: 'SBIN', price: 810, change: -0.9, currency: 'INR' },
];

const ideas: TradeIdeaSnapshot = {
  generatedAt: '2026-03-18T00:00:00.000Z',
  sessionLabel: 'Opening drive',
  summary: 'test',
  ideas: [
    {
      id: 'energy-idea',
      headline: 'Energy tailwind',
      sector: 'Energy',
      symbols: ['RELIANCE.NS', 'ONGC.NS'],
      leadingSymbol: 'RELIANCE.NS',
      action: 'buy-bias',
      confidence: 0.78,
      timeHorizon: 'intraday',
      whyItMatters: 'Energy is leading the tape.',
      evidence: 'test',
      marketContext: 'test',
      setup: 'test',
      risk: 'test',
      trigger: 'test',
    },
    {
      id: 'banks-idea',
      headline: 'Banks under pressure',
      sector: 'Banks',
      symbols: ['HDFCBANK.NS', 'SBIN.NS'],
      leadingSymbol: 'HDFCBANK.NS',
      action: 'reduce-risk',
      confidence: 0.71,
      timeHorizon: 'intraday',
      whyItMatters: 'Banks are weak.',
      evidence: 'test',
      marketContext: 'test',
      setup: 'test',
      risk: 'test',
      trigger: 'test',
    },
  ],
};

const leadingSectors: SectorRotationSnapshot = {
  generatedAt: '2026-03-18T00:00:00.000Z',
  summary: 'Energy leads.',
  items: [
    {
      sector: 'Energy',
      symbol: 'RELIANCE.NS',
      change: 2.3,
      relativeStrength: 1.5,
      breakoutState: 'breakout',
      intradayState: 'above-vwap',
      leadershipScore: 3.7,
      stance: 'leading',
      note: 'Energy is leading.',
    },
    {
      sector: 'Banks',
      symbol: 'HDFCBANK.NS',
      change: -0.5,
      relativeStrength: -1.3,
      breakoutState: 'trend-down',
      intradayState: 'below-vwap',
      leadershipScore: -2.6,
      stance: 'lagging',
      note: 'Banks are lagging.',
    },
  ],
};

const laggingSectors: SectorRotationSnapshot = {
  ...leadingSectors,
  items: leadingSectors.items.map((item) => item.sector === 'Energy'
    ? { ...item, stance: 'lagging', leadershipScore: -1.8, note: 'Energy is no longer leading.' }
    : { ...item, stance: 'leading', leadershipScore: 2.2, note: 'Banks are temporarily leading.' }),
};

const preferences: TradingPreferences = {
  riskMode: 'balanced',
  alertSensitivity: 'balanced',
  enableBreakoutAlerts: true,
  enableReclaimAlerts: true,
  enableRiskOffAlerts: true,
  preferWatchlistNames: true,
};

describe('India signal quality', () => {
  it('boosts symbol decisions when the stock sits in a leading sector', () => {
    const leading = buildSymbolDecision({
      symbol: 'RELIANCE.NS',
      quote: pulse[1],
      ideas,
      sectorRotation: leadingSectors,
    }, pulse as never);

    const lagging = buildSymbolDecision({
      symbol: 'RELIANCE.NS',
      quote: pulse[1],
      ideas,
      sectorRotation: laggingSectors,
    }, pulse as never);

    assert.ok(leading.score > lagging.score, `expected leading score ${leading.score} to beat lagging score ${lagging.score}`);
    assert.ok(leading.confidence > lagging.confidence, `expected leading confidence ${leading.confidence} to beat lagging confidence ${lagging.confidence}`);
  });

  it('suppresses same-sector duplicate alerts and keeps the strongest one', () => {
    const structures = new Map([
      ['RELIANCE.NS', { symbol: 'RELIANCE.NS', support: 2990, resistance: 3060, stopLevel: 2975, sma10: 3000, sma20: 2980, breakoutState: 'trend-up', lastClose: 3010, sparkline: [2980, 2992, 3010, 3020] }],
      ['ONGC.NS', { symbol: 'ONGC.NS', support: 305, resistance: 320, stopLevel: 300, sma10: 310, sma20: 308, breakoutState: 'trend-up', lastClose: 309, sparkline: [304, 307, 309, 312] }],
    ]) as Map<string, never>;
    const intraday = new Map([
      ['RELIANCE.NS', { symbol: 'RELIANCE.NS', lastPrice: 3020, vwap: 3005, openingRangeHigh: 3018, openingRangeLow: 2988, priorDayHigh: 3008, priorDayLow: 2965, aboveVwap: true, openingRangeBreakout: true, openingRangeBreakdown: false, reclaimedPriorHigh: false, lostPriorLow: false, intradayState: 'orb-up' }],
      ['ONGC.NS', { symbol: 'ONGC.NS', lastPrice: 312, vwap: 308, openingRangeHigh: 311, openingRangeLow: 304, priorDayHigh: 309, priorDayLow: 300, aboveVwap: true, openingRangeBreakout: true, openingRangeBreakdown: false, reclaimedPriorHigh: false, lostPriorLow: false, intradayState: 'orb-up' }],
    ]) as Map<string, never>;

    const snapshot = buildTradeAlertSnapshot(
      pulse as never,
      structures as never,
      intraday as never,
      null,
      ideas,
      leadingSectors,
      preferences,
    );

    assert.equal(snapshot.alerts.length, 1);
    assert.equal(snapshot.alerts[0]?.sector, 'Energy');
    assert.ok(snapshot.alerts[0]?.priority > 0);
    assert.ok(snapshot.alerts[0]?.confidence >= 60);
  });

  it('feeds sector-aware alert quality into opportunity priority', () => {
    const alertSnapshot = {
      generatedAt: '2026-03-18T00:00:00.000Z',
      summary: 'test',
      alerts: [
        {
          id: 'RELIANCE.NS-breakout',
          symbol: 'RELIANCE.NS',
          sector: 'Energy',
          title: 'RELIANCE ORB Breakout',
          message: 'Energy is leading and RELIANCE is above VWAP.',
          severity: 'high' as const,
          category: 'breakout' as const,
          confidence: 88,
          priority: 9.2,
          createdAt: '2026-03-18T00:00:00.000Z',
        },
        {
          id: 'HDFCBANK.NS-risk-off',
          symbol: 'HDFCBANK.NS',
          sector: 'Banks',
          title: 'HDFCBANK Risk-Off Trigger',
          message: 'Banks are lagging and HDFCBANK is losing support.',
          severity: 'high' as const,
          category: 'risk-off' as const,
          confidence: 76,
          priority: 7.1,
          createdAt: '2026-03-18T00:00:00.000Z',
        },
      ],
    };

    const opportunity = buildOpportunityPrioritySnapshot(
      alertSnapshot,
      null,
      null,
      leadingSectors,
      null,
      preferences,
    );

    assert.equal(opportunity.items[0]?.symbol, 'RELIANCE.NS');
    assert.equal(opportunity.items[0]?.sector, 'Energy');
    assert.ok(opportunity.items[0]?.priority > opportunity.items[1]!.priority);
  });
});
