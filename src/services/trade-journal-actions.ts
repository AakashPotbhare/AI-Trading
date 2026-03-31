import {
  appendTradeJournalEntry,
  updateTradeJournalEntry,
  type TradeEmotionTag,
  type TradeJournalEntry,
  type TradeMistakeTag,
} from '@/services/trade-journal';

export function showTradeJournalToast(message: string): void {
  document.querySelector('.toast-notification')?.remove();
  const el = document.createElement('div');
  el.className = 'toast-notification';
  el.textContent = message;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('visible'));
  setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

export interface QuickLogTradeInput {
  symbol: string;
  side: 'long' | 'short';
  setup: string;
  notes: string;
  entryPrice?: number;
}

export function quickLogTrade(input: QuickLogTradeInput): void {
  const created = appendTradeJournalEntry({
    symbol: input.symbol,
    side: input.side,
    setup: input.setup,
    outcome: 'open',
    notes: input.notes,
    entryPrice: typeof input.entryPrice === 'number' && Number.isFinite(input.entryPrice) ? input.entryPrice : undefined,
  });
  if (created) {
    showTradeJournalToast(`Logged ${input.side} trade for ${input.symbol}`);
  }
}

export function quickCloseTrade(
  id: string,
  outcome: Extract<TradeJournalEntry['outcome'], 'win' | 'loss' | 'breakeven'>,
  details: {
    entryPrice?: number;
    exitPrice?: number;
    exitNotes?: string;
    pnlPercent?: number;
    mistakeTags?: TradeMistakeTag[];
    emotionTags?: TradeEmotionTag[];
  } = {},
): void {
  const updated = updateTradeJournalEntry(id, {
    outcome,
    entryPrice: typeof details.entryPrice === 'number' && Number.isFinite(details.entryPrice) ? details.entryPrice : undefined,
    exitPrice: typeof details.exitPrice === 'number' && Number.isFinite(details.exitPrice) ? details.exitPrice : undefined,
    exitNotes: details.exitNotes?.trim() || undefined,
    pnlPercent: typeof details.pnlPercent === 'number' && Number.isFinite(details.pnlPercent)
      ? details.pnlPercent
      : undefined,
    mistakeTags: details.mistakeTags,
    emotionTags: details.emotionTags,
    closedAt: new Date().toISOString(),
  });
  if (updated) {
    showTradeJournalToast(
      `Closed ${updated.symbol} as ${outcome}${typeof updated.pnlPercent === 'number' ? ` (${updated.pnlPercent >= 0 ? '+' : ''}${updated.pnlPercent}%)` : ''}`,
    );
  }
}
