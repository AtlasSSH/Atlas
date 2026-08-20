# Atlas Update Server

Astro + Cloudflare Worker that serves the Tauri updater manifest, proxies installer downloads from R2, and hosts the landing page at `atlas.snakestudios.net`.

## Architecture

- **Astro app** (deployed to Cloudflare Workers via `@astrojs/cloudflare`):
    - `GET /` — Landing page (server-side rendered, reads manifest from R2)
    - `GET /update/:target/:current_version` — Tauri update check
    - `GET /releases/:filename` — R2 file proxy
    - `GET /icon/:size` — App icons from R2
    - `GET /robots.txt`, `GET /sitemap.xml` — SEO
- **R2 bucket** (`atlas-releases`): Stores `latest.json` manifest + all installer files and signatures

## Setup

### 1. Create R2 bucket

```bash
wrangler r2 bucket create atlas-releases
```

### 2. Create SESSION KV namespace

The Astro Cloudflare adapter uses a KV namespace for sessions. Create it once and put the ID in `wrangler.jsonc`:

```bash
bunx wrangler kv namespace create SESSION
# Copy the "id" from the output into wrangler.jsonc -> kv_namespaces[0].id
```

### 3. Configure custom domain

In the Cloudflare dashboard, go to **Workers & Pages > atlas-updates > Settings > Domains & Routes** and add `atlas.snakestudios.net` as a custom domain. This is a one-time manual step — the route is not managed in `wrangler.jsonc` to avoid requiring zone-level API token permissions in CI.

### 4. Install dependencies

```bash
cd update-server
bun install
```

### 5. Deploy

```bash
bun run build
bunx wrangler deploy
```

### Local development

```bash
bun run dev        # Astro dev server (no R2 access)
bun run build      # Build to dist/
bun run preview    # wrangler dev against built output (with R2)
```

## Manual release (without CI)

1. Build signed release from the project root:

```bash
TAURI_SIGNING_PRIVATE_KEY=*** cargo tauri build
```

2. Upload installers + signatures to R2:

```bash
bunx wrangler r2 object put atlas-releases/Atlas_0.2.0_x64-setup.exe --file=../src-tauri/target/release/bundle/nsis/Atlas_0.2.0_x64-setup.exe
bunx wrangler r2 object put atlas-releases/Atlas_0.2.0_x64-setup.exe.sig --file=../src-tauri/target/release/bundle/nsis/Atlas_0.2.0_x64-setup.exe.sig
```

3. Create `latest.json` and upload:

```bash
bunx wrangler r2 object put atlas-releases/latest.json --file=latest.json
```

## CI/CD

GitHub Actions handles builds and deployment automatically on `v*` tags. See `.github/workflows/release.yml`.

## Required secrets (for CI)

| Secret                               | Description                             |
| ------------------------------------ | --------------------------------------- |
| `CLOUDFLARE_API_TOKEN`               | API token with R2 + Workers permissions |
| `CLOUDFLARE_ACCOUNT_ID`              | Cloudflare account ID                   |
| `TAURI_SIGNING_PRIVATE_KEY`          | Tauri updater signing key               |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Password for the signing key (if set)   |
