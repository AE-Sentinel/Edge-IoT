#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 3 ]; then
  echo "Usage: $0 <export-dir> <remote-url> <path1> [path2 ...]"
  exit 1
fi

EXPORT_DIR="$1"
REMOTE_URL="$2"
shift 2

rm -rf "$EXPORT_DIR"
mkdir -p "$EXPORT_DIR"

for path in "$@"; do
  if [ ! -e "$path" ]; then
    echo "Missing path: $path" >&2
    exit 1
  fi

  target_dir="$EXPORT_DIR/$(dirname "$path")"
  mkdir -p "$target_dir"

  if [ -d "$path" ]; then
    cp -R "$path" "$target_dir/"
  else
    cp "$path" "$target_dir/"
  fi
done

printf '.DS_Store\n' > "$EXPORT_DIR/.gitignore"

git init -b main "$EXPORT_DIR"
git -C "$EXPORT_DIR" remote add origin "$REMOTE_URL"
git -C "$EXPORT_DIR" add .
git -C "$EXPORT_DIR" commit -m "Initial split export"

echo "Prepared repo at: $EXPORT_DIR"
echo "Remote: $REMOTE_URL"
