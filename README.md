# Hermes Router — official website

VitePress site for [Hermes Router](https://github.com/lioisme/hermes-router): landing page, five-language documentation, SEO metadata and a migration guide and importer from NewAPI, plus mapping guides for one-api and Sub2API.

## Stack

- VitePress 1.6, Vue 3, npm, Node.js >= 24
- Markdown content with a small set of Vue components (home page, diagrams, tables)
- Static output; no analytics, no third-party embeds, no runtime backend
- English at `/`, translated paths at `/zh/`, `/ja/`, `/ko/`, `/pt/`

## Local development

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm run build      # docs/.vitepress/dist
npm run preview
```

`npm run build` first copies `scripts/migrate.mjs` and `scripts/export-newapi.mjs` to `docs/public/tools/` (prebuild).

## Content model

| Path | Purpose |
|---|---|
| `docs/index.md` | Home page (body is `<HomePage />`, copy lives in `.vitepress/i18n/home/`) |
| `docs/guide/` | Quickstart, install, configure, clients, operate |
| `docs/concepts/` | Architecture, routing, billing, security |
| `docs/migrate/` | NewAPI, Sub2API, one-api migration guides |
| `docs/reference/` | API surface, drivers, FAQ |
| `docs/legal.md` | License, name, privacy |
| `docs/.vitepress/data/` | Single-source facts: site constants, drivers, strategies |
| `docs/.vitepress/i18n/` | Navigation, labels and home copy for five locales |
| `docs/.vitepress/utils/` | Path helpers and the SEO head transformer |
| `docs/public/` | Icons, screenshots, OG images, robots, llms.txt, downloadable skill/tool |

Every page exists in all five locales. Facts that must not drift (driver list, strategy names, version) live in `docs/.vitepress/data/` and are imported by components.

Terminology follows the product’s `docs/TERMS.md`: provider, credential, upstream model, platform model, route (or routing policy), API key, wallet, redeem code. The Chinese pages avoid the deprecated terms 供应商 / 凭据 / 优惠码 / 商品订单 / 虚拟模型; `check:locales` enforces this.

## Quality gates

```bash
npm run build
npm run check:locales   # page set, frontmatter, translations, glossary, home copy shape
npm run check:links     # internal links, anchors, images, alt attributes
npm run check:seo       # canonical, hreflang, OG, JSON-LD, sitemap, robots
npm run check:budget    # JS/CSS/HTML/image budgets
npm run check:a11y      # axe-core WCAG A/AA on key pages (needs Playwright Chromium)
npm run check:visual    # 1440/768/390 overflow checks + screenshots (needs Chromium)
```

`check:a11y` and `check:visual` need a Chromium binary. They reuse the local Playwright cache; set `CHROME_PATH` if it lives elsewhere. CI runs build + locales + links + SEO + budget only.

The migration check needs a built `../hermes-router/target/{release,debug}/hermes-router` (release first; set `HERMES_ROUTER_SERVER_BIN` to override) and the sibling gateway’s `scripts/validation/mock_upstream.mjs`. It does not compile Rust.

```bash
npm run test:migration
```

After the offline tests, the script runs `migrate` and boots a real gateway on loopback. It imports a **synthetic** NewAPI-shaped bundle, sends Chat and Messages requests to the local mock upstream, checks usage, wallet debit and a no-op dry rerun. It does not start NewAPI, test the SQLite exporter or contact a live provider. Each run keeps its database, keys and `result.json` in its own `private/evidence/migration-*` directory (gitignored; treat as sensitive).

## Deployment

The GitHub Actions workflow builds the site and deploys `docs/.vitepress/dist` to GitHub Pages at `https://hermesrouter.org`.

1. Keep the repository **public**: GitHub Pages on the Free plan serves public repositories only. Private repositories need GitHub Pro, Team or Enterprise.
2. In the repository settings, set Pages → Source to **GitHub Actions** and the custom domain to `hermesrouter.org`.
3. Point DNS at GitHub Pages: four `A` records at the apex (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`), four matching `AAAA` records, and `CNAME www → lioisme.github.io`. Disable Cloudflare proxying (DNS only) so the certificate can be issued.
4. Push to `main` (or run the workflow manually). After the first successful deployment, enable **Enforce HTTPS** in Pages once the certificate exists.
5. The site uses root-relative URLs; deploy at the domain root, not a subpath. For a subpath, set VitePress `base` accordingly and rebuild.

`docs/public/_headers` contains security and cache headers for hosts that support them (Cloudflare Pages, Netlify). GitHub Pages ignores that file.

The canonical origin lives in `docs/.vitepress/data/site.ts` and `scripts/lib/site.mjs`. A domain change also touches `docs/public/robots.txt`, the absolute links in `docs/public/llms.txt`, and the footer in `scripts/gen-og.mjs` (then run `npm run og`).

## Assets and provenance

- Brand icon and favicons are copied from the console repository’s `hermes-web/public/` (the caduceus mark).
- Screenshots in `docs/public/shots/` were captured with Playwright. Usage, billing, global usage and models come from the live deployment’s authenticated admin session; the driver-selection capture comes from a local build of the current `hermes-router` source, so it lists only the shipped drivers. Each has a dark variant; the gallery switches with the site theme. The public pages use the custom brand **Tokenrs**; the admin surfaces show Hermes Router. Usernames in the billing capture are blurred, and no keys or emails are shown. Session credentials are never written to the repository.
- Live demo link: `https://tokenrs.cc.cd/`.
- OG images in `docs/public/og/` are generated with `npm run og` (Playwright, 1200×630, five locales).
- The migration skill is `docs/public/skills/migrate-to-hermes-router.md`; the importer is `scripts/migrate.mjs` and the NewAPI SQLite exporter is `scripts/export-newapi.mjs` (published under `/tools/`).
- `npm run capture` checks for all four local public-page images in `../hermes-router/docs/assets/` and fails if the set is incomplete. `npm run capture -- --live` explicitly requests the branded demo instead. Outputs and source metadata stay under a new `private/shots-raw/capture-*` directory for review; neither mode publishes or replaces gallery files.

## License

AGPL-3.0-only. See `LICENSE` and `NOTICE`.
