#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STAGING_DIR="$(mktemp -d)"
STAGING_DIR="$(cd "$STAGING_DIR" && pwd -P)"
OUTPUT_FILE="$PROJECT_DIR/artifacts/PROD-ms-duotalk-syonet-integration.zip"
trap 'rm -rf "$STAGING_DIR"' EXIT

cp -R "$PROJECT_DIR/dist" "$STAGING_DIR/dist"
cp "$PROJECT_DIR/package.json" "$PROJECT_DIR/package-lock.json" "$STAGING_DIR/"

(
  cd "$STAGING_DIR"
  npm ci --omit=dev --os=linux --cpu=x64
  zip -qr lambda.zip dist node_modules package.json
)

mkdir -p "$PROJECT_DIR/artifacts"
cp "$STAGING_DIR/lambda.zip" "$OUTPUT_FILE"
printf 'Pacote Lambda: %s\n' "$OUTPUT_FILE"
