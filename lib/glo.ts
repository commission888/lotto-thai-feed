// Copy of app/lib/glo.ts in the Lotto Thai app: keep the two in sync.
// Adapter for the Government Lottery Office (สำนักงานสลากกินแบ่งรัฐบาล) website API.
//
// These are the endpoints www.glo.or.th itself calls. They are not a published, documented API:
// they can change or start refusing traffic without notice. Keep all knowledge of their shape here.
// Browsers block them (no CORS headers), so only the native app can call them directly.
// Pure mapping functions below have no I/O, so they can be unit-tested with fixtures.

import type { DrawResult } from './types.ts';

export const GLO_API = 'https://www.glo.or.th/api';
export const GLO_LIVE_URL = 'https://www.youtube.com/@GLOLotteryThai/live';

type GloNumber = { round: number; value: string };
type GloPrize = { price?: string; number?: GloNumber[] | null } | null | undefined;

export type GloAward = {
  date?: string;
  youtube_url?: string | null;
  pdf_url?: string | null;
  data?: Partial<Record<'first' | 'second' | 'third' | 'fourth' | 'fifth' | 'last2' | 'last3f' | 'last3b' | 'near1', GloPrize>>;
};

type Envelope<T> = { status?: boolean; response?: T | null };

const DIGITS = /^\d+$/;

function values(prize: GloPrize, len: number): string[] {
  const list = prize?.number ?? [];
  return list
    .map((n) => String(n?.value ?? '').trim())
    .filter((v) => v.length === len && DIGITS.test(v))
    .sort();
}

/** Turns one getLatestLottery / getLotteryAward response into a DrawResult, or null if it has no first prize yet. */
export function mapGloAward(body: Envelope<GloAward> | GloAward): DrawResult | null {
  const award: GloAward | null | undefined = 'response' in body ? body.response : (body as GloAward);
  if (!award?.date || !award.data) return null;
  const d = award.data;
  const first = values(d.first, 6)[0];
  if (!first) return null;

  const draw: DrawResult = {
    date: award.date.slice(0, 10),
    first,
    adjacent: values(d.near1, 6),
    second: values(d.second, 6),
    third: values(d.third, 6),
    fourth: values(d.fourth, 6),
    fifth: values(d.fifth, 6),
    front3: values(d.last3f, 3),
    back3: values(d.last3b, 3),
    last2: values(d.last2, 2)[0] ?? '',
    youtubeUrl: award.youtube_url || undefined,
  };
  draw.complete = isComplete(draw);
  return draw;
}

/**
 * On draw day GLO fills the results in while the draw is running (about 14:30–16:00).
 * A draw counts as complete only when every prize list has its full count.
 */
export function isComplete(d: DrawResult): boolean {
  return (
    d.first.length === 6 &&
    d.adjacent.length === 2 &&
    d.second.length === 5 &&
    d.third.length === 10 &&
    d.fourth.length === 50 &&
    d.fifth.length === 100 &&
    d.front3.length === 2 &&
    d.back3.length === 2 &&
    d.last2.length === 2
  );
}

/** getPeriodsByYear lists two rows per draw date (one per period number). Returns unique dates, newest first. */
export function periodDates(body: Envelope<{ result?: { date?: string }[] | null }>): string[] {
  const rows = body.response?.result ?? [];
  const dates = new Set(rows.map((r) => String(r?.date ?? '').slice(0, 10)).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)));
  return [...dates].sort().reverse();
}

/** Request body for getLotteryAward: GLO takes the Gregorian year and zero-padded day / month. */
export function awardRequest(isoDate: string) {
  const [year, month, date] = isoDate.split('-');
  return { date, month, year };
}
