# SignHub

A simple web interface for signing and installing iOS applications with your own certificate.

SignHub lets you choose an IPA file (or paste a direct HTTPS link), add a `.p12` signing certificate with its password and a matching provisioning profile, then sign the app through one of two services and open an over-the-air install link on an iPhone or iPad.

**Live site:** <https://suleyman13900.github.io/SignHub/><br>
**Source:** <https://github.com/suleyman13900/SignHub>

<p align="center">
  <img src="https://github.com/user-attachments/assets/0cae63ea-4b28-454f-8d1b-3b5c6d8a16bc" width="240" alt="SignHub home screen">
  <img src="https://github.com/user-attachments/assets/192f3a72-61ce-4195-bd26-4197ab7e2c10" width="240" alt="SignHub signer screen">
</p>

## Features

- **No build step** – the interface is plain HTML, CSS and JavaScript and can be hosted as a static site.
- **Flexible IPA input** – upload a local `.ipa` (up to 5 GB) or paste a direct HTTPS download URL.
- **Bring your own signing material** – provide a `.p12` certificate, its password, and a matching `.mobileprovision` profile as files or HTTPS URLs.
- **Two signing services** – press **Sign IPA** and choose a private broker or the original NexSideloading third-party signer.
- **Advanced options** – override bundle ID, name and version, attach `.dylib`/`.deb` tweaks, or sign one of NexSideloading's built-in apps.
- **Live progress and recovery** – follow the job in the on-page console and resume watching a recent job after leaving the page.
- **iOS installation flow** – receive an `itms-services` install link to open in Safari on your device.
- **Companion pages** – install ready-to-use certificates and DNS profiles from the same web app.

## What you need

To sign and install an app, you need:

- An `.ipa` file or a direct HTTPS URL that serves one.
- A valid Apple signing certificate as a `.p12` or `.pfx` file.
- The password for that certificate.
- A provisioning profile (`.mobileprovision`) that matches the certificate and app.
- Either a configured private broker or access to the NexSideloading service.

Only use certificates, profiles and apps that you are authorized to sign.

## Quick start

1. Open <https://suleyman13900.github.io/SignHub/> in Safari on your iPhone or iPad, or open your own deployment.
2. Go to **Signer** and choose a local IPA file or paste a direct HTTPS link.
3. Add your certificate, password and provisioning profile. Expand **Advanced options** if you need bundle overrides or tweaks.
4. Press **Sign IPA**, then choose a signing service.
5. Wait for the status line to finish.
6. Tap **Install app** and confirm the install when Safari asks.

A macOS runner may take a few minutes to start on the private broker. Keep the page open, or return later and resume the most recent job from the same browser.

## Signing options

| Option | Where signing runs | What is sent | Notes |
| --- | --- | --- | --- |
| **GitHub Actions (private broker)** | A temporary macOS runner in your own GitHub repository, controlled by your Cloudflare Worker | Inputs are uploaded to a private Tigris bucket; the certificate password is encrypted in storage | No third-party signer. Requires a one-time Worker, D1, Tigris and GitHub App setup. |
| **NexSideloading (third-party)** | NexSideloading's service at `https://sign.sideloading.net` | The browser uploads the IPA with tus and sends the certificate, profile and password directly to that service | No backend setup. The service must allow your site's origin via CORS. Use only credentials you are comfortable sharing with it. |

Built-in app presets are available only with NexSideloading: NexStore, Feather, KSign, ESign and CocoSign. The private broker expects a real IPA file or HTTPS URL.

## How it works

### Private broker

1. The browser requests short-lived presigned URLs and uploads the IPA, P12, profile and tweaks directly to a private Tigris bucket.
2. D1 stores an opaque job ID, hashed owner/IP values, progress and a 24-hour expiry. The P12 password and settings are encrypted before storage.
3. A GitHub App dispatches a one-off `macos-15` workflow. The runner presents an OIDC token bound to that specific job before it can claim or update it.
4. The runner downloads the inputs, builds Zsign, signs the IPA and uploads the result back to private Tigris.
5. The Worker returns a short-lived install manifest and download URL. Job objects are cleaned up after 24 hours.

### NexSideloading

1. If you selected a local IPA, the browser uploads it to `https://sign.sideloading.net/uploads/` with tus.
2. The browser posts the upload URL (or your IPA URL / built-in app choice), certificate, profile, password and optional settings to `/tus-sign`.
3. The service reports progress over an EventSource stream, with status polling as a fallback.
4. When the job is done, SignHub reads the returned `manifest_url` and `download_url` and shows the install card.

The third-party endpoint is configurable in [`broker-config.js`](broker-config.js). Leave it as `https://sign.sideloading.net` unless you self-host a compatible service.

