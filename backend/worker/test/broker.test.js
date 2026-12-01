import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import worker, {
  LIMITS, safeSourceUrl, validateFiles, sanitizeSettings, sanitizeAppInfo,
  xmlEscape, runnerIdentity, reportProgress, claimJob, finishJob
} from "../src/index.js";

const ORIGIN = "https://suleyman13900.github.io";
const IDENTITY = { repository: "suleyman13900/SignHub", run_id: "42", run_attempt: "1" };
const APP_PRIVATE_KEY = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
}).privateKey;
const files = [
  { slot: "ipa", size: 100 },
  { slot: "p12", size: 50 },
  { slot: "profile", size: 20 }
];

let env, objects, dbRows, realSend, dispatchBody;

function makeEnv() {
  return {
    STORAGE_ENDPOINT: "https://t3.storage.dev",
    STORAGE_BUCKET: "test-bucket",
    STORAGE_ACCESS_KEY_ID: "tid_test",
    STORAGE_SECRET_ACCESS_KEY: "tsec_test",
    GITHUB_APP_ID: "123",
    GITHUB_APP_INSTALLATION_ID: "456",
    GITHUB_APP_PRIVATE_KEY: APP_PRIVATE_KEY,
    GITHUB_REPOSITORY: "suleyman13900/SignHub",
    GITHUB_REF: "refs/heads/main",
    ALLOWED_ORIGIN: ORIGIN,
    JOB_ENCRYPTION_KEY: Buffer.from("0123456789abcdef0123456789abcdef").toString("base64"),
    OWNER_TOKEN_PEPPER: "a-long-random-pepper"
  };
}

function makeDb() {
  return {
    rows: dbRows,
    prepare(sql) {
      const bound = (...args) => ({
        first: async () => first(sql, args),
        all: async () => ({ results: all(sql, args) }),
        run: async () => run(sql, args)
      });
      return { bind: bound, first: async () => first(sql, []), all: async () => ({ results: all(sql, []) }), run: async () => run(sql, []) };
    }
  };
}

function first(sql, args) {
  if (sql.includes("SELECT COUNT(*)")) return { n: [...dbRows.values()].filter(r => r.client_hash === args[0] && r.created_at > args[1]).length };
  if (sql.includes("SELECT state, runner_claim")) {
    const r = dbRows.get(args[0]);
    return r ? { state: r.state, runner_claim: r.runner_claim } : null;
  }
  if (sql.includes("SELECT * FROM jobs")) return dbRows.get(args[0]) || null;
  return null;
}

function all(sql, args) {
  if (sql.includes("SELECT id FROM jobs WHERE expires_at")) {
    return [...dbRows.values()].filter(r => r.expires_at < args[0]).map(r => ({ id: r.id }));
  }
  return [];
}

