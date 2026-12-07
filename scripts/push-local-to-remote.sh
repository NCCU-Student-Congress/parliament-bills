#!/usr/bin/env bash
# Copies the local D1 data and the attachment files it references in local R2 to the remote
# (production) D1 database and R2 bucket. Run it once, against an empty remote database.
#
#   scripts/push-local-to-remote.sh            # dry run: build the SQL and list the uploads
#   scripts/push-local-to-remote.sh --apply    # write to remote
#
# Login state is not copied: auth_sessions, auth_verifications and auth_rate_limits stay local,
# and lockout counters are reset. Nobody has a password locally, so everyone sets one through
# 「忘記密碼」 on /login after the import.
set -euo pipefail

cd "$(dirname "$0")/.."

DB=DB
BUCKET=parliament-bills
STATE=.wrangler/state/v3
SKIP_TABLES='d1_migrations|sqlite_sequence|_cf_METADATA|auth_sessions|auth_verifications|auth_rate_limits'

apply=false
[[ "${1:-}" == "--apply" ]] && apply=true

d1_sqlite=$(ls "$STATE"/d1/miniflare-D1DatabaseObject/*.sqlite)
r2_sqlite=$(ls "$STATE"/r2/miniflare-R2BucketObject/*.sqlite)
r2_blobs="$STATE/r2/$BUCKET/blobs"
[[ $(wc -l <<<"$d1_sqlite") -eq 1 && $(wc -l <<<"$r2_sqlite") -eq 1 ]] || {
  echo "Expected one local D1 and one local R2 database under $STATE" >&2
  exit 1
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TMPDIR=/tmp

# Data only: the remote schema comes from `wrangler d1 migrations apply`, which also records the
# migrations so later ones apply cleanly.
pnpm exec wrangler d1 export "$DB" --local --no-schema --output "$work/export.sql" >/dev/null
{
  grep -Ev "^INSERT INTO \"($SKIP_TABLES)\"" "$work/export.sql"
  echo "UPDATE users SET failed_login_count = 0, login_locked_until = NULL;"
} >"$work/data.sql"

# Only objects that an attachment_files row points at; uploads replaced locally are left behind.
sqlite3 -separator $'\t' "$r2_sqlite" "
  ATTACH '$d1_sqlite' AS d;
  SELECT o.key, o.blob_id, json_extract(o.http_metadata, '$.contentType')
  FROM _mf_objects o JOIN d.attachment_files a ON o.key = 'attachments/' || a.key
  ORDER BY o.key;" >"$work/objects.tsv"
missing=$(sqlite3 "$r2_sqlite" "
  ATTACH '$d1_sqlite' AS d;
  SELECT count(*) FROM d.attachment_files a
  WHERE NOT EXISTS (SELECT 1 FROM _mf_objects o WHERE o.key = 'attachments/' || a.key);")
[[ "$missing" == 0 ]] || {
  echo "$missing attachment_files rows have no local R2 object" >&2
  exit 1
}

echo "D1 rows to insert:"
grep -o '^INSERT INTO "[A-Za-z_]*"' "$work/data.sql" | sort | uniq -c
echo "R2 objects to upload: $(wc -l <"$work/objects.tsv" | tr -d ' ')"

if ! $apply; then
  cp "$work/data.sql" ./tmp/remote-import.sql
  echo "Dry run. SQL written to tmp/remote-import.sql; rerun with --apply to write to remote."
  exit 0
fi

pnpm exec wrangler d1 migrations apply "$DB" --remote

existing=$(pnpm exec wrangler d1 execute "$DB" --remote --json --command \
  "SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM proposals)
        + (SELECT count(*) FROM meetings) + (SELECT count(*) FROM attachment_files) AS n" |
  sed -n 's/.*"n": *\([0-9]*\).*/\1/p')
[[ "$existing" == 0 ]] || {
  echo "Remote database already has $existing rows in users/proposals/meetings/attachment_files." >&2
  echo "This script only seeds an empty database; nothing was written." >&2
  exit 1
}

# Files first, so no row ever points at a missing object.
while IFS=$'\t' read -r key blob content_type; do
  echo "R2 $key"
  pnpm exec wrangler r2 object put "$BUCKET/$key" --remote \
    --file "$r2_blobs/$blob" --content-type "$content_type" >/dev/null
done <"$work/objects.tsv"

pnpm exec wrangler d1 execute "$DB" --remote --file "$work/data.sql"
echo "Done."
