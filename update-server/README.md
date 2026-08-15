# Atlas Update Server

Cloudflare Worker that serves the Tauri updater manifest and proxies installer downloads from R2.

## Architecture

- **Worker** (`atlas.snakestudios.net`): Serves `/update/:target/:current_version` (manifest) and `/releases/:filename` (R2 proxy)
- **R2 bucket** (`atlas-releases`): Stores `latest.json` manifest + all installer files and signatures

## Setup

### 1. Create R2 bucket

```bash
wrangler r2 bucket create atlas-releases
```

### 2. Configure custom domain

Ensure `snakestudios.net` is a zone in your Cloudflare account. The `[[routes]]` entry in `wrangler.toml` maps `atlas.snakestudios.net` to this Worker. Deploy once to create the custom domain, then verify DNS in the Cloudflare dashboard.

### 3. Deploy the Worker

```bash
cd update-server
npm install
npx wrangler deploy
```

## Manual release (without CI)

1. Build signed release from the project root:

```bash
TAURI_SIGNING_PRIVATE_KEY=*** cargo tauri build
```

2. Upload installers + signatures to R2:

```bash
npx wrangler r2 object put atlas-releases/Atlas_0.2.0_x64-setup.exe --file=../src-tauri/target/release/bundle/nsis/Atlas_0.2.0_x64-setup.exe
npx wrangler r2 object put atlas-releases/Atlas_0.2.0_x64-setup.exe.sig --file=../src-tauri/target/release/bundle/nsis/Atlas_0.2.0_x64-setup.exe.sig
```

3. Create `latest.json` and upload:

```bash
npx wrangler r2 object put atlas-releases/latest.json --file=latest.json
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
