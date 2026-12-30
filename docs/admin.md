# Admin

`/admin` is a small React app in `admin/`. It reads the routes in [telemetry.md](telemetry.md#dashboard) and has no server
code of its own. Vercel builds it into `public/admin` on every deploy (`npm run build:admin`); the output is not committed.

| View | Answers |
| --- | --- |
| Live | Is the game growing, what do people play, how far do they get? |
| Beta | Is each new version better than the last, and where do runs end? Beta data only. |
| Players | Who plays, who leads, and what is in one player's save? |

## Run it locally

```bash
npm ci --prefix api && npm ci --prefix admin   # the admin borrows the API's response types
npm run dev                                    # API on http://localhost:3000
npm run dev:admin                              # admin with live reload, open the /admin address it prints
```

The admin sends `/api` calls to `http://localhost:3000`. Set `API_ORIGIN` for another address. To see it on the API's own
origin, run `npm run build:admin` first.

## Where things are

| Path | Holds |
| --- | --- |
| `admin/src/views/` | One file per view |
| `admin/src/components/app/` | Cards, tables and charts the views share |
| `admin/src/components/ui/` | affectUI controls (free items, MIT) |
| `admin/src/components/bits/` | React Bits effects (their license is beside them) |
| `admin/src/lib/` | Ranges, comparisons, addresses, names and API calls |

Charts come from `@bklit/ui`, pinned to an exact version because it is a beta.

## Rules worth knowing

- **Names:** a new hero, item, enemy or shop upgrade in a game file needs its name in `admin/src/lib/names.ts`. A test fails until it has one.
- **Comparisons:** a change compares with the period of the same length right before. Under 10 it shows the old number, because a percentage of a handful misleads.
- **Addresses:** `#beta?range=7&v=<version>`, `#players?day=2026-10-31&q=ada`, `#player/user/<id>`. Old links to `#beta` and `#players` still open.
- **Colors:** dark only, neutral greys. Classic is blue, Endless teal, Halloween yellow, challenges light grey. Green and red only mean better and worse. All are in `admin/src/index.css` and stay apart for color-blind readers.
