I read `index.html` and checked current versions on the npm registry. I didn't write or install anything.

Astro is at 7.4.13 and needs Node ≥22.23.4, so your v22.23.5 is just above the floor. Astro 7 changed the default Markdown engine to Sätteri, which affects how you add math (section 3). For layout, I'd use Starlight for the lessons and plain Astro pages for the home page and simulators.

## 1. Astro version and content collections
- **Version:** Astro 7.0 shipped on 22 Jun 2026. It brings a Rust `.astro` compiler, Vite 8 and Sätteri, a Rust Markdown/MDX engine that is now the default. Astro 7.4.2 raised the Node minimum in a patch release for an October security fix, so expect more bumps like that. Node 24 is the GitHub Action's default.
- **Gotchas when porting your HTML:**
  - The new compiler rejects unclosed tags and invalid nesting instead of fixing them.
  - `compressHTML` now defaults to `'jsx'`, which can remove spaces between inline elements.
- **Content collections:**
  - Define them in `src/content.config.ts` with `defineCollection` from `astro:content`, `glob` from `astro/loaders` and `z` from `astro/zod`.
  - Suggested lesson schema: `{ title, description, module: z.number(), order: z.number(), draft: z.boolean().default(false) }`.
  - Render a lesson with `render(entry)`.
  - Sort lessons yourself. The docs say collection order is "non-deterministic and platform-dependent".
  - For prev/next, sort by `[module, order]` inside `getStaticPaths` and pass the neighbouring lessons as props.

## 2. Starlight vs. a custom layout
- **Version:** Starlight 0.43.1 (needs astro ^7.2.10).
- **What you get for free:**
  - Pagefind search with no configuration. You can exclude a page with `pagefind: false` or part of a page with `data-pagefind-ignore`. From memory, not checked: search only works after a build, not in the dev server.
  - Spanish UI text: Spanish is one of 36 built-in languages. Set `locales: { root: { label: 'Español', lang: 'es' } }`.
  - Sidebar, table of contents, prev/next links and a sitemap.
- **How far you can re-theme it:**
  - `customCss` lets you load your own CSS. Unlayered CSS overrides Starlight, or you can set `@layer` order.
  - About 30 components can be replaced (Header, SiteTitle, Footer, Pagination, PageFrame, MarkdownContent, ThemeProvider, ThemeSelect and others).
  - My suggestion, not from the Starlight docs: to make the site dark-only, replace ThemeSelect and ThemeProvider with your own versions.
  - Normal `src/pages/*.astro` pages can sit alongside Starlight, so the home page and simulator pages can be fully custom.
- **Downsides:**
  - It is still 0.x and changes often. From 0.38 to 0.43 the sidebar `autogenerate` syntax, the mobile-menu markup, the `tagline` option and the style-scoping strategy all changed, so heavy overrides will need fixing on upgrades.
  - It still looks like a documentation site, and course features (progress tracking, module landing pages) have to be built yourself.
- **Custom layout instead:** full control, but you rebuild the sidebar, table of contents and search yourself (search via `astro-pagefind` 2.0.1, which supports Astro 7).
- **Recommendation:** Starlight for the lessons, re-skinned with your brand colours and fonts, plus custom pages for the home page and simulators.

## 3. Math rendering
- **Option A (recommended):** keep the older remark/rehype pipeline.
  - Install `@astrojs/markdown-remark` (7.3.10), `remark-math`, `rehype-katex` (7.0.1) and `katex`.
  - Set `markdown: { processor: unified({ remarkPlugins:[remarkMath], rehypePlugins:[rehypeKatex] }) }`.
  - Load `katex/dist/katex.min.css`, through `customCss` if you use Starlight.
  - This uses mature tools and puts no JavaScript on the page. Builds are slower than with Sätteri.
- **Option B:** stay on Sätteri.
  - Set `features: { math: true }` and `mdastPlugins: [satteriKatex()]`.
  - `satteri-katex` is a 0.3.0 package from a single maintainer.
  - Known trap: if KaTeX is added as a `hastPlugin`, block formulas (`$$…$$`) silently render as code blocks.
- **Starlight:** 0.42+ supports both pipelines (it requires markdown-remark ≥7.3.0 if you use it), so either setup should apply to Starlight pages. Since 0.35, remark/rehype plugins only run on Starlight's own `docsLoader()` content.

## 4. Interactive components
- **Default:** a plain `<script>` in an Astro component that defines a custom element. Astro bundles and type-checks the script and includes it once per page. Each copy of the element runs its own `connectedCallback`, and you pass settings in through `data-*` attributes. No framework needed.
- **Keep the logic separate:** put calculator and simulator logic in pure TypeScript modules under `src/lib/` so Vitest can test them.
- **Preact (`@astrojs/preact` 6.1.6):** only for complex quiz screens or calculators. Load with `client:visible` (and `rootMargin`) for simulators lower on the page, or `client:idle` for quizzes.
- **Saving progress in localStorage:**
  - Use versioned keys, e.g. `js:v1:quiz:<lessonId>`.
  - Wrap reads and writes in try/catch, since storage can be blocked.
  - Read only in the browser. Pages are pre-built, so a lesson cannot know a visitor's progress in advance.

## 5. GitHub Pages deployment
- **Workflow:** `.github/workflows/deploy.yml` with `actions/checkout@v7`, `withastro/action@v6` (input `node-version`, default 24) and `actions/deploy-pages@v5`. It needs permissions `contents: read`, `pages: write` and `id-token: write`. Commit `package-lock.json` too.
- **Switching from the legacy build:** run `gh api -X PUT repos/zerogapcode/julioserrano.site/pages -f build_type=workflow`, or set Settings → Pages → Source to "GitHub Actions". Push the workflow at the same moment so the site isn't left without a build.
- **Check it:** afterwards, `gh api repos/zerogapcode/julioserrano.site/pages` should still show `cname` and `https_enforced`.
- **Astro config:** `site: 'https://julioserrano.site'` and no `base`.
- **CNAME:** Astro's docs say to put it in `public/CNAME`. GitHub says that with Actions builds the file "is ignored and is not required", because the domain lives in the Pages settings. Keeping it does no harm.

