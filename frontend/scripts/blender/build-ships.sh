#!/bin/sh
# Regenerate public/twin/ships/: <kind>.glb, <kind>_bake.webp and container_detail_nrm.webp.
# Run from frontend/; needs Blender 4.2+ as `blender` and cwebp on PATH (brew install blender webp).
# Optional $1: directory for EEVEE preview renders. Optional $2: comma-separated kinds (default: all).
set -e
kinds="${2:-container,bulk,tanker,generic}"
tmp=$(mktemp -d)
blender -b --factory-startup --python scripts/blender/ships.py -- "$tmp" "${1:-}" "$kinds"
mkdir -p public/twin/ships
for k in $(echo "$kinds" | tr ',' ' '); do
  npx --yes @gltf-transform/cli@4.5.1 meshopt "$tmp/$k.glb" "public/twin/ships/$k.glb"
  # lossless: R/G/B carry independent masks; lossy YUV would bleed rust into the AO channel
  cwebp -quiet -lossless -z 9 "$tmp/${k}_bake.png" -o "public/twin/ships/${k}_bake.webp"
done
cwebp -quiet -lossless -z 9 "$tmp/container_detail_nrm.png" -o public/twin/ships/container_detail_nrm.webp
rm -rf "$tmp"
