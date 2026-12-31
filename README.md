# BIG-EMS

User interface for the Babcock Investment Group Enterprise Management System.
Read [docs/UI-GUIDE.md](docs/UI-GUIDE.md) and [docs/DECISIONS.md](docs/DECISIONS.md) before any UI work.
The work for the Laravel back end is in [docs/BACKEND-SPEC.md](docs/BACKEND-SPEC.md).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with the mock API on |
| `npm run check` | Type check, lint, unit tests and production build |
| `npm run test:e2e` | Browser tests at 360, 768 and 1440px. Screenshots go to `test-results/screens/` |

Use Node 24 LTS, 24.15 or later (`.nvmrc`). First time on a computer: `npm ci`, then `npx playwright install chromium`.

If Node 24 came from Homebrew alongside another version, choose it for the current terminal window before running any command here. Other projects keep their own version:

```bash
export PATH="$(brew --prefix node@24)/bin:$PATH"
```

- Add `?__delay=2000` or `?__fail=500` to a page address in development to see its loading and error states.
- `/dev/components` shows every shared component in every state, and `/dev/tokens` the design tokens (development only).
- To add a module, create `modules/<name>/module.ts` and list it in `modules/registry.ts`. The menu, home tiles and search follow.
- Sign-in lives in `lib/session/`. Only that folder and `app/(auth)/sign-in` change when Keycloak arrives.
- A page that waits for data needs a `<Suspense>` boundary or a `loading.tsx`. Browser tests fail on any console error, including the one Next.js logs without it.
- On a slow computer: `E2E_EXPECT_TIMEOUT=60000 npm run test:e2e -- --timeout=300000`.
- `.env.example` lists the environment variables. The mock API runs only when `MOCK_API=1`.
- Mock changes live in memory. Restart the server to reset them.
