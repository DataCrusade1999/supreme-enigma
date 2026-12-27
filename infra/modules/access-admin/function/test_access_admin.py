import json
import os
from datetime import datetime, timezone
from decimal import Decimal

import pytest
from botocore.exceptions import ClientError, ReadTimeoutError

os.environ.update(
    AWS_DEFAULT_REGION="us-east-1",
    AWS_ACCESS_KEY_ID="test",
    AWS_SECRET_ACCESS_KEY="test",
    USER_POOL_ID="us-east-1_pool",
    POLICY_STORE_ID="store",
    GRANTS_TABLE="grants",
)

import access_admin  # noqa: E402

CREATED = datetime(2026, 10, 1, tzinfo=timezone.utc)


def aws_error(code):
    return ClientError({"Error": {"Code": code, "Message": code}}, "Operation")


class FakeCognito:
    def __init__(self, groups):
        self.groups = groups  # sub -> its groups
        self.changes = []

    def _raw(self, sub):
        attributes = [{"Name": "sub", "Value": sub}, {"Name": "email", "Value": f"{sub}@example.com"}]
        return {"Username": f"Google_{sub}", "UserCreateDate": CREATED, "Attributes": attributes}

    def list_users(self, UserPoolId, Filter, Limit):
        return {"Users": [self._raw(s) for s in self.groups if Filter == f'sub = "{s}"'][:Limit]}

    def get_paginator(self, name):
        assert name == "list_users"
        return self

    def paginate(self, UserPoolId):
        return [{"Users": [self._raw(s)]} for s in self.groups]

    def admin_list_groups_for_user(self, UserPoolId, Username):
        return {"Groups": [{"GroupName": g} for g in self.groups[Username.removeprefix("Google_")]]}

    def __getattr__(self, name):
        def change(UserPoolId, Username, **rest):
            assert UserPoolId == "us-east-1_pool"
            self.changes.append((name, Username, *rest.values()))
        return change


class FakeTable:
    def __init__(self, items=()):
        self.items = {(i["sub"], i["action"]): i for i in items}
        self.read_errors = []

    def query(self, KeyConditionExpression, ConsistentRead):
        assert ConsistentRead
        if self.read_errors:
            raise self.read_errors.pop(0)
        sub = KeyConditionExpression.get_expression()["values"][1]
        return {"Items": [i for i in self.items.values() if i["sub"] == sub]}

    def put_item(self, Item):
        self.items[(Item["sub"], Item["action"])] = Item

    def delete_item(self, Key):
        self.items.pop((Key["sub"], Key["action"]), None)


class FakePermissions:
    def __init__(self):
        self.answer = "ALLOW"
        self.request = None

    def is_authorized_with_token(self, **request):
        self.request = request
        if isinstance(self.answer, Exception):
            raise self.answer
        return {"decision": self.answer, "principal": {"entityType": "Site::User", "entityId": "us-east-1_pool|o"}}


ROW = {"sub": "f", "action": "newsdesk:ask", "email": "f@example.com", "limit": Decimal(20), "used": Decimal(3),
       "expiresAt": Decimal(2000), "grantedAt": Decimal(1000), "ttl": Decimal(9999)}
MARKER = {"sub": "f", "action": "_welcomed", "at": Decimal(5)}


@pytest.fixture
def aws(monkeypatch):
    class Aws:
        cognito = FakeCognito({"o": ["owner"], "f": ["friends", "us-east-1_pool_Google"], "p": ["us-east-1_pool_Google"]})
        table = FakeTable([ROW, MARKER])
        permissions = FakePermissions()

    monkeypatch.setattr(access_admin, "cognito", Aws.cognito)
    monkeypatch.setattr(access_admin, "table", Aws.table)
    monkeypatch.setattr(access_admin, "verified_permissions", Aws.permissions)
    return Aws


def call(op, **args):
    out = access_admin.handler({"token": "jwt", "op": op, "input": args}, None)
    json.dumps(out)  # what Lambda does with the answer
    return out


GRANT = {"action": "looper:process", "expiresAt": 5000, "grantedAt": 1000, "limit": 20}
CHANGES = [
    ("approve", {"sub": "p"}),
    ("dismiss", {"sub": "p"}),
    ("remove", {"sub": "f"}),
    ("grant", {"sub": "f", **GRANT}),
    ("revoke", {"sub": "f", "action": "newsdesk:ask"}),
    ("markWelcomed", {"sub": "f"}),
]


def test_asks_for_access_manage_with_the_callers_token(aws):
    call("list")
    request = aws.permissions.request
    assert request["policyStoreId"] == "store"
    assert request["identityToken"] == "jwt"
    assert request["action"] == {"actionType": "Site::Action", "actionId": "access:manage"}
    assert request["resource"] == {"entityType": "Site::Tool", "entityId": "access-admin"}


@pytest.mark.parametrize("answer", ["DENY", aws_error("ValidationException")])
@pytest.mark.parametrize("op, args", [("list", {}), *CHANGES])
def test_refuses_a_denied_or_invalid_token_and_changes_nothing(aws, answer, op, args):
    aws.permissions.answer = answer
    before = dict(aws.table.items)
    assert call(op, **args) == {"error": "not allowed", "status": 403}
    assert aws.cognito.changes == []
    assert aws.table.items == before


