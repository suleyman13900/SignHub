# SignHub

A simple web interface for signing and installing iOS applications.

SignHub provides a straightforward way to upload an IPA file (or paste a direct HTTPS link), add your signing certificate and provisioning profile, and prepare the app for installation on an iPhone or iPad.

<p align="center">
  <img src="https://github.com/user-attachments/assets/0cae63ea-4b28-454f-8d1b-3b5c6d8a16bc" width="240" alt="Home">
  <img src="https://github.com/user-attachments/assets/192f3a72-61ce-4195-bd26-4197ab7e2c10" width="240" alt="Signer">
</p>

## Features

- **Import IPA** – Upload a local `.ipa` or paste a direct HTTPS URL.
- **Import certificate** – Provide a `.p12` signing certificate (file or URL).
- **Provisioning profile** – Upload the matching `.mobileprovision` file (or use a URL).
- **Advanced options** – Override bundle ID, name and version, and attach `.dylib`/`.deb` tweaks (best-effort injection before signing).
- **Sign & Install** – Sign on your own free backend and receive a short-lived installation link.

## Requirements

To sign and install an iOS application, you need:

- An `.ipa` application file or a direct HTTPS download URL.
- A valid Apple signing certificate (`.p12`).
- The password for your certificate.
- A matching provisioning profile (`.mobileprovision`).
- A configured SignHub broker (see below). No third-party signing API is used.

## How it works

1. Open SignHub in your browser.
2. Choose a local IPA file or paste an HTTPS link.
3. Add your certificate, its password and your provisioning profile.
4. Optionally expand **Advanced options** for bundle settings and tweaks.
5. Press **Sign IPA** and wait for the status line to finish.
6. Open the installation link in Safari on your iPhone or iPad.

No third-party API is contacted by the signer. Files go straight into a private Tigris bucket (free tier, no card required), a GitHub Actions macOS runner fetches the inputs and signs with Zsign, and the result is returned through short-lived links.

## Backend

SignHub uses a private Cloudflare Worker + D1 + Tigris broker and a GitHub Actions macOS signing workflow. Cloudflare Workers/D1, Tigris Standard and GitHub Actions for a public repository all have card-free free tiers suitable for personal use; you do not need to host a server or provide payment details.

Setup instructions, required secrets, GitHub App permissions, privacy behaviour and limitations are in [backend/worker/README.md](backend/worker/README.md). After deploying, set `window.SIGNHUB_BROKER_URL` in [broker-config.js](broker-config.js) to your Worker URL.

## Security

Signing certificates contain sensitive private-key information. Always use HTTPS and keep the install/download links private. The certificate password is encrypted at rest in the worker's private storage, never committed to the repository or stored in the browser. The public GitHub Pages site can host the static UI, but serve it from an HTTPS origin you control if you want to restrict access by origin.

## Project

SignHub is designed to keep the signing process simple: upload, sign and install.
