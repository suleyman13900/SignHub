# SignHub private signing broker

This is a deployable Cloudflare Worker + D1 + private R2 broker. The browser talks only to this Worker; signing happens on an ephemeral GitHub Actions macOS runner. The service is **not live** until the Cloudflare resources, GitHub App and secrets are configured.

Everything used here has a free tier for personal use: Cloudflare Workers/D1/R2 and GitHub Actions for a public repository. You do not need a server.

## Architecture and privacy

- Browser uploads local IPA, P12, profile and tweak files directly to private R2 using 15-minute presigned PUT URLs.
- URL inputs are not fetched by the Worker (Workers have a 128 MB memory limit). The runner downloads them instead, after HTTPS/host validation in the Worker and a public-IP check in `tools/download_inputs.py`.
- D1 stores an opaque job ID, a hash of the owner capability, a hash of the client IP for throttling, state/progress and a 24-hour expiry.
- The P12 password and settings are AES-256-GCM encrypted in R2. The raw password is not stored in D1 or in the browser.
- A GitHub App dispatches the workflow; no personal access token is placed in the browser or repository.
- A macOS Actions runner must present a GitHub OIDC token with the expected issuer, audience, repository, ref and workflow identity before it can claim, update or complete a job.
- Output is stored in private R2. The owner capability protects status and manifest retrieval; the download URL is a one-hour bearer URL. Anyone who receives a valid link can use it until it expires.
- Scheduled cleanup removes job objects and D1 rows after 24 hours. Per-IP throttle: three job creations per hour (IP is hashed before storage).

## Deploy Cloudflare resources

1. Create an R2 bucket named `signhub-private-jobs`.
2. Create a D1 database named `signhub-jobs`; copy its database ID into `wrangler.toml`.
3. From `backend/worker`, run `npm install`, then `npx wrangler d1 migrations apply signhub-jobs --remote` and `npx wrangler deploy`. Re-run migrations when upgrading an existing deployment.
4. Set Worker secrets (never commit these):
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `GITHUB_APP_PRIVATE_KEY` (PEM private key)
   - `JOB_ENCRYPTION_KEY` (base64 for exactly 32 random bytes)
   - `OWNER_TOKEN_PEPPER` (long random secret)
5. Set `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `R2_BUCKET`, `GITHUB_REPOSITORY`, `GITHUB_REF` and `ALLOWED_ORIGIN` in `wrangler.toml`. `ALLOWED_ORIGIN` must exactly match the secure origin hosting `signer.html` (scheme, host and port).
6. Configure R2 bucket CORS to allow `PUT` from that origin and allow the `Content-Type` request header.
7. In GitHub repository settings, add Actions variable `SIGNHUB_BROKER_URL` equal to the Worker URL.

## GitHub App

Install a GitHub App on this repository with repository **Actions: read/write** and **Metadata: read**. Store its private key only as the Worker secret `GITHUB_APP_PRIVATE_KEY`. Do not give the app broader permissions than needed.

## Frontend

Set `window.SIGNHUB_BROKER_URL` in the root `broker-config.js` to the deployed Worker URL. The signer page then offers File/URL sources, per-item file/URL toggles for the certificate, a typed-or-file password, and a collapsed Advanced options section. Built-in app presets were removed.

**Hosting note:** GitHub's Pages guidance says Pages should not be used for sensitive transactions such as sending passwords. For a public launch, serve the static UI from Cloudflare Pages or another HTTPS origin under your control, then set `ALLOWED_ORIGIN` and R2 CORS to that origin.

## Signing workflow

`.github/workflows/signhub-sign.yml` runs on `macos-14`:

1. Checks out the repository to use the helper scripts under `backend/worker/tools/`.
2. Claims the job with a GitHub OIDC token and downloads every input with `tools/download_inputs.py`.
3. If tweaks were supplied, installs LIEF and runs `tools/inject_tweaks.py` to add `LC_LOAD_DYLIB` entries for `.dylib` files (including `.dylib` files extracted from `.deb` payloads). The modified IPA is then re-signed.
4. Builds Zsign, signs the IPA (applying optional bundle ID/name/version overrides), uploads the IPA to private R2 and reports progress.
5. Reports completion with bundle metadata used to generate the OTA install manifest.

Tweak injection is best-effort: a tweak that cannot be parsed fails the job rather than being silently ignored. Verify it on a real device with a test certificate before relying on it.

## Known limitations / pre-launch checklist

- Test with a non-production certificate and test IPA before accepting real material.
- Confirm Zsign's bundle override flags and tweak injection against your own IPA/certificate combination.
- Configure Cloudflare edge rate limits and Turnstile/CAPTCHA before opening anonymous public intake. The Worker has a basic hashed-IP throttle, not a full abuse-prevention system.
- Remote HTTPS URLs are validated for scheme, credentials, host and resolved public IP, but a redirect target is trusted after the initial hop. Avoid URLs you do not control.
- Verify the iOS OTA install flow on a real device. The install manifest is a short-lived bearer capability URL, not account-authenticated access.
- Keep the main branch protected and require review for workflow/Worker changes. Do not run untrusted pull-request code with production credentials.