function run(sql, args) {
  const changed = n => ({ meta: { changes: n } });
  // The same-run failure update binds the old claim as its final argument.
  const id = sql.includes("state='failed'") && sql.includes("runner_claim=?") && args.length === 3
    ? args[1]
    : args[args.length - 1];
  if (sql.startsWith("INSERT INTO jobs")) {
    const [rowId, ownerHash, clientHash, createdAt, expiresAt, uploadsJson] = args;
    dbRows.set(rowId, {
      id: rowId, owner_hash: ownerHash, client_hash: clientHash, state: "uploading",
      stage: "uploading", progress: 0, created_at: createdAt, expires_at: expiresAt,
      uploads_json: uploadsJson, error: null, app_info_json: null, runner_claim: null
    });
    return changed(1);
  }
  const r = dbRows.get(id);
  if (sql.includes("state='queued'") && sql.includes("state='uploading'")) {
    if (!r || r.state !== "uploading") return changed(0);
    r.state = "queued";
    return changed(1);
  }
  if (sql.includes("WHERE id=? AND state='queued'") && sql.includes("state='failed'")) {
    const target = dbRows.get(args[args.length - 1]);
    if (!target || target.state !== "queued") return changed(0);
    target.state = "failed"; target.error = args[0]; target.app_info_json = null;
    target.runner_claim = null; target.progress = 0;
    return changed(1);
  }
  if (sql.includes("WHERE id=? AND state='running' AND runner_claim=?") && sql.includes("state='failed'") && args.length === 3) {
    const target = dbRows.get(args[1]);
    if (!target || target.state !== "running" || target.runner_claim !== args[2]) return changed(0);
    target.state = "failed"; target.error = args[0]; target.app_info_json = null;
    target.runner_claim = null; target.progress = 0;
    return changed(1);
  }
  if (sql.includes("state='failed'") && sql.includes("error=?")) {
    if (!r) return changed(0);
    r.state = "failed"; r.error = args[0];
    return changed(1);
  }
  if (sql.includes("state='running', stage='downloading'") && sql.includes("runner_claim=?")) {
    if (!r || r.state !== "queued") return changed(0);
    r.state = "running"; r.runner_claim = args[0]; r.stage = "downloading"; r.progress = 25;
    return changed(1);
  }
  if (sql.includes("SET stage=?, progress=?") && sql.includes("runner_claim=?")) {
    const target = dbRows.get(args[2]);
    if (!target || target.state !== "running" || target.runner_claim !== args[3]) return changed(0);
    target.stage = args[0]; target.progress = args[1];
    return changed(1);
  }
  if (sql.includes("app_info_json=?, runner_claim=NULL")) {
    const [state, , error, info, jobId, runner] = args;
    const target = dbRows.get(jobId);
    if (!target || target.state !== "running" || target.runner_claim !== runner) return changed(0);
    target.state = state; target.error = error; target.app_info_json = info; target.runner_claim = null;
    return changed(1);
  }
  if (sql.startsWith("DELETE FROM jobs")) return changed(dbRows.delete(id) ? 1 : 0);
  return changed(0);
}

function seed(key, size) {
  objects.set(key, { bytes: new Uint8Array(size), size });
}

function request(path, { method = "GET", body, headers = {} } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { Origin: ORIGIN, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function createJob(input = { files }) {
  const res = await worker.fetch(request("/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
    body: input
  }), env);
  assert.equal(res.status, 201);
  const data = await res.json();
  for (const [slot, item] of Object.entries(data.uploads)) {
    if (item.source === "upload") seed(item.key, item.size);
  }
  return data;
}

async function completeJob(data, password = "correct horse", settings = { bundle_id: "com.test.app" }) {
  return worker.fetch(request(`/v1/jobs/${data.job_id}/complete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.owner_token}`, "Content-Type": "application/json" },
    body: { p12_password: password, settings }
  }), env);
}

beforeEach(() => {
  env = makeEnv();
  env.DB = makeDb();
  objects = new Map();
  dbRows = new Map();
  dispatchBody = null;
  realSend = S3Client.prototype.send;
  S3Client.prototype.send = async function (command) {
    const input = command.input;
    const name = command.constructor.name;
    if (name === "PutObjectCommand") {
      const size = input.Body instanceof Uint8Array ? input.Body.length : Buffer.byteLength(String(input.Body ?? ""));
      objects.set(input.Key, { bytes: input.Body, size });
      return {};
    }
    if (name === "HeadObjectCommand") {
      const object = objects.get(input.Key);
      if (!object) throw new Error("NotFound");
      return { ContentLength: object.size };
    }
    if (name === "GetObjectCommand") {
      const object = objects.get(input.Key);
      if (!object) throw new Error("NotFound");
      return { Body: { transformToByteArray: async () => object.bytes } };
    }
    if (name === "ListObjectsV2Command") {
      return { Contents: [...objects.keys()].filter(k => k.startsWith(input.Prefix)).map(Key => ({ Key })) };
    }
    if (name === "DeleteObjectCommand") {
      objects.delete(input.Key);
      return {};
    }
    throw new Error(`Unexpected S3 command ${name}`);
  };
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    if (target.includes("/access_tokens")) return new Response(JSON.stringify({ token: "app-token" }), { status: 200 });
    if (target.includes("/dispatches")) dispatchBody = JSON.parse(options.body);
    return new Response(null, { status: 204 });
  };
});

after(() => {
  S3Client.prototype.send = realSend;
});

