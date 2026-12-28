"""python -m unittest, with boto3 from the VPN agent's requirements. No network."""

import datetime
import importlib.util
import pathlib
import sqlite3
import tempfile
import unittest

import boto3
from botocore.exceptions import ClientError
from botocore.response import StreamingBody
from botocore.stub import Stubber
import io

spec = importlib.util.spec_from_file_location("cms_tool", pathlib.Path(__file__).parents[1] / "instance" / "cms-tool.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


def stubbed(service):
    client = boto3.client(service, region_name="us-east-1", aws_access_key_id="x", aws_secret_access_key="x")
    stub = Stubber(client)
    stub.activate()
    return client, stub


class Aws(unittest.TestCase):
    def test_parameters_reads_every_page(self):
        ssm, stub = stubbed("ssm")
        asked = {"Path": "/cms", "Recursive": True, "WithDecryption": True}
        stub.add_response("get_parameters_by_path", {"Parameters": [{"Name": "/cms/a", "Value": "1"}], "NextToken": "n"}, asked)
        stub.add_response("get_parameters_by_path", {"Parameters": [{"Name": "/cms/b", "Value": "2"}]}, asked | {"NextToken": "n"})
        self.assertEqual(tool.parameters(ssm, "/cms"), {"/cms/a": "1", "/cms/b": "2"})

    def backup(self, answer):
        s3, stub = stubbed("s3")
        with tempfile.NamedTemporaryFile(delete=False) as file:
            answer(stub)
        now = datetime.datetime(2027, 1, 2, 3, 4, 5, tzinfo=datetime.timezone.utc)
        return tool.backup(s3, "data", file.name, now)

    def test_backup_never_overwrites(self):
        from botocore.stub import ANY

        expected = {"Bucket": "data", "Key": "cms-backups/2027-01-02T03-04-05Z.db.gz", "Body": ANY, "IfNoneMatch": "*"}
        self.assertEqual(self.backup(lambda stub: stub.add_response("put_object", {}, expected)), expected["Key"])

    def test_backup_fails_when_the_key_exists(self):
        with self.assertRaises(ClientError):
            self.backup(lambda stub: stub.add_client_error("put_object", "PreconditionFailed", http_status_code=412))

    def test_latest_backup_is_the_newest_of_every_page(self):
        s3, stub = stubbed("s3")
        keys = [f"cms-backups/2027-01-0{n}T00-00-00Z.db.gz" for n in (1, 3, 2)]
        stub.add_response("list_objects_v2", {"IsTruncated": True, "NextContinuationToken": "n", "Contents": [{"Key": k} for k in keys[:2]]})
        stub.add_response("list_objects_v2", {"IsTruncated": False, "Contents": [{"Key": keys[2]}]})
        stub.add_response("get_object", {"Body": StreamingBody(io.BytesIO(b"data"), 4)}, {"Bucket": "data", "Key": keys[1]})
        with tempfile.TemporaryDirectory() as folder:
            file = pathlib.Path(folder) / "db"
            self.assertEqual(tool.latest_backup(s3, "data", file), keys[1])
            self.assertEqual(file.read_bytes(), b"data")

    def test_no_backup_is_an_error(self):
        s3, stub = stubbed("s3")
        stub.add_response("list_objects_v2", {"IsTruncated": False})
        with self.assertRaisesRegex(SystemExit, "no backup"):
            tool.latest_backup(s3, "data", "unused")


class Database(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = pathlib.Path(folder.name)

    def strapi(self):
        db = sqlite3.connect(self.dir / "cms.db")
        self.addCleanup(db.close)
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("CREATE TABLE strapi_core_store_settings (id)")
        db.execute("INSERT INTO strapi_core_store_settings VALUES (1)")
        db.commit()
        return db

    def test_snapshot_has_what_is_still_in_the_log(self):
        self.strapi()
        tool.snapshot(self.dir / "cms.db", self.dir / "copy")
        with sqlite3.connect(self.dir / "copy") as copy:
            self.assertEqual(copy.execute("SELECT id FROM strapi_core_store_settings").fetchall(), [(1,)])
        copy.close()

    def test_snapshot_of_nothing_makes_nothing(self):
        with self.assertRaisesRegex(SystemExit, "does not exist"):
            tool.snapshot(self.dir / "cms.db", self.dir / "copy")
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_check_refuses_what_is_not_a_strapi_database(self):
        (self.dir / "text").write_text("not a database" * 100)
        sqlite3.connect(self.dir / "empty").close()
        for name in ("text", "empty"):
            with self.subTest(name), self.assertRaises(SystemExit):
                tool.check(self.dir / name)


if __name__ == "__main__":
    unittest.main()
