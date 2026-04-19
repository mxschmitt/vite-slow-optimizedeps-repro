# Vite 8 `optimizeDeps` crawl blocks module serving even with cached deps

Vite's dependency optimizer crawl blocks serving pre-bundled dependencies to the browser — even when they're already cached in `.vite/deps`. On machines with slow filesystem I/O (Windows + CrowdStrike/enterprise antivirus, NTFS overhead), this causes **30-70 second page loads** on warm starts.

Adding `noDiscovery: true` to `optimizeDeps` fixes it: **67s → 7s** in our real project (9.3x faster).

## The problem

When `optimizeDeps.include` lists all dependencies explicitly, Vite still runs a module graph crawl on every dev server start to discover if any _new_ deps need pre-bundling. During this crawl, **all requests for pre-bundled deps are held back** — the browser gets the HTML shell but can't load `@vite/client`, `react`, `react-dom`, etc. until the crawl finishes.

This is controlled by `holdUntilCrawlEnd: true` (the default since Vite 3.0, see [PR #8869](https://github.com/vitejs/vite/pull/8869)). The option was introduced in [PR #15244](https://github.com/vitejs/vite/pull/15244) with discussion about changing the default in [Discussion #15834](https://github.com/vitejs/vite/discussions/15834).

The crawl duration depends on:
- Number of modules in the app (50 routes × imports = hundreds of modules)
- Filesystem I/O speed (NTFS is slower than APFS/ext4, see [#4665](https://github.com/vitejs/vite/issues/4665), [#6030](https://github.com/vitejs/vite/issues/6030))
- Security software intercepting `stat`/`readFile` calls (CrowdStrike, Tailscale — see [#16167](https://github.com/vitejs/vite/issues/16167))

When `noDiscovery: true` is set and all deps are in `include`, the crawl is unnecessary — there are no deps to discover. But Vite still runs it and blocks on it.

## Reproduction

```bash
pnpm install
```

### Benchmark

```bash
# Default (slow — crawl blocks module serving)
node bench.mjs

# With noDiscovery: true (fast — no crawl)
VITE_NO_DISCOVERY=1 node bench.mjs
```

### Results on our machine (Windows 11, CrowdStrike Falcon)

**Real project (40 deps, ~200 route modules):**

| Config | Warm-start page load |
|--------|---------------------|
| Default (`noDiscovery` unset) | **67.0s** |
| `noDiscovery: true` | **7.2s** |

**This repro (same deps, 50 route modules):**

| Config | Total (server + page) |
|--------|----------------------|
| Default | **5.8s** |
| `noDiscovery: true` | **0.2s** |

The difference is proportional to module count and filesystem speed. On machines with CrowdStrike or similar enterprise AV, the crawl takes 10-100x longer because every `stat()` call goes through the kernel filter driver.

## Root cause analysis

Instrumented Vite's `doTransform` and `loadAndTransform` in `node_modules/vite/dist/node/chunks/node.js` with `performance.now()` tracing. Key findings:

1. **`readFile` for a 612-byte `env.mjs` took 29.4s** — not slow I/O, but the async read being starved while the crawl runs
2. **`load react-router.js` took 40.1s** — the `load` plugin hook is held by the dep optimizer waiting for crawl end
3. **CPU profile shows 0% CPU usage** during the wait — it's pure I/O wait on filesystem operations during the crawl
4. `holdUntilCrawlEnd: false` alone does NOT help because `@vite/client` imports `@vite/env` which goes through the optimizer path

## The fix

When all dependencies are explicitly listed in `optimizeDeps.include`, set `noDiscovery: true` to skip the unnecessary crawl:

```ts
// vite.config.ts
export default defineConfig({
  optimizeDeps: {
    noDiscovery: true,
    include: [
      // ... your deps
    ],
  },
});
```

## Suggestion for Vite

When `optimizeDeps.include` is non-empty and `noDiscovery` is not explicitly set, Vite could:
1. Skip the module graph crawl entirely (since all deps are declared)
2. Or at minimum, not block module serving on the crawl when deps are already cached in `.vite/deps`

The current behavior punishes users who do the right thing (explicitly listing deps) with the same slow crawl as those who rely on auto-discovery.

## Debug logs

- [`debug-default.log`](./debug-default.log) — `DEBUG=vite:*` output with default config
- [`debug-nodiscovery.log`](./debug-nodiscovery.log) — `DEBUG=vite:*` output with `noDiscovery: true`

## Related issues

- [vitejs/vite#4665](https://github.com/vitejs/vite/issues/4665) — "Vite is slow on large codebases on Windows" (NTFS `tryFsResolve` overhead)
- [vitejs/vite#6030](https://github.com/vitejs/vite/issues/6030) — Vite 2.7 6.2x slower on Windows (resolve calls 100-1400ms)
- [vitejs/vite#7608](https://github.com/vitejs/vite/issues/7608) — "Page reload on dev server is very slow in large codebase"
- [vitejs/vite#16167](https://github.com/vitejs/vite/issues/16167) — 45s startup caused by Tailscale (similar pattern to CrowdStrike)
- [vitejs/vite#21149](https://github.com/vitejs/vite/issues/21149) — "Show dep optimization progress in CLI" (212s startup on 3M-line app)
- [vitejs/vite#15244](https://github.com/vitejs/vite/pull/15244) — PR that introduced `holdUntilCrawlEnd` option
- [vitejs/vite#15834](https://github.com/vitejs/vite/discussions/15834) — Discussion about defaulting `holdUntilCrawlEnd: false`
- [vitejs/vite#18493](https://github.com/vitejs/vite/pull/18493) — Removed `fs.cachedChecks` in Vite 6 (more FS calls per request)

## Environment

- Vite 8.0.8
- Node.js v24.14.1
- Windows 11 Enterprise (NTFS)
- CrowdStrike Falcon (enterprise antivirus with kernel-level file interception)
- pnpm 10.x
