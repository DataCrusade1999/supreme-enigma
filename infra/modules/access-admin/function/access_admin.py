"""Manages an account's users and grants for the Access page (#493).

The site's AWS role can call this function and nothing else that changes a user or a
grant. Every call carries the caller's Cognito ID token, and Verified Permissions decides
whether that person may manage access: it checks the token's signature, expiry, pool and
client, then the same Cedar policies that gate the page. So code running in a preview
deployment can change nothing without an owner's token.
"""

import json
import os
import time

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import BotoCoreError, ClientError

POOL = os.environ["USER_POOL_ID"]
STORE = os.environ["POLICY_STORE_ID"]

cognito = boto3.client("cognito-idp")
verified_permissions = boto3.client("verifiedpermissions")
table = boto3.resource("dynamodb").Table(os.environ["GRANTS_TABLE"])

# A row that records the user was sent the welcome email. It has the same key shape as a
# grant, no ttl, and is never listed as one.
WELCOMED = "_welcomed"
# DynamoDB's TTL deletes a row this long after the grant expires, which keeps a month of
# history for the Access page.
GRANT_TTL_S = 30 * 24 * 60 * 60


class Refused(Exception):
    def __init__(self, message, status):
        super().__init__(message)
        self.status = status


def authorize(token):
    """The caller's entity ID, "<pool>|<sub>", or Refused."""
    try:
        out = verified_permissions.is_authorized_with_token(
            policyStoreId=STORE,
            identityToken=token,
            action={"actionType": "Site::Action", "actionId": "access:manage"},
            resource={"entityType": "Site::Tool", "entityId": "access-admin"},
            context={"contextMap": {"now": {"long": int(time.time())}}},
        )
    except ClientError as err:
        # A token that is malformed, expired, or from another pool or client.
        # Logged, because a broken request to Verified Permissions gets the same answer.
        if err.response["Error"]["Code"] == "ValidationException":
            print(f"token not accepted: {err}")
            raise Refused("not allowed", 403) from err
        raise
    if out["decision"] != "ALLOW":
        raise Refused("not allowed", 403)
    return out["principal"]["entityId"]


def status_of(groups):
    if "owner" in groups:
        return "owner"
    return "member" if "friends" in groups else "pending"


def describe(raw):
    attributes = {a["Name"]: a.get("Value", "") for a in raw.get("Attributes", [])}
    out = cognito.admin_list_groups_for_user(UserPoolId=POOL, Username=raw["Username"])
    return {
        "sub": attributes.get("sub", ""),
        "username": raw["Username"],
        "email": attributes.get("email", ""),
        "createdAt": raw["UserCreateDate"].isoformat() if raw.get("UserCreateDate") else "",
        "groups": [g["GroupName"] for g in out.get("Groups", [])],
    }


def require(sub, expected):
    """The user, looked up by sub as the grants table is; the admin API wants the
    username, which for a Google user is "Google_<id>"."""
    found = cognito.list_users(UserPoolId=POOL, Filter='sub = "%s"' % sub.replace('"', ""), Limit=1)
    if not found.get("Users"):
        raise Refused("no such user", 404)
    user = describe(found["Users"][0])
    status = status_of(user["groups"])
    if status == "owner":
        raise Refused("the owner can't be changed here", 409)
    if status != expected:
        raise Refused(f"expected a {expected} user, found a {status} one", 409)
    return user


def rows(sub):
    items = table.query(KeyConditionExpression=Key("sub").eq(sub), ConsistentRead=True)["Items"]
    return [plain(i) for i in items]


def plain(item):
    # DynamoDB returns numbers as Decimal, which JSON can't write. All of ours are whole.
    return {k: v if isinstance(v, str) else int(v) for k, v in item.items()}


def rows_or_none(sub):
    """For the reads that only choose which email to send: a failed one must not block
    the change."""
    try:
        return rows(sub)
    except (BotoCoreError, ClientError) as err:
        print(f"reading grants failed: {err}")
        return None


def grants_in(items):
    return None if items is None else [i for i in items if i["action"] != WELCOMED]


def list_users():
    users = []
    for page in cognito.get_paginator("list_users").paginate(UserPoolId=POOL):
        for raw in page["Users"]:
            user = describe(raw)
            status = status_of(user["groups"])
            grants = grants_in(rows(user["sub"])) if status == "member" else []
            users.append({**user, "status": status, "grants": grants})
    return {"users": users}


def approve(sub):
    user = require(sub, "pending")
    cognito.admin_add_user_to_group(UserPoolId=POOL, Username=user["username"], GroupName="friends")
    return {"user": user}


def dismiss(sub):
    user = require(sub, "pending")
    cognito.admin_delete_user(UserPoolId=POOL, Username=user["username"])
    return {"user": user}


def remove(sub):
    user = require(sub, "member")
    before = grants_in(rows_or_none(sub))
    # The grants go first. If a later step fails the person is still a member, so Remove
    # can be tried again, and no grant is left to come back if they are approved later.
    for row in rows(sub):
        table.delete_item(Key={"sub": sub, "action": row["action"]})
    # Before leaving the group, so that this one can be retried too. It revokes their
    # refresh tokens: access ends when the current ID token expires.
    cognito.admin_user_global_sign_out(UserPoolId=POOL, Username=user["username"])
    cognito.admin_remove_user_from_group(UserPoolId=POOL, Username=user["username"], GroupName="friends")
    return {"user": user, "before": before}


def grant(sub, action, expiresAt, grantedAt, limit=None, note=None):
    user = require(sub, "member")
    before = rows_or_none(sub)
    row = {"sub": sub, "action": action, "email": user["email"], "expiresAt": expiresAt, "grantedAt": grantedAt}
    if limit is not None:
        row |= {"limit": limit, "used": 0}
    if note:
        row["note"] = note
    table.put_item(Item={**row, "ttl": expiresAt + GRANT_TTL_S})
    # Unknown counts as welcomed: an update email is right for both.
    welcomed = before is None or any(r["action"] == WELCOMED for r in before)
    return {"user": user, "grant": row, "before": grants_in(before), "welcomed": welcomed}


def revoke(sub, action):
    user = require(sub, "member")
    before = grants_in(rows_or_none(sub))
    table.delete_item(Key={"sub": sub, "action": action})
    return {"user": user, "before": before}


def mark_welcomed(sub):
    require(sub, "member")
    table.put_item(Item={"sub": sub, "action": WELCOMED, "at": int(time.time())})
    return {}


OPERATIONS = {
    "list": list_users,
    "approve": approve,
    "dismiss": dismiss,
    "remove": remove,
    "grant": grant,
    "revoke": revoke,
    "markWelcomed": mark_welcomed,
}


def handler(event, _context):
    op, args = event["op"], event.get("input", {})
    entry = {"event": "access-admin", "op": op, "sub": args.get("sub")}
    try:
        entry["by"] = authorize(event["token"])
        result = OPERATIONS[op](**args)
        print(json.dumps(entry))
        return result
    except Refused as err:
        print(json.dumps({**entry, "refused": str(err)}))
        return {"error": str(err), "status": err.status}
