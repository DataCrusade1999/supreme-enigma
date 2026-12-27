#!/usr/bin/env bash
# Sign a VM's Roles Anywhere certificate with the offline CA.
# Usage: sign-vm-cert.sh <ca.key> <ca.pem> <csr.pem> <out cert.pem> <name>
# <name> is whose certificate this is: vpn-vm, or cms-dev, cms-stage or cms-prod for one
# Strapi instance (#803). Each AWS role trusts one name, so a CSR whose subject is not
# exactly CN=<name> is refused. Writes <out> only on success.
set -euo pipefail
umask 077
# Stops Git Bash on Windows rewriting "/CN=..." into a Windows path.
export MSYS_NO_PATHCONV=1

if [ $# -ne 5 ]; then
  echo "usage: $0 <ca.key> <ca.pem> <csr.pem> <out cert.pem> <name>" >&2
  exit 2
fi

name="$5"
case "$name" in
  vpn-vm | cms-dev | cms-stage | cms-prod) ;;
  *) echo "refusing: '$name' is not one of vpn-vm, cms-dev, cms-stage, cms-prod" >&2; exit 1 ;;
esac

# Native openssl on Windows cannot read Git Bash's /tmp-style paths when path
# conversion is off, so hand it Windows-form paths there. A no-op elsewhere.
native() { cygpath -m "$1" 2>/dev/null || printf '%s\n' "$1"; }

ca_key="$(native "$1")"
ca_pem="$(native "$2")"
csr="$(native "$3")"
out="$4"

for f in "$ca_key" "$ca_pem" "$csr"; do
  [ -f "$f" ] || { echo "no such file: $f" >&2; exit 1; }
done

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
tmpn="$(native "$tmp")"

# The CSR must be signed by the key it carries.
openssl req -in "$csr" -noout -verify >/dev/null 2>&1 || { echo "refusing: CSR signature does not verify" >&2; exit 1; }

# One RDN, CN, exactly the name. -nameopt RFC2253 prints "CN=<name>" on every
# OpenSSL version; a second attribute or a longer name changes the string.
subject="$(openssl req -in "$csr" -noout -subject -nameopt RFC2253 | sed 's/^subject= *//' | tr -d '\r')"
if [ "$subject" != "CN=$name" ]; then
  echo "refusing: CSR subject is '$subject', not 'CN=$name'" >&2
  exit 1
fi

cat > "$tmp/ext.cnf" <<EXT
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=clientAuth
EXT

openssl x509 -req -in "$csr" -CA "$ca_pem" -CAkey "$ca_key" \
  -days 365 -sha256 -extfile "$tmpn/ext.cnf" \
  -set_serial "0x$(openssl rand -hex 16)" \
  -out "$tmpn/cert.pem" >/dev/null 2>&1 || { echo "signing failed" >&2; exit 1; }

mv "$tmp/cert.pem" "$out"
chmod 644 "$out" 2>/dev/null || true
echo "Wrote $out (valid 365 days)."
