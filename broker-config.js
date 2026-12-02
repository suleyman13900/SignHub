// Deployed SignHub broker URL, without a trailing slash.
// ALLOWED_ORIGIN in backend/worker/wrangler.toml is set to this site's origin.
window.SIGNHUB_BROKER_URL = "https://signhub-broker.suleyman-yavuz1.workers.dev";

// Optional third-party signer (the original NexSideloading flow).
// Change this only if you self-host a compatible service.
window.SIGNHUB_THIRD_PARTY_SIGNER_URL = "https://sideloading.net/api/sign";
window.SIGNHUB_THIRD_PARTY_SIGNER_ORIGIN = "https://sideloading.net";
