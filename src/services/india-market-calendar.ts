import { INDIA_TRADING_THEME, formatIndiaDateTime, formatIndiaNumber } from '@/config/india-trading';

export type IndiaMarketStatus = 'pre-open' | 'open' | 'closing' | 'post-close' | 'closed' | 'holiday';
export type IndiaMarketEventKind = 'holiday' | 'macro' | 'flows' | 'policy' | 'earnings';

export interface IndiaMarketCalendarEvent {
  id: string;
  title: string;
  kind: IndiaMarketEventKind;
  scheduledAt: string;
  windowLabel: string;
  status: 'active' | 'today' | 'upcoming';
  priority: 'high' | 'medium';
  note: string;
}

export interface IndiaMarketCalendarSnapshot {
  generatedAt: string;
  marketStatus: IndiaMarketStatus;
  marketStatusLabel: string;
  marketClock: string;
  nextChangeLabel: string;
  holidayLabel: string | null;
  isTradingDay: boolean;
  eventHeadline: string;
  standardsNote: string;
  events: IndiaMarketCalendarEvent[];
}

interface IndiaHoliday {
  date: string;
  label: string;
  note?: string;
}

// Verified from NSE 2026 trading-holiday circulars and holidays page.
const NSE_2026_HOLIDAYS: IndiaHoliday[] = [
  { date: '2026-01-26', label: 'Republic Day' },
  { date: '2026-03-03', label: 'Holi' },
  { date: '2026-03-26', label: 'Shri Ram Navami' },
  { date: '2026-03-31', label: 'Shri Mahavir Jayanti' },
  { date: '2026-04-03', label: 'Good Friday' },
  { date: '2026-04-14', label: 'Dr. Babasaheb Ambedkar Jayanti' },
  { date: '2026-05-01', label: 'Maharashtra Day' },
  { date: '2026-05-28', label: 'Bakri Id' },
  { date: '2026-06-26', label: 'Muharram' },
  { date: '2026-09-14', label: 'Ganesh Chaturthi' },
  { date: '2026-10-02', label: 'Mahatma Gandhi Jayanti' },
  { date: '2026-10-20', label: 'Dussehra' },
  { date: '2026-11-08', label: 'Diwali Laxmi Pujan', note: 'Trading holiday with Muhurat trading window to be notified by NSE.' },
  { date: '2026-11-10', label: 'Diwali Balipratipada' },
  { date: '2026-11-24', label: 'Guru Nanak Jayanti' },
  { date: '2026-12-25', label: 'Christmas' },
];

