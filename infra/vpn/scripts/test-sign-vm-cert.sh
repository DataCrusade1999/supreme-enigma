#!/usr/bin/env bash
# Test for sign-vm-cert.sh. Makes a throwaway CA in a temp directory; no key is
# written under the repo.
set -uo pipefail
# Stops Git Bash on Windows rewriting "/CN=..." into a Windows path.
export MSYS_NO_PATHCONV=1

here="$(cd "$(dirname "$0")" && pwd)"
sign="$here/sign-vm-cert.sh"
dir="$(mktemp -d)"
# Native openssl on Windows cannot read Git Bash's /tmp paths when path conversion is off.
dir="$(cygpath -m "$dir" 2>/dev/null || echo "$dir")"
trap 'rm -rf "$dir"' EXIT

fail() { echo "FAIL: $1" >&2; exit 1; }

bash "$here/make-ca.sh" "$dir/ca" >/dev/null || fail "make-ca.sh exits 0"
ca_key="$dir/ca/ca.key"
ca_pem="$dir/ca/ca.pem"

csr() { # csr <subject> <out>
  openssl ecparam -name prime256v1 -genkey -noout -out "$dir/k.pem"
  openssl req -new -key "$dir/k.pem" -subj "$1" -out "$2"
}

# A CSR for CN=vpn-vm is signed.
csr "/CN=vpn-vm" "$dir/good.csr"
out="$dir/good.pem"
bash "$sign" "$ca_key" "$ca_pem" "$dir/good.csr" "$out" vpn-vm >/dev/null 2>&1 || fail "CN=vpn-vm is signed"
[ -s "$out" ] || fail "cert written for CN=vpn-vm"
openssl verify -CAfile "$ca_pem" "$out" >/dev/null 2>&1 || fail "cert verifies against the CA"

text="$(openssl x509 -in "$out" -noout -text)"
grep -q "TLS Web Client Authentication" <<<"$text" || fail "extendedKeyUsage is clientAuth"
grep -q "Digital Signature" <<<"$text" || fail "keyUsage has Digital Signature"
grep -q "CA:FALSE" <<<"$text" || fail "basicConstraints is CA:FALSE"
grep -qE "Subject: CN ?= ?vpn-vm$" <<<"$text" || fail "subject is CN=vpn-vm"

# -checkend exits 0 when the certificate is still valid that many seconds from now.
openssl x509 -in "$out" -noout -checkend $((364 * 86400)) >/dev/null || fail "cert is valid for at least 364 days"
openssl x509 -in "$out" -noout -checkend $((366 * 86400)) >/dev/null && fail "cert expires within 366 days"

# Anything but exactly CN=vpn-vm is refused with exit 1 and no output file.
for subj in "/CN=evil" "/CN=vpn-vm2" "/CN=vpn-vm/O=x" "/O=x/CN=vpn-vm" "/CN=vpn-vm/CN=vpn-vm"; do
  csr "$subj" "$dir/bad.csr"
  rm -f "$dir/bad.pem"
  bash "$sign" "$ca_key" "$ca_pem" "$dir/bad.csr" "$dir/bad.pem" vpn-vm >/dev/null 2>&1
  rc=$?
  [ "$rc" = "1" ] || fail "subject $subj exits 1 (got $rc)"
  [ -e "$dir/bad.pem" ] && fail "subject $subj writes no output file"
done

# Each CMS instance's own name is signed, and only when the caller asks for that name.
for name in cms-dev cms-stage cms-prod; do
  csr "/CN=$name" "$dir/cms.csr"
  rm -f "$dir/cms.pem"
  bash "$sign" "$ca_key" "$ca_pem" "$dir/cms.csr" "$dir/cms.pem" "$name" >/dev/null 2>&1 || fail "CN=$name is signed"
  subject="$(openssl x509 -in "$dir/cms.pem" -noout -subject -nameopt RFC2253 | sed 's/^subject= *//' | tr -d '\r')"
  [ "$subject" = "CN=$name" ] || fail "subject is CN=$name (got $subject)"
done

# refused <CSR's CN> <name asked for>
refused() {
  csr "/CN=$1" "$dir/bad.csr"
  rm -f "$dir/bad.pem"
  bash "$sign" "$ca_key" "$ca_pem" "$dir/bad.csr" "$dir/bad.pem" "$2" >/dev/null 2>&1
  rc=$?
  [ "$rc" = "1" ] || fail "CSR $1 signed as '$2' exits 1 (got $rc)"
  [ ! -e "$dir/bad.pem" ] || fail "CSR $1 signed as '$2' writes no output file"
}
refused cms-dev cms-prod    # an instance asking for another's name
refused cms-prod vpn-vm
refused vpn-vm cms-prod
refused evil evil           # a name off the list, even when the CSR carries it
refused vpn-vm ""

# A CSR with a broken signature is refused. Flip a byte inside the signature
# (the last bytes of the DER) and re-encode.
csr "/CN=vpn-vm" "$dir/t.csr"
openssl req -in "$dir/t.csr" -outform DER -out "$dir/t.der"
size=$(wc -c < "$dir/t.der")
{ head -c $((size - 4)) "$dir/t.der"; printf '\x01\x02\x03\x04'; } > "$dir/t2.der"
openssl req -inform DER -in "$dir/t2.der" -out "$dir/tampered.csr" 2>/dev/null
if [ -s "$dir/tampered.csr" ]; then
  bash "$sign" "$ca_key" "$ca_pem" "$dir/tampered.csr" "$dir/tampered.pem" vpn-vm >/dev/null 2>&1 && fail "tampered CSR exits non-zero"
  [ -e "$dir/tampered.pem" ] && fail "tampered CSR writes no output file"
fi

# Wrong argument count is a usage error.
bash "$sign" >/dev/null 2>&1 && fail "no arguments exits non-zero"

echo ok
