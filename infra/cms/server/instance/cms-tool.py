"""What the CMS's scripts need from AWS and SQLite. Values go to stdout, never to a log.

  parameters <path>              every parameter below the path, as JSON {name: value}
  backup <file>                  adds the file to cms-backups/ and prints its key
  latest-backup <file>           downloads the newest backup and prints its key
  snapshot <database> <file>     copies a database that may be in use
  check <database>               fails if the database is damaged
"""

import datetime
import json
import os
import sqlite3
import sys

PREFIX = "cms-backups/"


def client(service):
    import boto3

    with open(os.environ["AWS_CREDENTIALS_FILE"]) as f:
        c = json.load(f)
    return boto3.client(
        service,
        region_name="us-east-1",
        aws_access_key_id=c["AccessKeyId"],
        aws_secret_access_key=c["SecretAccessKey"],
        aws_session_token=c["SessionToken"],
    )


def parameters(ssm, path):
    pages = ssm.get_paginator("get_parameters_by_path").paginate(
        Path=path, Recursive=True, WithDecryption=True
    )
    return {p["Name"]: p["Value"] for page in pages for p in page["Parameters"]}


def backup(s3, bucket, file, now):
    key = f"{PREFIX}{now:%Y-%m-%dT%H-%M-%SZ}.db.gz"
    with open(file, "rb") as body:
        # The role may only add backups: S3 refuses a write without this header, and answers
        # 412 when the key exists.
        s3.put_object(Bucket=bucket, Key=key, Body=body, IfNoneMatch="*")
    return key


def latest_backup(s3, bucket, file):
    pages = s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=PREFIX)
    # The key starts with the time, so the last in order is the newest.
    keys = [o["Key"] for page in pages for o in page.get("Contents", [])]
    if not keys:
        raise SystemExit(f"no backup in s3://{bucket}/{PREFIX}")
    with open(file, "wb") as f:
        for chunk in s3.get_object(Bucket=bucket, Key=max(keys))["Body"].iter_chunks():
            f.write(chunk)
    return max(keys)


def check(file):
    db = sqlite3.connect(file)
    try:
        result = db.execute("PRAGMA integrity_check").fetchone()[0]
        tables = db.execute("SELECT count(*) FROM sqlite_master WHERE name = 'strapi_core_store_settings'").fetchone()[0]
    except sqlite3.DatabaseError as error:
        raise SystemExit(f"{file} is not a usable database: {error}")
    finally:
        db.close()
    if result != "ok":
        raise SystemExit(f"{file} is damaged: {result}")
    if not tables:
        raise SystemExit(f"{file} is not a Strapi database")


def snapshot(source, file):
    if not os.path.exists(source):
        raise SystemExit(f"{source} does not exist")
    src, dst = sqlite3.connect(source, timeout=30), sqlite3.connect(file)
    try:
        src.backup(dst)
        # One file, with nothing left in a separate log.
        dst.execute("PRAGMA journal_mode = DELETE")
    finally:
        dst.close()
        src.close()
    check(file)


def main(command, *args):
    if command == "parameters":
        print(json.dumps(parameters(client("ssm"), *args)))
    elif command == "backup":
        now = datetime.datetime.now(datetime.timezone.utc)
        print(backup(client("s3"), os.environ["BACKUP_BUCKET"], *args, now))
    elif command == "latest-backup":
        print(latest_backup(client("s3"), os.environ["BACKUP_BUCKET"], *args))
    elif command == "snapshot":
        snapshot(*args)
    elif command == "check":
        check(*args)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(*sys.argv[1:] or [""])
