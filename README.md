<div align="center">

<img src="assets/signhub-logo.svg" width="132" alt="SignHub logo">

# SignHub

**Sign, install, and manage iOS apps with your own certificate.**

A sleek, static web interface for signing `.ipa` files through your own private broker or the NexSideloading third-party service, then installing them over the air on iPhone or iPad.

<p>
  <a href="https://suleyman13900.github.io/SignHub/"><img alt="Live Site" src="https://img.shields.io/badge/Live_Site-GitHub_Pages-2ea44f?style=for-the-badge&logo=github&logoColor=white"></a>
  <a href="LICENSE"><img alt="License GPLv3" src="https://img.shields.io/badge/License-GPLv3-blue?style=for-the-badge&logo=gnu&logoColor=white"></a>
  <a href="https://github.com/suleyman13900/SignHub/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/suleyman13900/SignHub?style=for-the-badge&logo=github&color=f5c542"></a>
  <a href="https://github.com/suleyman13900/SignHub/commits/main"><img alt="Last Commit" src="https://img.shields.io/github/last-commit/suleyman13900/SignHub?style=for-the-badge&logo=git&logoColor=white&color=6d8cff"></a>
</p>

<p>
  <img alt="iOS" src="https://img.shields.io/badge/iOS-Safari-000000?style=flat-square&logo=apple&logoColor=white">
  <img alt="IPA" src="https://img.shields.io/badge/IPA-Signing-6d8cff?style=flat-square">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-Vanilla-f7df1e?style=flat-square&logo=javascript&logoColor=111">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white">
  <img alt="GitHub Actions" src="https://img.shields.io/badge/GitHub-Actions-2088ff?style=flat-square&logo=githubactions&logoColor=white">
  <img alt="Tigris" src="https://img.shields.io/badge/Tigris-Private_Storage-4fd1c5?style=flat-square">
  <img alt="Zsign" src="https://img.shields.io/badge/Zsign-macOS_Signing-9b7bff?style=flat-square">
</p>

<img src="assets/signhub-banner.svg" width="100%" alt="SignHub banner">

<br><br>

<a href="https://suleyman13900.github.io/SignHub/"><strong>Open Live Site</strong></a>
&nbsp;&nbsp;•&nbsp;&nbsp;
<a href="#-quick-start"><strong>Quick Start</strong></a>
&nbsp;&nbsp;•&nbsp;&nbsp;
<a href="#-signing-options"><strong>Signing Options</strong></a>
&nbsp;&nbsp;•&nbsp;&nbsp;
<a href="backend/worker/README.md"><strong>Broker Setup</strong></a>

</div>

---

## 📸 Preview

<p align="center">
  <img src="https://github.com/user-attachments/assets/0cae63ea-4b28-454f-8d1b-3b5c6d8a16bc" width="260" alt="SignHub home screen">
  &nbsp;&nbsp;
  <img src="https://github.com/user-attachments/assets/192f3a72-61ce-4195-bd26-4197ab7e2c10" width="260" alt="SignHub signer screen">
</p>

## ✨ Highlights

| | Feature | Details |
|:--:|---|---|
| ⚡ | **No build step** | Plain HTML, CSS, and JavaScript — deploy as a static site. |
| 📦 | **Flexible IPA input** | Upload a local `.ipa` (up to 5 GB) or paste a direct HTTPS URL. |
| 🔐 | **Bring your own cert** | Use your `.p12`/`.pfx`, password, and matching `.mobileprovision`. |
| 🔀 | **Two signing services** | Choose your own private broker or NexSideloading when you press **Sign IPA**. |
| 🛠️ | **Advanced options** | Override bundle ID/name/version, attach `.dylib`/`.deb` tweaks, or pick a NexSideloading built-in app. |
| 📡 | **Live progress** | On-page console, progress updates, and recent-job resume. |
| 📲 | **OTA install** | Get an `itms-services` install link for Safari on iOS/iPadOS. |
| 🧩 | **Companion pages** | Certificates and DNS profile pages included in the same web app. |

