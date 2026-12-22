# AI Pulse E2E tests

The Playwright spec expects a freshly seeded demo database (`npm run db:reset`) and exercises the
seeded Demo Mode pages. Playwright starts `npm run dev` automatically, or reuses a server already
listening on `PLAYWRIGHT_BASE_URL` / `http://127.0.0.1:3000`.

```bash
npx playwright test
```

The settings test restores the paused toggle after checking persistence. State-changing library
actions and onboarding can still alter demo data, so reseed before a completely clean run.