test("URLs are validated and remote file slots are accepted", () => {
  assert.equal(safeSourceUrl("https://example.com/app.ipa"), "https://example.com/app.ipa");
  assert.equal(safeSourceUrl("http://example.com/app.ipa"), null);
  assert.equal(safeSourceUrl("https://127.0.0.1/app.ipa"), null);
  assert.equal(safeSourceUrl("https://user:pass@example.com/app.ipa"), null);
  assert.equal(validateFiles(files), files);
  assert.equal(validateFiles([...files, { slot: "tweak_0", size: 1024 }]).length, 4);
  assert.equal(validateFiles([...files, { slot: "ipa", size: 10 }]), null);
  assert.equal(validateFiles(files.map(f => f.slot === "ipa" ? { slot: "ipa", size: LIMITS.ipa + 1 } : f)), null);
  assert.equal(validateFiles(files.map(f => f.slot === "ipa" ? { slot: "ipa", size: 1.5 } : f)), null);
  assert.equal(validateFiles([files[0], files[1], { slot: "toString", size: 1 }]), null);
});

test("settings, app info, XML and runner identity are sanitized", () => {
  assert.deepEqual(sanitizeSettings({ bundle_id: " com.test.app ", bundle_name: "A\u0000B", other: "x" }), { bundle_id: "com.test.app", tweaks_count: 0 });
  assert.deepEqual(sanitizeAppInfo({ bundle_id: "com.test.app", bad: 7 }), { bundle_id: "com.test.app" });
  assert.equal(xmlEscape('A & B <C> "D"'), "A &amp; B &lt;C&gt; &quot;D&quot;");
  assert.equal(runnerIdentity(IDENTITY), "suleyman13900/signhub:42:1");
});

test("origin mismatch and unconfigured workers are rejected generically", async () => {
  const badOrigin = await worker.fetch(request("/v1/jobs", {
    method: "POST", headers: { Origin: "https://evil.test" }, body: { files }
  }), env);
  assert.equal(badOrigin.status, 403);

  const unconfigured = { ...env, ALLOWED_ORIGIN: "https://YOUR-SECURE-SITE.example" };
  const unconfiguredRequest = new Request(`${ORIGIN}/v1/jobs`, {
    method: "POST",
    headers: { Origin: unconfigured.ALLOWED_ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ files })
  });
  const res = await worker.fetch(unconfiguredRequest, unconfigured);
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /Service is not configured/);
});

test("a job owner can check status but a different token cannot", async () => {
  const data = await createJob();
  const denied = await worker.fetch(request(`/v1/jobs/${data.job_id}/status`, {
    headers: { Authorization: "Bearer wrong" }
  }), env);
  assert.equal(denied.status, 404);

  const ok = await worker.fetch(request(`/v1/jobs/${data.job_id}/status`, {
    headers: { Authorization: `Bearer ${data.owner_token}` }
  }), env);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).state, "uploading");
});

test("completion rejects a size mismatch and accepts a verified upload", async () => {
  const data = await createJob();
  seed(data.uploads.ipa.key, 10);
  const mismatch = await completeJob(data);
  assert.equal(mismatch.status, 400);
  assert.match((await mismatch.json()).error, /size does not match/i);
  seed(data.uploads.ipa.key, data.uploads.ipa.size);

  const ok = await completeJob(data);
  assert.equal(ok.status, 202);
  assert.equal((await ok.json()).state, "queued");
  assert.equal(dispatchBody.ref, "main");
  assert.equal(dispatchBody.inputs.job_id, data.job_id);
});

test("URL inputs skip presigned uploads and remain on the runner", async () => {
  const data = await createJob({ files: [
    { slot: "ipa", source: "url", url: "https://example.com/app.ipa" },
    files[1], files[2]
  ] });
  assert.equal(data.uploads.ipa.source, "url");
  assert.equal(data.uploads.ipa.url, "https://example.com/app.ipa");
  assert.equal(data.uploads.p12.source, "upload");
  assert.equal((await completeJob(data)).status, 202);
});

test("only three jobs per client hash are allowed in an hour", async () => {
  await createJob();
  await createJob();
  await createJob();
  const limited = await worker.fetch(request("/v1/jobs", {
    method: "POST", headers: { "CF-Connecting-IP": "1.2.3.4" }, body: { files }
  }), env);
  assert.equal(limited.status, 429);
});

