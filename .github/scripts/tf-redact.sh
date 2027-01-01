#!/usr/bin/env bash
# Hides what the Oracle stack's plans print but this public repo shouldn't show: Oracle
# IDs, and single addresses, because the Bastion's allowlist is the owner's home IP (#673).
# Usage: <command> | tf-redact.sh
exec sed -uE 's/ocid1\.[A-Za-z0-9._-]+/<ocid>/g; s#([0-9]{1,3}\.){3}[0-9]{1,3}/32#<ip>/32#g'
