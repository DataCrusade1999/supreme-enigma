"""Stands in for Parameter Store and S3 in check-server.sh. It checks no signature, but it
keeps the accounts apart like the real roles do: the session token names the instance.

  <dir>/parameters/<instance>.json   what Parameter Store holds in that account
  <dir>/s3/<bucket>/<key>            the buckets, media-<instance> and data-prod
  <dir>/deny                         "<method> <bucket>" on each line: refuse those
  <dir>/requests                     every S3 request: "<instance> <method> <bucket>/<key>"
Usage: fake-aws.py <dir> <port>
"""

import json
import os
import pathlib
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit
from xml.sax.saxutils import escape

root = os.path.realpath(sys.argv[1])
write = threading.Lock()


def inside(*parts):
    path = os.path.normpath(os.path.join(root, *parts))
    if not path.startswith(root + os.sep):
        raise ValueError(f"{path} is not in {root}")
    return pathlib.Path(path)


def unchunk(body):
    out, at = b"", 0
    while True:
        end = body.index(b"\r\n", at)
        size = int(body[at:end].split(b";")[0], 16)
        if not size:
            return out
        out += body[end + 2 : end + 2 + size]
        at = end + 2 + size + 2


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, status, body=b"", **headers):
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def error(self, status, code):
        self.reply(status, f"<Error><Code>{code}</Code><Message>{code}</Message></Error>".encode())

    def body(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        return unchunk(body) if self.headers.get("x-amz-decoded-content-length") else body

    def do_POST(self):
        asked = json.loads(self.body())
        instance = self.headers["X-Amz-Security-Token"]
        assert self.headers["X-Amz-Target"] == "AmazonSSM.GetParametersByPath" and asked["WithDecryption"]
        held = json.loads(inside("parameters", f"{instance}.json").read_text())
        found = [{"Name": n, "Value": v} for n, v in sorted(held.items()) if n.startswith(asked["Path"] + "/")]
        # Two on a page, so that a reader that stops after the first page is noticed.
        at = int(asked.get("NextToken") or 0)
        answer = {"Parameters": found[at : at + 2]}
        if at + 2 < len(found):
            answer["NextToken"] = str(at + 2)
        self.reply(200, json.dumps(answer).encode(), Content_Type="application/x-amz-json-1.1")

    def s3(self):
        body = self.body()
        url = urlsplit(self.path)
        host = self.headers["Host"].split(":")[0]
        path = unquote(url.path).lstrip("/")
        if host != "fake-aws":  # <bucket>.fake-aws
            path = f"{host.split('.')[0]}/{path}"
        bucket, _, key = path.partition("/")
        instance = self.headers.get("X-Amz-Security-Token")
        with write, open(inside("requests"), "a") as log:
            log.write(f"{instance} {self.command} {bucket}/{key}\n")
        denied = inside("deny").read_text().splitlines() if inside("deny").exists() else []
        # Visitors (no token) read pictures, as they do through CloudFront.
        visitor = instance is None and self.command in ("GET", "HEAD") and bucket.startswith("media-")
        if f"{self.command} {bucket}" in denied or not (visitor or bucket.endswith(f"-{instance}")):
            return self.error(403, "AccessDenied")
        file = inside("s3", bucket, key)
        if self.command == "PUT":
            if key.startswith("cms-backups/") and self.headers.get("If-None-Match") != "*":
                return self.error(403, "AccessDenied")
            if self.headers.get("If-None-Match") == "*" and file.exists():
                return self.error(412, "PreconditionFailed")
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(body)
            return self.reply(200, ETag='"fake"')
        if self.command == "DELETE":
            file.unlink(missing_ok=True)
            return self.reply(204)
        if not key:
            prefix = parse_qs(url.query).get("prefix", [""])[0]
            keys = sorted(f.relative_to(file).as_posix() for f in file.rglob("*") if f.is_file())
            items = "".join(f"<Contents><Key>{escape(k)}</Key></Contents>" for k in keys if k.startswith(prefix))
            return self.reply(200, f"<ListBucketResult><IsTruncated>false</IsTruncated>{items}</ListBucketResult>".encode())
        if not file.is_file():
            return self.error(404, "NoSuchKey")
        self.reply(200, file.read_bytes())

    do_GET = do_HEAD = do_PUT = do_DELETE = s3

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("0.0.0.0", int(sys.argv[2])), Handler).serve_forever()
