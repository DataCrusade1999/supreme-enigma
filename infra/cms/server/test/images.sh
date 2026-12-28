#!/usr/bin/env bash
# Makes the images check-server.sh moves between, in a registry on this machine, from the
# CMS image given: each with a content type (a note, with drafts), as the CMS will have.
#   v1, v2   the same, under two digests
#   broken   changes the database, then never gets healthy
#   schema   its note has one more field
# Usage: images.sh <image> <registry>/<name>
set -euo pipefail

from=$1
to=$2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT

schema() { # <more fields>
  jq -n --argjson more "$1" '{kind: "collectionType", collectionName: "notes",
    info: {singularName: "note", pluralName: "notes", displayName: "Note"}, options: {draftAndPublish: true},
    attributes: ({title: {type: "string"}, text: {type: "text"}} + $more)}'
}
mkdir -p "$dir/api/note/content-types/note" "$dir/api/note/routes" "$dir/api/note/controllers" "$dir/api/note/services" "$dir/more"
schema '{}' >"$dir/api/note/content-types/note/schema.json"
schema '{"more": {"type": "string"}}' >"$dir/more/schema.json"
for kind in Router Controller Service; do
  folder=${kind,,}s
  [ "$kind" = Router ] && folder=routes
  echo "module.exports = require('@strapi/strapi').factories.createCore$kind('api::note.note');" >"$dir/api/note/$folder/note.js"
done
cat >"$dir/broken.js" <<'J'
const db = require('better-sqlite3')('/data/cms.db');
db.exec("CREATE TABLE IF NOT EXISTS left_by_broken (id INTEGER); UPDATE notes SET title = 'changed by broken'");
db.close();
setInterval(() => {}, 1000);
J
cat >"$dir/Dockerfile" <<D
FROM $from AS v1
COPY api /app/src/api
FROM v1 AS v2
LABEL test=v2
FROM v1 AS schema
COPY more/schema.json /app/src/api/note/content-types/note/schema.json
FROM v1 AS broken
COPY broken.js /app/broken.js
CMD ["node", "/app/broken.js"]
D
for tag in v1 v2 schema broken; do
  docker build --quiet --provenance=false --target "$tag" -t "$to:$tag" "$dir" >/dev/null
  docker push --quiet "$to:$tag"
done
