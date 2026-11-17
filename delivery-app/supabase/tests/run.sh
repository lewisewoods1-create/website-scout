#!/usr/bin/env bash
# Spins up a throwaway database, applies migrations + seed, runs the SQL tests.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=delivery_test_$$
PSQL=${PSQL:-psql}
$PSQL -q -c "drop database if exists $DB" -c "create database $DB" postgres >/dev/null
trap '$PSQL -q -c "drop database if exists $DB" postgres >/dev/null' EXIT
$PSQL -q -v ON_ERROR_STOP=1 -d $DB -f tests/supabase_stub.sql
$PSQL -q -v ON_ERROR_STOP=1 -d $DB -f migrations/20261117000001_core.sql
$PSQL -q -v ON_ERROR_STOP=1 -d $DB -f seed.sql
$PSQL -q -v ON_ERROR_STOP=1 -d $DB -f tests/core_test.sql
