#!/usr/bin/env bash
# Sign an IPA with zsign using a temporary PEM conversion of the P12.
# The conversion avoids PKCS#12 provider differences between the certificate
# export and the OpenSSL build used by zsign on the macOS runner.
set -euo pipefail

CLAIM=${1:?usage: sign_ipa.sh CLAIM WORK ZSIGN ERROR_FILE}
WORK=${2:?usage: sign_ipa.sh CLAIM WORK ZSIGN ERROR_FILE}
ZSIGN=${3:?usage: sign_ipa.sh CLAIM WORK ZSIGN ERROR_FILE}
ERROR_FILE=${4:?usage: sign_ipa.sh CLAIM WORK ZSIGN ERROR_FILE}

: > "$ERROR_FILE"
fail() {
  printf '%s' "$1" > "$ERROR_FILE"
  printf '%s\n' "$1" >&2
  exit 1
}

P12_UNLOCK_ERROR='The P12 password is incorrect or the file is not a valid P12 certificate.'
P12_READ_ERROR='The P12 certificate could not be read. Export a .p12 that includes its private key.'
IPA_ERROR='The IPA file is invalid or not a real IPA archive.'
PROFILE_ERROR='The provisioning profile could not be used. Check that it matches the certificate and app.'
UNKNOWN_ERROR='Signing failed on the runner. Check the workflow log for details.'

PASSWORD=$(jq -er '.password | select(type == "string" and length > 0)' "$CLAIM") || fail "$P12_UNLOCK_ERROR"
export P12_PASSWORD="$PASSWORD"

IPA="$WORK/ipa"
P12="$WORK/p12"
PROFILE="$WORK/profile"
OUT="$WORK/signed.ipa"
KEY="$WORK/key.pem"
CERT="$WORK/cert.pem"
P12_LOG="$WORK/p12.log"
SIGN_LOG="$WORK/zsign.log"
chmod 600 "$P12" "$PROFILE" "$IPA"

OPENSSL_PREFIX=$(brew --prefix openssl 2>/dev/null || true)
OPENSSL_BIN="${OPENSSL_PREFIX:+$OPENSSL_PREFIX/bin/}openssl"
if [[ ! -x "$OPENSSL_BIN" ]]; then
  OPENSSL_BIN=$(command -v openssl || true)
fi
[[ -n "$OPENSSL_BIN" && -x "$OPENSSL_BIN" ]] || fail 'OpenSSL is unavailable on the runner.'

LEGACY_ARGS=()
if "$OPENSSL_BIN" pkcs12 -help 2>&1 | grep -q -- '-legacy'; then
  LEGACY_ARGS=(-legacy)
fi

if ! "$OPENSSL_BIN" pkcs12 "${LEGACY_ARGS[@]}" -in "$P12" -passin env:P12_PASSWORD -nocerts -nodes -out "$KEY" 2>"$P12_LOG"; then
  if grep -qiE 'mac verify failure|invalid password|bad decrypt|decrypt error' "$P12_LOG"; then
    fail "$P12_UNLOCK_ERROR"
  fi
  fail "$P12_READ_ERROR"
fi
if ! "$OPENSSL_BIN" pkcs12 "${LEGACY_ARGS[@]}" -in "$P12" -passin env:P12_PASSWORD -clcerts -nokeys -out "$CERT" 2>>"$P12_LOG"; then
  fail "$P12_READ_ERROR"
fi
unset P12_PASSWORD
chmod 600 "$KEY" "$CERT"
test -s "$KEY" && test -s "$CERT" || fail "$P12_READ_ERROR"
echo 'P12 converted to temporary PEM files for zsign.'

ARGS=(-k "$KEY" -c "$CERT" -m "$PROFILE" -o "$OUT")
BUNDLE_ID=$(jq -r '.settings.bundle_id // empty' "$CLAIM")
APP_NAME=$(jq -r '.settings.bundle_name // empty' "$CLAIM")
VERSION=$(jq -r '.settings.bundle_version // empty' "$CLAIM")
[[ -n "$BUNDLE_ID" ]] && ARGS+=(-b "$BUNDLE_ID")
[[ -n "$APP_NAME" ]] && ARGS+=(-n "$APP_NAME")
[[ -n "$VERSION" ]] && ARGS+=(-r "$VERSION")

set +e
"$ZSIGN" "${ARGS[@]}" "$IPA" 2>&1 | tee "$SIGN_LOG"
SIGN_RC=${PIPESTATUS[0]}
set -e

if (( SIGN_RC != 0 )) || ! test -s "$OUT"; then
  if grep -qiE 'invalid mach-o|invalid zip|not a zip|bad zip' "$SIGN_LOG"; then
    fail "$IPA_ERROR"
  fi
  if grep -qiE 'mobileprovision|provisioning profile|entitlement|teamid|certificate' "$SIGN_LOG"; then
    fail "$PROFILE_ERROR"
  fi
  fail "$UNKNOWN_ERROR"
fi
