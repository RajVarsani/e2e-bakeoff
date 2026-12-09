#!/usr/bin/env bash
# Runs the suite (args pass through to run.ts). Finds a full (non-headless-shell) Chromium for Stagehand.
cd "$(dirname "$0")/../.."
shopt -s nullglob
if [ -z "${CHROME_PATH:-}" ]; then
  for c in "$HOME"/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/"Google Chrome for Testing.app"/Contents/MacOS/"Google Chrome for Testing" "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome; do CHROME_PATH=$c; done
  export CHROME_PATH
fi
exec bun lanes/agentic-prodlike/run.ts "$@"
