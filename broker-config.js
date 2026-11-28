// Set this to the URL of your deployed SignHub broker (Cloudflare Worker).
// 1. Deploy backend/worker, then copy the workers.dev/custom-domain URL here.
// 2. Set ALLOWED_ORIGIN in wrangler.toml to the exact origin that hosts this page.
//    GitHub Pages is fine for the static UI; use HTTPS so the worker accepts it.
window.SIGNHUB_BROKER_URL = "https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev";