## 🧰 What You Need

> [!IMPORTANT]
> Only use certificates, provisioning profiles, and apps you are authorized to sign.

- An `.ipa` file, or a direct HTTPS URL that serves one.
- A valid Apple signing certificate (`.p12` or `.pfx`).
- The certificate password.
- A matching `.mobileprovision` file.
- Access to either a configured private broker **or** the NexSideloading service.

## 🚀 Quick Start

1. Open **[SignHub](https://suleyman13900.github.io/SignHub/)** in Safari on your iPhone/iPad, or open your own deployment.
2. Go to **Signer**.
3. Choose a local IPA file or paste a direct HTTPS IPA link.
4. Add your certificate, password, and provisioning profile.
5. *(Optional)* Open **Advanced options** for bundle overrides, tweaks, or a NexSideloading built-in app.
6. Press **Sign IPA** and pick a signing service.
7. Wait for the status to complete.
8. Tap **Install app** and confirm the install in Safari.

> [!TIP]
> Private broker jobs may take a few minutes while a macOS runner starts. Keep the page open, or come back later and resume the most recent job from the same browser.

## 🔀 Signing Options

| Option | Where signing runs | What gets sent | Best for | Notes |
|---|---|---|---|---|
| **GitHub Actions (private broker)** | Temporary macOS runner in your own GitHub repo, orchestrated by your Cloudflare Worker | Inputs go to private Tigris; cert password is encrypted in storage | Privacy/control | No third-party signer. Requires one-time Worker/D1/Tigris/GitHub App setup. |
| **NexSideloading (third-party)** | `https://sign.sideloading.net` | IPA/cert/profile/password are sent directly from your browser to the service | Fastest setup | No backend setup. The service must allow your site origin via CORS. Use only credentials you’re comfortable sharing. |

> [!NOTE]
> **Built-in app presets** are NexSideloading-only: NexStore, Feather, KSign, ESign, and CocoSign. The private broker expects a real IPA file or HTTPS URL.

## ⚙️ How It Works

<details>
<summary><strong>Private broker flow</strong></summary>

1. The browser requests short-lived presigned URLs from the Worker.
2. The IPA, P12, profile, and tweaks upload directly to a private Tigris bucket.
3. D1 stores an opaque job ID, hashed owner/IP values, progress, and a 24-hour expiry. The P12 password and settings are encrypted before storage.
4. A GitHub App dispatches a one-off `macos-15` workflow. The runner presents an OIDC token bound to that specific job before claiming/updating it.
5. The runner downloads inputs, builds Zsign, signs the IPA, and uploads the signed result back to private Tigris.
6. The Worker returns a short-lived install manifest and download URL. Job objects are cleaned up after 24 hours.

</details>

<details>
<summary><strong>NexSideloading flow</strong></summary>

1. If you selected a local IPA, the browser uploads it to `https://sign.sideloading.net/uploads/` using tus.
2. The browser posts the upload URL (or IPA URL / built-in app choice), certificate, profile, password, and optional settings to `/tus-sign`.
3. The service reports progress over EventSource, with polling fallback.
4. When complete, SignHub reads `manifest_url` and `download_url` and shows the install card.

The third-party endpoint is configurable in [`broker-config.js`](broker-config.js). Keep it at `https://sign.sideloading.net` unless you self-host a compatible service.

</details>

## 🌐 Deployment & Configuration

### Static frontend

The repository root is the complete static site — GitHub Pages serves it as-is.

```js
// broker-config.js
window.SIGNHUB_BROKER_URL = "https://your-worker.example.com";
window.SIGNHUB_THIRD_PARTY_SIGNER_URL = "https://sign.sideloading.net";
window.SIGNHUB_THIRD_PARTY_SIGNER_ORIGIN = "https://sideloading.net";
```

> [!WARNING]
> The private broker requires **exact origin matching** in Cloudflare (`ALLOWED_ORIGIN`) and in Tigris bucket CORS settings. Include scheme, host, and port. The third-party signer also needs your site origin allowed by CORS.

### Private broker backend

The broker lives in [`backend/worker`](backend/worker), and the signing workflow is [`.github/workflows/signhub-sign.yml`](.github/workflows/signhub-sign.yml).

- Uses card-free friendly free tiers where available: Cloudflare Workers/D1, Tigris Standard, GitHub Actions on a public repo.
- Cloudflare R2 is intentionally **not** used because enabling it requires a payment method.

For full setup, follow [`backend/worker/README.md`](backend/worker/README.md):

- Create a private Tigris bucket and scoped access key.
- Create D1 database and apply migrations.
- Deploy the Worker with Wrangler and set secrets.
- Install a least-privilege GitHub App on this repository.
- Add Actions variable `SIGNHUB_BROKER_URL`.
- Align `ALLOWED_ORIGIN`, Tigris CORS, and `broker-config.js` to the same site origin.

## 🗂️ Repository Layout

```text
.
├── assets/                     # Logo, banner, and visual assets
├── backend/worker/             # Cloudflare Worker, D1 migrations, helper scripts
├── .github/workflows/          # Temporary macOS signing workflow
├── broker-config.js            # Configured signer endpoints
├── index.html                  # Home page
├── signer.html                 # Signer UI, service picker, progress, install result
├── certificates.html           # Certificate installation page
├── dns.html                    # DNS profile page
├── gate.js                     # Access gate
├── theme.js                    # Theme handling
├── style.css                   # Shared styles
└── version.js                  # UI version string
```

## 🔒 Security & Privacy

> [!CAUTION]
> A `.p12` file contains a private key. Treat it and its password like production credentials.

- **Use HTTPS.** Never share install or download links; they are bearer links until they expire.
- **Private broker:** files go to a private bucket, the password is encrypted in storage, raw credentials are not written to D1 or committed, and job access is protected by an owner capability.
- **NexSideloading:** the IPA, certificate, profile, and password are sent to a third party. Use it only if you accept that trust model.
- **Test safely:** verify with a non-production certificate and IPA before real material.
- **Public launch:** GitHub Pages is convenient for the static UI, but GitHub warns against using it for sensitive transactions. For sensitive/public production use, serve from an HTTPS origin you control and update allowed origins.
- **Protect main:** keep the default branch protected and review Worker/workflow changes before merging.

## ⚠️ Limitations

- Local IPA uploads are limited to **5 GB**. Remote IPA URLs must be **HTTPS**.
- GitHub-hosted macOS runners can queue for several minutes.
- Private-broker creation is throttled to **3 jobs/hour per hashed IP**.
- Signed files and job records are cleaned up after **24 hours**; download URLs are shorter-lived.
- OTA installation must be opened in **Safari on iPhone or iPad**.
- Tweak injection is best-effort; verify on a real device with a test certificate.
- Remote URL inputs are validated for scheme, credentials, host, and resolved public IP, but redirect targets after the first hop are trusted. Avoid URLs you do not control.

## 🧪 Development

There is no frontend build. Serve the repository root with any static HTTP/HTTPS server (prefer this over `file://`).

Worker tests:

```sh
cd backend/worker
npm install
npm test
```

> [!WARNING]
> Do not commit secrets, signed IPAs, certificates, provisioning profiles, or password files.

## 🤝 Contributing

Issues and pull requests are welcome: <https://github.com/suleyman13900/SignHub/issues>

- Keep changes focused and documented.
- Test with non-production signing material.
- Verify both signing paths when touching signer behavior.

## 📄 License

SignHub is licensed under the [GNU General Public License v3.0](LICENSE).

## 🙌 Acknowledgments

- [Zsign](https://github.com/zhlynn/zsign) — IPA signing on macOS.
- [tus-js-client](https://github.com/tus/tus-js-client) — resumable uploads.
- [NexSideloading](https://sideloading.net/) — third-party signing service.
- Cloudflare Workers, D1, Tigris, and GitHub Actions — private broker infrastructure.

---

<div align="center">

**Made with care for the iOS sideloading community.**

<a href="#signhub">Back to top ↑</a>

</div>