## 6. Downloadable PDF "fichas"
- **Recommendation:** make each ficha a print-ready page (`/fichas/[slug]/`) with an `@media print` stylesheet and a "Descargar PDF" button.
  - The print stylesheet needs `-webkit-print-color-adjust: exact` and `@page` margins.
- **Later:** a small script after `astro build` can use Playwright's `page.pdf()` (Chromium only) to write files into `dist/fichas/*.pdf`. It reuses the Playwright install from your tests.
- **Avoid:** PDFs committed to `public/` get out of sync with the pages. `astro-pdf` 2.0.0 works but pulls in Puppeteer (^25.11) as a second browser.

## 7. Tooling
| Need | Package (latest) |
|---|---|
| Sitemap | `@astrojs/sitemap` 3.7.6, already included with Starlight |
| OG images | `astro-og-canvas` 0.13.3 (supports Astro 7). Starlight needs a Head override to add the tags |
| Links | `starlight-links-validator` 0.27.0 for internal links at build time, plus `lycheeverse/lychee-action@v2` on `./dist/**/*.html` for external links, run on a schedule |
| Accessibility | `@axe-core/playwright` 4.14.0 inside the Playwright tests. Better than `pa11y-ci` 5.0.0, which bundles Puppeteer |
| Unit tests | `vitest` 5.1.1 (supports Vite 8) with `getViteConfig()` from `astro/config` |
| End-to-end | `@playwright/test` 1.65.1, with `webServer: { command: 'npm run preview', url: 'http://localhost:4321/' }`, run after the build in CI |

## Reusing parts of `index.html`
- **CSS tokens (lines 18–37):** reuse as they are in `src/styles/tokens.css`, and map them onto Starlight's `--sl-color-*` variables. The hazard stripe, `.btn-primary`, `.ctl`, `.chip` and the reduced-motion rule also carry over.
- **Fonts:** load them from your own site instead of Google Fonts (my suggestion, e.g. Fontsource).
- **Simulator logic (445–471):** easy to extract. The state is just `{running, tripped}` → `run|stop|fault`. Turn it into a pure function in `src/lib` that Vitest can test.
  - It uses fixed IDs (`sim`, `sim-label`, `btn-start`…), so two simulators on one page would clash. Rewrite it as a `<motor-sim>` custom element that looks things up inside itself.
  - The CSS driven by `data-state` can stay.
- **SVG symbols (220–316):** these need the most work. Every line uses hard-coded coordinates and some colours are hard-coded (`#3A424D`, `#9AA3AE`, `#6B7480`, `#C9CED4`, `#F5B301`).
  - Pull the NC/NO contacts, thermal relay, coil and lamp out into small parameterised Astro components or shared `<symbol>` definitions that use CSS variables. The other simulators can then reuse them.
- **Form (473–505):** it has no backend (there's a `TODO` for one) and it talks about "inscripciones", which doesn't fit a free course. Wire it to a newsletter service or drop it.
- **Accordion (507–522):** clean and accessible. It could become an Astro component, or use native `<details name="temario">` with no JavaScript at all.
- **Content mismatches:**
  - The current syllabus has 4 modules, including PLC, but your planned 8 don't include PLC.
  - The footer still has the placeholders `[FECHA]` and `[TU CORREO]`.

**Sources:**
- [Astro install](https://docs.astro.build/en/install-and-setup/), [npm registry: astro/latest](https://registry.npmjs.org/astro/latest), [Astro 7 blog](https://astro.build/blog/astro-7/), [v7 upgrade guide](https://docs.astro.build/en/guides/upgrade-to/v7/)
- [Content collections](https://docs.astro.build/en/guides/content-collections/), [Markdown in Astro](https://docs.astro.build/en/guides/markdown-content/), [MDX integration](https://docs.astro.build/en/guides/integrations-guide/mdx/)
- [Starlight i18n](https://starlight.astro.build/guides/i18n/), [Starlight search](https://starlight.astro.build/guides/site-search/), [Starlight overrides reference](https://starlight.astro.build/reference/overrides/), [Starlight CSS](https://starlight.astro.build/guides/css-and-tailwind/), [Starlight changelog](https://github.com/withastro/starlight/blob/main/packages/starlight/CHANGELOG.md)
- [Astro 7 display-math pitfall (DEV)](https://dev.to/ashish-codejourney/astro-7-renders-your-display-maths-as-a-code-block-and-wont-tell-you-cp0), [satteri-katex on npm](https://registry.npmjs.org/satteri-katex)
- [Client-side scripts](https://docs.astro.build/en/guides/client-side-scripts/), [Client directives](https://docs.astro.build/en/reference/directives-reference/)
- [Astro: deploy to GitHub](https://docs.astro.build/en/guides/deploy/github/), [withastro/action README](https://github.com/withastro/action), [GitHub Pages REST API](https://docs.github.com/en/rest/pages/pages), [GitHub custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)
- [Astro testing guide](https://docs.astro.build/en/guides/testing/), [lychee-action](https://github.com/lycheeverse/lychee-action), [Playwright PDFs (Checkly)](https://checklyhq.com/learn/playwright/generating-pdfs), [astro-pdf](https://socket.dev/npm/package/astro-pdf)