#!/bin/sh
set -eu

# Wait for Postgres, then apply additive migrations once and start the standalone server.
i=0
until node --input-type=module -e '
  import pg from "pg";
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("select 1");
  await client.end();
'; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then
    echo "database did not become ready" >&2
    exit 1
  fi
  echo "waiting for database ($i)"
  sleep 2
done

node scripts/migrate.mjs
exec node server.js
