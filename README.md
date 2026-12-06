# Results feed

Copies Thai government lottery results from the GLO website (www.glo.or.th) into static JSON files. The app reads these files, so phones never call GLO directly.

| File | Contents | Used by |
|---|---|---|
| `public/latest.json` | `{ updatedAt, draws }`: newest 24 draws (~40 KB) | the app, at runtime (`expo.extra.resultsUrl`) |
| `public/all.json` | every draw since 16 Dec 2016 (~380 KB) | full history, and the app bundle (`app/data/history.json`) |

Each draw is a `DrawResult` (`lib/types.ts`). `complete: false` marks a draw that is still being announced.

## Run locally

Needs Node 24 or newer. There are no dependencies.

```
node build.ts              # fetch only draws not in public/all.json yet
node build.ts --full       # fetch everything again
node build.ts --sync-app   # also refresh ../app/data/history.json (when inside the app project)
```

If GLO answers some requests with HTTP 503 (rate limit), the script writes what it got and exits with code 1. Run it again to fetch the missing draws.

## Hosting: GitHub Actions + GitHub Pages

The workflow `.github/workflows/results-feed.yml` runs the script:

- every 10 minutes from 14:00 to 17:59 Thai time on the 1st, 2nd, 16th and 17th of each month;
- once a day at 07:30 Thai time.

It commits changed files. GitHub Pages serves the `main` branch, so the files appear at `https://<user>.github.io/<repo>/public/latest.json`. Pages caches them for about 10 minutes.

Live feed: https://commission888.github.io/lotto-thai-feed/public/latest.json

### One-time setup

1. Push this folder to a GitHub repository.
2. In the repository, go to Settings → Pages and set Source to "Deploy from a branch", with branch `main` and folder `/`.
3. Go to Actions → results-feed and click "Run workflow" once.
4. Put the published URL in `app/app.json` under `expo.extra.resultsUrl`, for example `https://<user>.github.io/<repo>/public/latest.json`.

## Caveats

- The GLO endpoints are the ones the GLO website itself calls. They are not documented or promised to stay the same. If they change, the feed stops updating. The app then keeps showing the draws it already has.
- Some draws before December 2016 exist in the API, but there is no list of their dates, so they are not included.