function toIndiaDate(date = new Date()): Date {
  // Use formatToParts to reliably extract IST time components, then build a local Date
  // from those components so that .getHours() etc. return IST values.
  // NOTE: toLocaleString('en-IN', ...) returns "18/3/2026, 8:34:00 am" which new Date() cannot parse.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TRADING_THEME.timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
  const h = get('hour');
  return new Date(get('year'), get('month') - 1, get('day'), h === 24 ? 0 : h, get('minute'), get('second'), 0);
}

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function makeIndiaDate(year: number, monthIndex: number, day: number, hour = 0, minute = 0): Date {
  return new Date(`${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function getHoliday(iso: string): IndiaHoliday | null {
  return NSE_2026_HOLIDAYS.find((item) => item.date === iso) || null;
}

function nextTradingDate(start: Date): Date {
  let cursor = new Date(start);
  for (let i = 0; i < 15; i += 1) {
    if (!isWeekend(cursor) && !getHoliday(isoDate(cursor))) return cursor;
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

function buildDailyFlowEvent(now: Date): IndiaMarketCalendarEvent {
  const tradeDate = nextTradingDate(now);
  const eventDate = makeIndiaDate(tradeDate.getFullYear(), tradeDate.getMonth(), tradeDate.getDate(), 16, 30);
  const sameDay = isoDate(tradeDate) === isoDate(now);
  return {
    id: `fii-dii-${isoDate(tradeDate)}`,
    title: 'FII / DII Flow Read',
    kind: 'flows',
    scheduledAt: eventDate.toISOString(),
    windowLabel: sameDay ? 'Today after close' : 'Next trading day after close',
    status: sameDay ? 'today' : 'upcoming',
    priority: 'high',
    note: 'Use institutional flow context to judge whether broad participation supports longs or points to defensive rotation.',
  };
}

function buildMonthlyWindow(now: Date, day: number, title: string, kind: IndiaMarketEventKind, note: string): IndiaMarketCalendarEvent {
  let eventDate = makeIndiaDate(now.getFullYear(), now.getMonth(), day, 9, 0);
  if (eventDate.getTime() < now.getTime()) {
    eventDate = makeIndiaDate(now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(), (now.getMonth() + 1) % 12, day, 9, 0);
  }
  const sameDay = isoDate(eventDate) === isoDate(now);
  return {
    id: `${title.toLowerCase().replace(/\s+/g, '-')}-${isoDate(eventDate)}`,
    title,
    kind,
    scheduledAt: eventDate.toISOString(),
    windowLabel: sameDay ? 'Today' : 'Monthly watch window',
    status: sameDay ? 'today' : 'upcoming',
    priority: kind === 'macro' ? 'high' : 'medium',
    note,
  };
}

function buildEarningsWindow(now: Date): IndiaMarketCalendarEvent {
  const month = now.getMonth();
  const activeMonths = new Set([0, 3, 4, 6, 7, 9, 10]);
  const active = activeMonths.has(month);
  let anchor = makeIndiaDate(now.getFullYear(), month, 15, 9, 0);
  if (!active) {
    const nextQuarterMonths = [0, 3, 6, 9];
    const nextMonth = nextQuarterMonths.find((value) => value > month) ?? nextQuarterMonths[0]!;
    const nextYear = nextMonth > month ? now.getFullYear() : now.getFullYear() + 1;
    anchor = makeIndiaDate(nextYear, nextMonth, 10, 9, 0);
  }
  return {
    id: `earnings-window-${isoDate(anchor)}`,
    title: 'India Earnings Window',
    kind: 'earnings',
    scheduledAt: anchor.toISOString(),
    windowLabel: active ? 'Active season' : 'Next results cycle',
    status: active ? 'active' : 'upcoming',
    priority: 'medium',
    note: 'Lean harder on stock-specific setups when large-cap results and management commentary start rotating sector leadership.',
  };
}

function buildPolicyWatch(now: Date): IndiaMarketCalendarEvent {
  const month = now.getMonth();
  const policyMonths = new Set([1, 3, 5, 7, 9, 11]);
  const active = policyMonths.has(month);
  let anchor = makeIndiaDate(now.getFullYear(), month, 7, 10, 0);
  if (!active || anchor.getTime() < now.getTime()) {
    const nextMonths = [1, 3, 5, 7, 9, 11];
    const nextMonth = nextMonths.find((value) => value > month) ?? nextMonths[0]!;
    const nextYear = nextMonth > month ? now.getFullYear() : now.getFullYear() + 1;
    anchor = makeIndiaDate(nextYear, nextMonth, 7, 10, 0);
  }
  return {
    id: `rbi-policy-watch-${isoDate(anchor)}`,
    title: 'RBI Policy Watch',
    kind: 'policy',
    scheduledAt: anchor.toISOString(),
    windowLabel: active ? 'Policy-sensitive month' : 'Next policy-sensitive month',
    status: active ? 'active' : 'upcoming',
    priority: 'high',
    note: 'Banking, rates, and rupee-sensitive names deserve tighter risk controls whenever RBI policy tone is back in focus.',
  };
}

function buildUpcomingHolidayEvent(now: Date): IndiaMarketCalendarEvent | null {
  const nextHoliday = NSE_2026_HOLIDAYS
    .map((item) => ({ ...item, dt: makeIndiaDate(Number(item.date.slice(0, 4)), Number(item.date.slice(5, 7)) - 1, Number(item.date.slice(8, 10)), 0, 0) }))
    .find((item) => item.dt.getTime() >= now.getTime());
  if (!nextHoliday) return null;
  return {
    id: `holiday-${nextHoliday.date}`,
    title: nextHoliday.label,
    kind: 'holiday',
    scheduledAt: nextHoliday.dt.toISOString(),
    windowLabel: isoDate(nextHoliday.dt) === isoDate(now) ? 'Exchange holiday today' : 'Next NSE holiday',
    status: isoDate(nextHoliday.dt) === isoDate(now) ? 'today' : 'upcoming',
    priority: 'medium',
    note: nextHoliday.note || 'NSE/BSE holiday. Liquidity, carry decisions, and next-session game plans should adjust around the closure.',
  };
}

export function buildIndiaMarketCalendarSnapshot(date = new Date()): IndiaMarketCalendarSnapshot {
  const now = toIndiaDate(date);
  const todayIso = isoDate(now);
  const holiday = getHoliday(todayIso);
  const weekend = isWeekend(now);
  const minutes = now.getHours() * 60 + now.getMinutes();

  let marketStatus: IndiaMarketStatus = 'closed';
  let marketStatusLabel = 'Closed';
  let nextChangeLabel = 'Next trading phase pending';

  if (holiday) {
    marketStatus = 'holiday';
    marketStatusLabel = 'NSE Holiday';
    const nextTrade = nextTradingDate(addDays(now, 1));
    nextChangeLabel = `Next trading day: ${formatIndiaDateTime(nextTrade, { weekday: 'short', day: '2-digit', month: 'short' })}`;
  } else if (weekend) {
    marketStatus = 'closed';
    marketStatusLabel = 'Weekend';
    const nextTrade = nextTradingDate(addDays(now, 1));
    nextChangeLabel = `Next trading day: ${formatIndiaDateTime(nextTrade, { weekday: 'short', day: '2-digit', month: 'short' })}`;
  } else if (minutes >= 540 && minutes < 555) {
    marketStatus = 'pre-open';
    marketStatusLabel = 'Pre-open Session';
    nextChangeLabel = 'Regular market opens at 09:15 IST';
  } else if (minutes >= 555 && minutes < 930) {
    marketStatus = 'open';
    marketStatusLabel = 'Normal Market';
    nextChangeLabel = 'Cash market closes at 15:30 IST';
  } else if (minutes >= 940 && minutes < 960) {
    marketStatus = 'closing';
    marketStatusLabel = 'Closing Session';
    nextChangeLabel = 'Closing session ends at 16:00 IST';
  } else if (minutes >= 930 && minutes < 940) {
    marketStatus = 'post-close';
    marketStatusLabel = 'Post-close Transition';
    nextChangeLabel = 'Closing session starts at 15:40 IST';
  } else if (minutes >= 960 && minutes < 1020) {
    marketStatus = 'post-close';
    marketStatusLabel = 'Post-market Review';
    nextChangeLabel = 'Review FII/DII flows and prepare the next session';
  } else {
    const nextTrade = minutes < 540 ? now : nextTradingDate(addDays(now, 1));
    nextChangeLabel = minutes < 540
      ? 'Pre-open starts at 09:00 IST'
      : `Next trading day: ${formatIndiaDateTime(nextTrade, { weekday: 'short', day: '2-digit', month: 'short' })}`;
  }

  const events = [
    buildDailyFlowEvent(now),
    buildMonthlyWindow(now, 1, 'GST Collections Pulse', 'macro', 'Early-month tax collections can sharpen the tone for domestic-demand and fiscal narratives.'),
    buildMonthlyWindow(now, 12, 'CPI / IIP Watch', 'macro', 'Mid-month inflation and activity prints can reset rate expectations, bank leadership, and index risk appetite.'),
    buildPolicyWatch(now),
    buildEarningsWindow(now),
    buildUpcomingHolidayEvent(now),
  ]
    .filter((item): item is IndiaMarketCalendarEvent => Boolean(item))
    .sort((a, b) => {
      const aRank = a.status === 'active' ? 0 : a.status === 'today' ? 1 : 2;
      const bRank = b.status === 'active' ? 0 : b.status === 'today' ? 1 : 2;
      return aRank - bRank || Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt);
    })
    .slice(0, 5);

  const leadEvent = events[0];
  const eventHeadline = leadEvent
    ? `${leadEvent.title}: ${leadEvent.note}`
    : 'No fresh India-specific calendar catalyst is in focus right now.';

  return {
    generatedAt: new Date().toISOString(),
    marketStatus,
    marketStatusLabel,
    marketClock: `${formatIndiaDateTime(now, { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} IST`,
    nextChangeLabel,
    holidayLabel: holiday ? `${holiday.label}${holiday.note ? ` · ${holiday.note}` : ''}` : null,
    isTradingDay: !holiday && !weekend,
    eventHeadline,
    standardsNote: `India-first defaults: NSE/BSE cash hours, IST clock, and Indian number formatting (${formatIndiaNumber(1234567.89, 2)}).`,
    events,
  };
}
