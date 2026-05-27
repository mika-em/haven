#!/usr/bin/env bash
# Haven test runner — outputs a clear pass/fail report

set -euo pipefail

echo ""
echo "╔══════════════════════════════════════════════════╗"
echo "║          Haven Test Suite                        ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

npx jest --no-coverage --forceExit 2>&1
EXIT_CODE=$?

echo ""
if [ $EXIT_CODE -eq 0 ]; then
  echo "✓ All tests passed"
else
  echo "✗ Some tests failed (exit code $EXIT_CODE)"
fi

exit $EXIT_CODE
