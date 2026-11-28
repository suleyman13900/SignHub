# SignHub private signing broker

This is a deployable Cloudflare Worker + D1 + private Tigris (S3-compatible) broker. The browser talks only to this Worker; signing happens on an ephemeral GitHub Actions macOS runner. The service is live at the Worker URL in `broker-config.js`.

Every service here has a card-free free tier suitable for personal use: Cloudflare Workers, Cloudflare D1, Tigris Standard object storage, and GitHub Actions on a public repository. **Cloudflare R2 is not used** because enabling it requires a payment method.

## Architecture and privacy

- Browser uploads local IPA, P12, profile and tweak files directly to a private Tigris bucket using 15-minute presigned PUT URLs.
- URL inputs are not fetched by the Worker (Workers have a 128 MB memory limit). The runner downloads them instead, after HTTPS/host validation in the Worker and a public-IP check in `tools/download_inputs.py`.
- D1 stores an opaque job ID, a hash of the owner capability, a hash of the client IP for throttling, state/progress and a 24-hour expiry.
- The P12 password and settings are AES-256-GCM encrypted in Tigris. The raw password is not stored in D1 or in the browser.
- A GitHub App dispatches the workflow; no personal access token is placed in the browser or repository.
- A macOS Actions runner must present a GitHub OIDC token with the expected issuer, audience (`signhub-worker`), repository, ref and workflow identity before it can claim, update or complete a job. The token's `run_id`/`run_attempt` is bound to the job, so a different run cannot finish it.
- At completion, the broker checks that a non-empty signed IPA exists before marking the job done.
- Output stays in private Tigris. The owner capability protects status and manifest retrieval; the download URL is a one-hour bearer URL. Anyone who receives a valid link can use it until it expires.
- Scheduled cleanup removes job objects and D1 rows after 24 hours. Per-IP throttle: three job creations per hour (IP is hashed before storage).

## Free resources used by this deployment

- Cloudflare Worker: `signhub-broker`
- Cloudflare D1 database: `signhub-jobs` (`e83a0707-0dba-44e3-bdc1-873777888fa3`)
- Tigris organization: `suleyman13900`, bucket: `signhub-private-jobs` (private)
- Tigris S3 endpoint: `https://t3.storage.dev`, virtual-hosted style (`forcePathStyle: false`)
- GitHub App: `SignHub Broker 13900`, App ID `5960253`, installation ID `186667409`

No payment method is attached to any of these.

## Deploy from scratch

1. Create a free Tigris account at <https://console.storage.dev/> using GitHub sign-in. Create a private bucket named `signhub-private-jobs`. Do **not** make it public; public buckets require payment verification.
2. Create a scoped read/write access key for that bucket. Save the key ID and secret locally; never commit them.
3. Configure bucket CORS for the exact static-site origin:
   - Origins: `https://suleyman13900.github.io`
   - Methods: `GET, PUT, HEAD`
   - Headers: `*`
   - Expose headers: `ETag`
4. Create a D1 database with `npx wrangler d1 create signhub-jobs`, then copy its ID into `wrangler.toml`.
5. From `backend/worker`, run `npm install`, `npm test`, `npx wrangler d1 migrations apply signhub-jobs --remote`, and `npx wrangler deploy`. Re-run migrations when upgrading an existing deployment.
6. Set Worker secrets (never commit or print these):
   - `STORAGE_ACCESS_KEY_ID` (Tigris key ID)
   - `STORAGE_SECRET_ACCESS_KEY` (Tigris secret)
   - `GITHUB_APP_PRIVATE_KEY` (PEM private key converted to PKCS#8; GitHub downloads PKCS#1 by default, so run `openssl pkcs8 -topk8 -nocrypt -in app.pem -out app-pkcs8.pem` before uploading)
   - `JOB_ENCRYPTION_KEY` (base64 for exactly 32 random bytes)
   - `OWNER_TOKEN_PEPPER` (long random secret)
7. Set the non-secret values in `wrangler.toml`: `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `GITHUB_REPOSITORY`, `GITHUB_REF`, `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID` and `ALLOWED_ORIGIN`. `ALLOWED_ORIGIN` must exactly match the secure origin hosting `signer.html` (scheme, host and port).
8. In GitHub repository settings, add Actions variable `SIGNHUB_BROKER_URL` equal to the Worker URL.

## GitHub App

Install a GitHub App on only this repository with repository **Actions: read/write** and **Metadata: read**. Store its private key only as the Worker secret `GITHUB_APP_PRIVATE_KEY`. Do not give the app broader permissions than needed.

## Frontend

Set `window.SIGNHUB_BROKER_URL` in the root `broker-config.js` to the deployed Worker URL. The signer page then offers File/URL sources, per-item file/URL toggles for the certificate, a typed-or-file password, and a collapsed Advanced options section. Built-in app presets were removed.

**Hosting note:** GitHub's Pages guidance says Pages should not be used for sensitive transactions such as sending passwords. For a public launch, serve the static UI from Cloudflare Pages or another HTTPS origin under your control, then set `ALLOWED_ORIGIN` and Tigris CORS to that origin.

## Signing workflow

`.github/workflows/signhub-sign.yml` runs on `macos-15` (the supported free public-repository macOS runner):

1. Checks out the repository to use the helper scripts under `backend/worker/tools/`.
2. Claims the job with a GitHub OIDC token and downloads every input with `tools/download_inputs.py`.
3. If tweaks were supplied, installs LIEF and runs `tools/inject_tweaks.py` to add `LC_LOAD_DYLIB` entries for `.dylib` files (including `.dylib` files extracted from `.deb` payloads). The modified IPA is then re-signed.
4. Builds Zsign, converts the P12 to short-lived PEM key/certificate files with Homebrew OpenSSL, signs the IPA (applying optional bundle ID/name/version overrides), uploads the IPA to private Tigris and reports progress. The PEM conversion avoids PKCS#12 provider differences between the certificate export and the OpenSSL build used by Zsign.
5. Reports completion with bundle metadata used to generate the OTA install manifest.

Tweak injection is best-effort: a tweak that cannot be parsed fails the job rather than being silently ignored. Verify it on a real device with a test certificate before relying on it.

## Known limitations / pre-launch checklist

- Test with a non-production certificate and test IPA before accepting real material.
- Confirm Zsign's bundle override flags and tweak injection against your own IPA/certificate combination.
- Configure Cloudflare edge rate limits and Turnstile/CAPTCHA before opening anonymous public intake. The Worker has a basic hashed-IP throttle, not a full abuse-prevention system.
- Remote HTTPS URLs are validated for scheme, credentials, host and resolved public IP, but a redirect target is trusted after the initial hop. Avoid URLs you do not control.
- Verify the iOS OTA install flow on a real device. The install manifest is a short-lived bearer capability URL, not account-authenticated access.
- Keep the main branch protected and require review for workflow/Worker changes. Do not run untrusted pull-request code with production credentials.
