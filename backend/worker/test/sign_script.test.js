import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../tools/sign_ipa.sh", import.meta.url));
const has = command => spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;
const available = has("bash") && has("openssl") && has("jq") && spawnSync("openssl", ["version"], { stdio: "ignore" }).status === 0;
const dir = mkdtempSync(join(tmpdir(), "signhub-sign-"));
const work = join(dir, "work");
const claim = join(dir, "claim.json");
const errorFile = join(dir, "error.txt");
const zsign = join(dir, "fake-zsign.sh");

after(() => rmSync(dir, { recursive: true, force: true }));

function prepare() {
  const key = join(dir, "key.pem"), cert = join(dir, "cert.pem"), p12 = join(work, "p12");
  spawnSync("mkdir", ["-p", work]);
  const req = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key,
    "-out", cert, "-days", "1", "-subj", "/CN=SignHub Test"], { stdio: "ignore" });
  assert.equal(req.status, 0, "could not generate test certificate");
  const exportP12 = spawnSync("openssl", ["pkcs12", "-export", "-inkey", key, "-in", cert,
    "-out", p12, "-passout", "pass:test-pass", "-name", "SignHub Test"], { stdio: "ignore" });
  assert.equal(exportP12.status, 0, "could not generate test P12");
  writeFileSync(join(work, "ipa"), "fake ipa");
  writeFileSync(join(work, "profile"), "fake profile");
  writeFileSync(zsign, `#!/usr/bin/env bash
set -euo pipefail
out=""
while ((\$#)); do
  if [[ "\$1" == "-o" ]]; then out="\$2"; shift 2; else shift; fi
done
printf 'signed' > "\$out"
`);
  chmodSync(zsign, 0o755);
  writeFileSync(claim, JSON.stringify({ password: "test-pass", settings: {} }));
}

function run() {
  return spawnSync("bash", [SCRIPT, claim, work, zsign, errorFile], { encoding: "utf8" });
}

test("sign_ipa.sh converts a valid P12 and calls zsign", { skip: !available }, () => {
  prepare();
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(errorFile, "utf8"), "");
  assert.ok(existsSync(join(work, "signed.ipa")));
});

test("sign_ipa.sh reports a bad P12 password", { skip: !available }, () => {
  prepare();
  writeFileSync(claim, JSON.stringify({ password: "wrong-pass", settings: {} }));
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(readFileSync(errorFile, "utf8"), /P12 password is incorrect/);
});
