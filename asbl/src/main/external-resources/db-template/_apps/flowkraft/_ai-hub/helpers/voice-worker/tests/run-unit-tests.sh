#!/bin/sh
# The voice worker's fast unit tests: no LiveKit, no network but a local stub, no model. Each test prints PASS or FAIL per check and exits 1 on
# a failure. Run from the worker's folder, after npm install:  sh tests/run-unit-tests.sh
cd "$(dirname "$0")/.." || exit 1
failed=0
for t in tests/*.test.ts; do
  echo "== $t"
  node --no-warnings "$t" || failed=1
done
[ "$failed" = 0 ] && echo "All the voice worker's unit tests passed." || echo "Some of the voice worker's unit tests failed."
exit "$failed"
