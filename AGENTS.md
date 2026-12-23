# AGENTS.md — Hermes Router website (`hermes-doc`)

This repository is the public website. It does not contain gateway code, and it must not modify `hermes-router` or `hermes-core`.

## Commands

```bash
npm ci
npm run dev
npm run build          # prebuild copies scripts/migrate.mjs to docs/public/tools/
npm run verify         # build + locales + links + seo + budget
npm run check:a11y     # Playwright + axe (needs Chromium)
npm run check:visual   # viewport overflow checks + screenshots
npm run test:migration # real gateway + importer + canary + billing
npm run og             # regenerate 1200×630 OG images
```

Chromium is reused from `~/Library/Caches/ms-playwright`; set `CHROME_PATH` if needed. The CI runs only `npm run verify` because it has no browser.

## Traps

- **Public Markdown is not a page.** `srcExclude: ['public/**/*.md']` keeps the downloadable skill raw. Do not remove it; otherwise `/skills/...md` is rendered as HTML.
- **`npm run build` has a `prebuild` step.** It copies `scripts/migrate.mjs` to `docs/public/tools/migrate.mjs`. Edit the canonical script, not the copy.
- **Every content page exists in five locales.** `docs/{index,guide,concepts,migrate,reference,legal}` and `docs/{zh,ja,ko,pt}/`. `check:locales` fails on missing pages, placeholders or forbidden Chinese terms.
- **Facts live in data files.** Drivers, strategies and site constants are in `docs/.vitepress/data/`. Do not duplicate them in prose.
- **Home copy is TS, not Markdown.** `docs/.vitepress/i18n/home/{en,zh,ja,ko,pt}.ts` must keep the exact `HomeCopy` shape.
- **Screenshots are from a custom-branded deployment.** `docs/public/shots/*.png` come from `tokenrs.cc.cd` and show the “Tokenrs” brand. Keep the gallery note; do not claim they are Hermes Router-branded.
- **No analytics, cookies or third-party embeds.** Privacy is a product claim.
- **Private material stays in `private/`.** Plan books, audit reports, evidence, raw screenshots and keys are gitignored.

## Content rules

- Follow `hermes-router/docs/TERMS.md`: provider, credential, upstream model, platform model, routing rule, API key, wallet, top-up, payment order, redeem code. Chinese pages must not use 供应商 / 凭据 / 优惠码 / 商品订单 / 虚拟模型.
- Do not add performance numbers, benchmarks, SLA claims or competitor superiority claims without a source. The comparison table is design trade-offs, not a benchmark.
- The product is pre-release. `docs/.vitepress/data/site.ts` holds the version and must equal the latest released `hermes-router` version (`[workspace.package].version`). Do not imply 1.0 or “production-complete”.
- Known limits are documented on purpose: single-instance SQLite, no per-key quota/model/IP allowlist, no key/password import, and process-local cooldown state cleared on restart.
- Routing has two policies (`ordered`, `weighted`) and credentials have three (`rotate`, `ordered`, `weighted`); the names in `docs/.vitepress/data/drivers.ts` are the only place the home page lists them. The six routing strategies and four attempt policies of earlier releases are retired; the concept page states how rows with a retired name behave.
- The console is its own repository (`hermes-web`). The gateway embeds a build of it, and the same build can be hosted on any static host with a configured API base. Do not describe the console as a directory of `hermes-router` or as impossible to host separately.

## Git

- This repository is `lioisme/hermes-doc` (formerly named `hermes-web`; the name `hermes-web` now belongs to the web console repository). Its remote is `ssh://git@ssh.github.com:443/lioisme/hermes-doc.git`, and it lives in the Hermes family directory next to `hermes-router/`.
- Commit identity is the owner's and nobody else's: `user.name` must be `lioisme` and `user.email` `lioisme@users.noreply.github.com` (global Git config). Never pass `-c user.name`/`-c user.email` or `--author`, never set `GIT_AUTHOR_*`/`GIT_COMMITTER_*`, never write repository-level identity config. If `git config user.email` is not the owner's, stop and ask.
- Enable the hooks once per clone: `git config core.hooksPath .githooks`. `.githooks/commit-msg` rejects any commit whose author or committer is not the owner; the CI `identity` job rejects the same on every push.
- Work on `dev`. Every push to `main` deploys the site to GitHub Pages (`deploy.yml`), so `main` receives merges from `dev` only after the CI run is green and only when the owner asks for the merge. Nobody commits to or pushes `main` directly.
- Stage named files. Do not force-push or rewrite published history.
