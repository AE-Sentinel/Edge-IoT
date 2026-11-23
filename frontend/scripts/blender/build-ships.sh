#!/bin/sh
# Regenerate public/twin/ships/*.glb. Run from frontend/; needs Blender 4.1+ as `blender` on PATH.
# Optional $1: directory for workbench preview renders.
set -e
tmp=$(mktemp -d)
blender -b --factory-startup --python scripts/blender/ships.py -- "$tmp" ${1:+"$1"}
mkdir -p public/twin/ships
for k in container bulk tanker generic; do
  npx --yes @gltf-transform/cli@4.5.1 meshopt "$tmp/$k.glb" "public/twin/ships/$k.glb"
done
rm -rf "$tmp"
