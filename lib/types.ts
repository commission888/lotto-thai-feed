// Same shape as DrawResult in the Lotto Thai app (app/lib/lottery.ts). Keep the two in sync.
export type DrawResult = {
  /** Draw date, ISO yyyy-mm-dd (Gregorian). */
  date: string;
  first: string;
  /** Two numbers adjacent to the first prize. */
  adjacent: string[];
  second: string[];
  third: string[];
  fourth: string[];
  fifth: string[];
  /** เลขหน้า 3 ตัว */
  front3: string[];
  /** เลขท้าย 3 ตัว */
  back3: string[];
  last2: string;
  /** false while the draw is still being announced; absent when complete. */
  complete?: boolean;
  /** Recording of the draw on the GLO YouTube channel. */
  youtubeUrl?: string;
};
