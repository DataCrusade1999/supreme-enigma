// A stand-in for S3 in the tests (#829): keeps what it is sent, serves it back, and says at
// /_requests what it was asked. It checks no signature. The bucket is in the host's name, so
// each bucket needs a name that leads here: <bucket>.<host>.
// Usage: node fake-s3.mjs <port>
import { createServer } from 'node:http';

const objects = new Map();
const requests = [];

// The SDK may send a body in chunks, each with its size and a signature or checksum.
function unchunk(body) {
  const parts = [];
  let at = 0;
  for (;;) {
    const end = body.indexOf('\r\n', at);
    const size = parseInt(body.toString('latin1', at, end), 16);
    if (!size) return Buffer.concat(parts);
    parts.push(body.subarray(end + 2, end + 2 + size));
    at = end + 2 + size + 2;
  }
}

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const path = new URL(req.url, 'http://s3').pathname;
  if (path === '/_requests') return res.end(JSON.stringify(requests));

  const bucket = req.headers.host.split('.')[0];
  const key = bucket + path;
  requests.push({
    method: req.method,
    bucket,
    path,
    token: req.headers['x-amz-security-token'] ?? null,
    acl: req.headers['x-amz-acl'] ?? null,
  });
  if (req.method === 'PUT') {
    const body = Buffer.concat(chunks);
    const chunked = 'x-amz-decoded-content-length' in req.headers;
    objects.set(key, { body: chunked ? unchunk(body) : body, type: req.headers['content-type'] });
    return res.setHeader('ETag', '"fake"').end();
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    return res.writeHead(204).end();
  }
  const object = objects.get(key);
  if (!object) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': object.type, 'Content-Length': object.body.length });
  res.end(req.method === 'HEAD' ? undefined : object.body);
}).listen(Number(process.argv[2]));
