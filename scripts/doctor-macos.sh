#!/usr/bin/env bash
set -euo pipefail

printf 'macOS: '; sw_vers -productVersion
printf 'node: '; node --version
printf 'git: '; command -v git
printf 'codex: '; command -v codex || true
printf 'security: '; command -v security
printf 'launchctl: '; command -v launchctl