test("claim binds the job to one run and progress/finish require that run", async () => {
  const data = await createJob();
  assert.equal((await completeJob(data)).status, 202);

  const claim = await claimJob(request("/internal/claim", { method: "POST", body: { job_id: data.job_id } }), env, IDENTITY);
  assert.equal(claim.status, 200);
  const details = await claim.json();
  assert.equal(details.password, "correct horse");
  assert.equal(details.settings.bundle_id, "com.test.app");

  await assert.rejects(
    () => reportProgress(request("/internal/progress", { method: "POST", body: { job_id: data.job_id, stage: "signing", progress: 70 } }), env, { ...IDENTITY, run_id: "99" }),
    /Job unavailable/
  );
  const progress = await reportProgress(request("/internal/progress", { method: "POST", body: { job_id: data.job_id, stage: "signing", progress: 70 } }), env, IDENTITY);
  assert.equal(progress.status, 200);
  assert.equal(dbRows.get(data.job_id).progress, 70);

  await assert.rejects(
    () => finishJob(request("/internal/finish", {
      method: "POST", body: { job_id: data.job_id, state: "done", app_info: {} }
    }), env, { ...IDENTITY, run_id: "99" }),
    /Job unavailable/
  );

  const noResult = await finishJob(request("/internal/finish", {
    method: "POST", body: { job_id: data.job_id, state: "done", app_info: {} }
  }), env, IDENTITY);
  assert.equal(noResult.status, 200);
  assert.equal(dbRows.get(data.job_id).state, "failed");

  dbRows.get(data.job_id).state = "running";
  dbRows.get(data.job_id).runner_claim = runnerIdentity(IDENTITY);
  seed(`jobs/${data.job_id}/signed.ipa`, 256);
  const done = await finishJob(request("/internal/finish", {
    method: "POST",
    body: { job_id: data.job_id, state: "done", app_info: { bundle_name: "A & B <C>" } }
  }), env, IDENTITY);
  assert.equal(done.status, 200);
  assert.equal(dbRows.get(data.job_id).state, "done");
});

test("a runner can fail a queued job when it could not claim", async () => {
  const data = await createJob();
  assert.equal((await completeJob(data)).status, 202);
  assert.equal(dbRows.get(data.job_id).state, "queued");

  const res = await finishJob(request("/internal/finish", {
    method: "POST",
    body: { job_id: data.job_id, state: "failed", error: "The claim request failed." }
  }), env, IDENTITY);
  assert.equal(res.status, 200);
  assert.equal(dbRows.get(data.job_id).state, "failed");
  assert.equal(dbRows.get(data.job_id).error, "The claim request failed.");
  assert.equal(dbRows.get(data.job_id).runner_claim, null);
});

test("a later attempt of the same run can fail a job claimed by an earlier attempt", async () => {
  const data = await createJob();
  assert.equal((await completeJob(data)).status, 202);
  const claim = await claimJob(request("/internal/claim", {
    method: "POST", body: { job_id: data.job_id }
  }), env, IDENTITY);
  assert.equal(claim.status, 200);
  assert.equal(dbRows.get(data.job_id).state, "running");

  const rerun = await finishJob(request("/internal/finish", {
    method: "POST",
    body: { job_id: data.job_id, state: "failed", error: "Rerun failed." }
  }), env, { ...IDENTITY, run_attempt: "2" });
  assert.equal(rerun.status, 200);
  assert.equal(dbRows.get(data.job_id).state, "failed");
  assert.equal(dbRows.get(data.job_id).error, "Rerun failed.");
});

test("manifest requires the owner token and escapes app metadata", async () => {
  const data = await createJob();
  const row = dbRows.get(data.job_id);
  row.state = "done";
  row.app_info_json = JSON.stringify({ bundle_id: "com.test.app", bundle_version: "1.0", bundle_name: "A & B <C>" });
  seed(`jobs/${data.job_id}/signed.ipa`, 256);

  const denied = await worker.fetch(request(`/v1/jobs/${data.job_id}/manifest?token=wrong`), env);
  assert.equal(denied.status, 404);

  const ok = await worker.fetch(request(`/v1/jobs/${data.job_id}/manifest?token=${encodeURIComponent(data.owner_token)}`), env);
  assert.equal(ok.status, 200);
  const text = await ok.text();
  assert.match(text, /com\.test\.app/);
  assert.match(text, /A &amp; B &lt;C&gt;/);
  assert.match(text, /<key>kind<\/key><string>software-package<\/string>/);
});
