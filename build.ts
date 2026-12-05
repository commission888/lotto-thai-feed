// Results feed builder: copies lottery results from the GLO website API into static JSON files.
//
//   node build.ts                 update public/ from GLO (only fetches draws it does not have yet)
//   node build.ts --full          re-fetch every draw
//   node build.ts --sync-app      also copy all draws into ../app/data/history.json (when this folder sits inside the app project)
//
// Output (served as static files, e.g. GitHub Pages):
//   public/latest.json   { updatedAt, draws: newest LATEST_COUNT draws }   ← the app reads this (expo.extra.resultsUrl)
//   public/all.json      { updatedAt, draws: every draw since FIRST_YEAR }
// Draws still being announced (draw-day afternoon) are included with complete:false and re-fetched next run.
// Runs on Node 24+ (native TypeScript). No dependencies.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { awardRequest, GLO_API, mapGloAward, periodDates } from './lib/glo.ts';
import type { DrawResult } from './lib/types.ts';

/** getPeriodsByYear has nothing before December 2016. */
const FIRST_YEAR = 2016;
const LATEST_COUNT = 24;
const CONCURRENCY = 2;

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'public');
const allPath = join(outDir, 'all.json');
const appHistoryPath = join(here, '..', 'app', 'data', 'history.json');

const args = new Set(process.argv.slice(2));

async function post<T>(path: string, body: object, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`${GLO_API}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
}

async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Strip to the fields the app uses, in a stable order, so diffs stay small. */
function compact(d: DrawResult): DrawResult {
  const out: DrawResult = {
    date: d.date,
    first: d.first,
    adjacent: d.adjacent,
    second: d.second,
    third: d.third,
    fourth: d.fourth,
    fifth: d.fifth,
    front3: d.front3,
    back3: d.back3,
    last2: d.last2,
  };
  if (d.complete === false) out.complete = false;
  if (d.youtubeUrl) out.youtubeUrl = d.youtubeUrl;
  return out;
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value) + '\n');
}

async function main() {
  const known = new Map<string, DrawResult>();
  if (!args.has('--full') && existsSync(allPath)) {
    for (const d of (JSON.parse(readFileSync(allPath, 'utf8')) as { draws: DrawResult[] }).draws) {
      if (d.complete !== false) known.set(d.date, d);
    }
  }

  const thisYear = new Date().getFullYear();
  // The period lists are cheap (one request per year), so always read them all: this also retries old gaps.
  const years = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const dates = new Set<string>();
  for (const y of years) {
    for (const d of periodDates(await post('/lottery/getPeriodsByYear', { year: String(y), type: 'CHECKED' }))) dates.add(d);
  }

  const latest = mapGloAward(await post('/lottery/getLatestLottery', {}));
  if (latest) dates.add(latest.date);

  const missing = [...dates].filter((d) => !known.has(d)).sort();
  console.log(`known ${known.size}, listed ${dates.size}, fetching ${missing.length}`);

  let failed = 0;
  const fetched = await pool(missing, CONCURRENCY, async (date) => {
    if (latest && latest.date === date) return latest;
    try {
      return mapGloAward(await post('/lottery/getLotteryAward', awardRequest(date)));
    } catch (e) {
      failed++;
      console.warn(`  ${date}: ${(e as Error).message}`);
      return null;
    }
  });
  for (const d of fetched) if (d) known.set(d.date, d);

  const draws = [...known.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).map(compact);
  if (draws.length === 0) throw new Error('no draws: refusing to publish an empty feed');

  const previous = existsSync(allPath) ? (JSON.parse(readFileSync(allPath, 'utf8')) as { draws: DrawResult[] }).draws : null;
  if (previous && JSON.stringify(previous) === JSON.stringify(draws) && !args.has('--sync-app')) {
    console.log(`no change (${draws.length} draws, newest ${draws[0].date})`);
    return;
  }

  const updatedAt = new Date().toISOString();
  writeJson(allPath, { updatedAt, draws });
  writeJson(join(outDir, 'latest.json'), { updatedAt, draws: draws.slice(0, LATEST_COUNT) });
  if (args.has('--sync-app')) writeJson(appHistoryPath, { updatedAt, draws: draws.filter((d) => d.complete !== false) });

  const partial = draws.filter((d) => d.complete === false).map((d) => d.date);
  console.log(`wrote ${draws.length} draws (${draws.at(-1)!.date} … ${draws[0].date})${partial.length ? `, still announcing: ${partial.join(', ')}` : ''}`);
  if (failed) {
    console.error(`${failed} draw(s) failed; they will be retried next run`);
    process.exitCode = 1;
  }
}

await main();