## Deployment and configuration

### Static frontend

The files at the repository root are the complete static site. GitHub Pages serves them as-is; there is no bundler to run. To host it yourself, copy the repository to any HTTPS static host and update [`broker-config.js`](broker-config.js):

```js
window.SIGNHUB_BROKER_URL = "https://your-worker.example.com";
window.SIGNHUB_THIRD_PARTY_SIGNER_URL = "https://sign.sideloading.net";
window.SIGNHUB_THIRD_PARTY_SIGNER_ORIGIN = "https://sideloading.net";
```

The private broker requires exact origin matching in Cloudflare (`ALLOWED_ORIGIN`) and in the Tigris bucket CORS settings. Include the scheme, host and port. The third-party signer also needs to permit that origin through CORS.

### Private broker backend

The broker lives in [`backend/worker`](backend/worker) and the signing workflow is in [`.github/workflows/signhub-sign.yml`](.github/workflows/signhub-sign.yml). It uses card-free free tiers where available: Cloudflare Workers/D1, Tigris Standard and GitHub Actions for a public repository. Cloudflare R2 is deliberately not used because enabling it requires a payment method.

See [`backend/worker/README.md`](backend/worker/README.md) for the full setup:

- Create a private Tigris bucket and scoped access key.
- Create the D1 database and apply migrations.
- Deploy the Worker with Wrangler and set the secret values.
- Install a least-privilege GitHub App on this repository.
- Add the Actions variable `SIGNHUB_BROKER_URL`.
- Set `ALLOWED_ORIGIN`, Tigris CORS and `broker-config.js` to the same site origin.

Re-run migrations and redeploy the Worker after backend upgrades.

## Repository layout

| Path | Purpose |
| --- | --- |
| `index.html` | Home page and navigation to the web app sections |
| `signer.html` | IPA signer, service picker, progress console and result card |
| `certificates.html` | Certificate installation information |
| `dns.html` | DNS profile information |
| `gate.js`, `theme.js`, `style.css` | Gate, theme and shared styling |
| `broker-config.js` | Configured signer endpoints |
| `version.js` | UI version string |
| `backend/worker/` | Cloudflare Worker, migrations and helper scripts |
| `.github/workflows/signhub-sign.yml` | Temporary macOS signing workflow |

## Security and privacy

A `.p12` file contains a private key. Treat it and its password like production credentials.

- Always use HTTPS. Never share install or download links; they are bearer links until they expire.
- With the private broker, files go to a private bucket, the password is encrypted in storage, raw credentials are not written to D1 or committed, and job access is protected by an owner capability.
- With NexSideloading, the IPA, certificate, profile and password are sent to a third party. Choose that option only if you accept that.
- Test with a non-production certificate and IPA before handling real material.
- GitHub Pages is convenient for the static UI, but GitHub warns against using it for sensitive transactions. For a public launch, serve the UI from an HTTPS origin you control and update the allowed origins accordingly.
- Keep the default branch protected and review changes to the Worker and signing workflow before merging.

## Limitations

- Local IPA uploads are limited to 5 GB. Remote IPA URLs must be HTTPS.
- GitHub-hosted macOS runners can queue for several minutes.
- Private-broker creation is throttled to three jobs per hour per hashed IP.
- Signed files and job records are cleaned up after 24 hours; download URLs are shorter-lived.
- OTA installation must be opened in Safari on an iPhone or iPad.
- Tweak injection is best effort and should be verified on a real device with a test certificate.
- Remote URL inputs are validated for scheme, credentials, host and resolved public IP, but redirect targets after the first hop are trusted. Avoid URLs you do not control.

## Development

There is no frontend build. Clone the repository and serve the root directory with any static file server over HTTP or HTTPS. Some browser features and CORS checks behave differently from `file://`, so prefer a local server.

The Worker has automated tests:

```sh
cd backend/worker
npm install
npm test
```

Do not commit secrets, signed IPA files, certificates, provisioning profiles or password files. Use the test fixtures pattern only for temporary local checks and remove them before committing.

## Contributing

Issues and pull requests are welcome at <https://github.com/suleyman13900/SignHub>. Keep changes focused, document configuration changes, and test both signing options with non-production material before submitting.

## License

SignHub is licensed under the [GNU General Public License v3.0](LICENSE).

## Acknowledgments

- [Zsign](https://github.com/zhlynn/zsign) for IPA signing on macOS.
- [tus-js-client](https://github.com/tus/tus-js-client) for resumable uploads.
- [NexSideloading](https://sideloading.net/) for the third-party signing service.
- Cloudflare Workers, D1 and Tigris, plus GitHub Actions, for the private broker.