def test_an_outage_is_an_error_not_a_refusal_and_changes_nothing(aws):
    aws.permissions.answer = aws_error("ThrottlingException")
    with pytest.raises(ClientError):
        call("approve", sub="p")
    assert aws.cognito.changes == []


def test_a_call_without_a_token_fails(aws):
    with pytest.raises(KeyError):
        access_admin.handler({"op": "approve", "input": {"sub": "p"}}, None)
    assert aws.cognito.changes == []


@pytest.mark.parametrize("op, args", CHANGES)
def test_no_operation_changes_an_owner(aws, op, args):
    before = dict(aws.table.items)
    assert call(op, **{**args, "sub": "o"}) == {"error": "the owner can't be changed here", "status": 409}
    assert aws.cognito.changes == []
    assert aws.table.items == before


@pytest.mark.parametrize("op, args", CHANGES)
def test_refuses_a_user_in_the_wrong_state_and_an_unknown_one(aws, op, args):
    other = "f" if args["sub"] == "p" else "p"
    assert call(op, **{**args, "sub": other})["status"] == 409
    assert call(op, **{**args, "sub": "nobody"}) == {"error": "no such user", "status": 404}
    assert aws.cognito.changes == []


def test_list_returns_every_user_with_a_status_and_a_members_grants(aws):
    users = call("list")["users"]
    assert [(u["sub"], u["status"], [g["action"] for g in u["grants"]]) for u in users] == [
        ("o", "owner", []),
        ("f", "member", ["newsdesk:ask"]),
        ("p", "pending", []),
    ]
    assert users[1]["createdAt"] == "2026-10-01T00:00:00+00:00"
    assert users[1]["grants"][0]["used"] == 3


def test_approve_only_ever_adds_to_friends(aws):
    assert call("approve", sub="p")["user"]["email"] == "p@example.com"
    assert aws.cognito.changes == [("admin_add_user_to_group", "Google_p", "friends")]


def test_dismiss_deletes_the_user(aws):
    call("dismiss", sub="p")
    assert aws.cognito.changes == [("admin_delete_user", "Google_p")]


def test_remove_leaves_the_group_signs_out_and_deletes_the_rows(aws):
    out = call("remove", sub="f")
    assert [g["action"] for g in out["before"]] == ["newsdesk:ask"]
    assert aws.cognito.changes == [
        ("admin_user_global_sign_out", "Google_f"),
        ("admin_remove_user_from_group", "Google_f", "friends"),
    ]
    assert aws.table.items == {}


def test_a_remove_that_cannot_delete_the_grants_leaves_a_member_who_can_be_removed(aws):
    aws.table.read_errors = [aws_error("InternalServerError")] * 2
    with pytest.raises(ClientError):
        call("remove", sub="f")
    assert aws.cognito.changes == []
    assert "error" not in call("remove", sub="f")


def test_grant_writes_a_metered_row_and_returns_what_was_there(aws):
    out = call("grant", sub="f", note="emailed", **GRANT)
    row = {"sub": "f", "email": "f@example.com", "used": 0, "note": "emailed", **GRANT}
    assert out["grant"] == row
    assert aws.table.items[("f", "looper:process")] == {**row, "ttl": 5000 + 30 * 86400}
    assert [g["action"] for g in out["before"]] == ["newsdesk:ask"]
    assert out["welcomed"] is True


def test_grant_without_a_limit_is_time_only(aws):
    out = call("grant", sub="f", action="moneyplanner:use", expiresAt=5000, grantedAt=1000)
    assert "limit" not in out["grant"] and "used" not in out["grant"]


def test_a_member_is_welcomed_once_marked(aws):
    del aws.table.items[("f", "_welcomed")]
    assert call("grant", sub="f", **GRANT)["welcomed"] is False
    assert call("markWelcomed", sub="f") == {}
    assert call("grant", sub="f", **GRANT)["welcomed"] is True


def test_revoke_deletes_one_row(aws):
    out = call("revoke", sub="f", action="newsdesk:ask")
    assert [g["action"] for g in out["before"]] == ["newsdesk:ask"]
    assert list(aws.table.items) == [("f", "_welcomed")]


@pytest.mark.parametrize("error", [aws_error("InternalServerError"), ReadTimeoutError(endpoint_url="x")])
@pytest.mark.parametrize("op, args", [c for c in CHANGES if c[0] in ("remove", "grant", "revoke")])
def test_a_failed_read_of_the_old_grants_does_not_block_the_change(aws, op, args, error):
    aws.table.read_errors = [error]
    before = dict(aws.table.items)
    assert call(op, **args)["before"] is None
    assert aws.table.items != before


def test_logs_who_did_it_without_the_token(aws, capsys):
    call("approve", sub="p")
    line = capsys.readouterr().out
    assert json.loads(line) == {"event": "access-admin", "by": "us-east-1_pool|o", "op": "approve", "sub": "p"}


def test_logs_a_refused_call_without_the_token(aws, capsys):
    aws.permissions.answer = "DENY"
    call("approve", sub="p")
    line = capsys.readouterr().out
    assert json.loads(line) == {"event": "access-admin", "op": "approve", "sub": "p", "refused": "not allowed"}
