#!/usr/bin/env bash
# Compress baked scenes into the files the site loads.
#  1. npm run dev, then open each room with ?bake (/?bake  /entrance?bake  /grand-ballroom?bake)
#     and run in the console:  await __bake('street')  /  'vestibule'  /  'ballroom'
#     That writes node_modules/.bake/<name>.glb
#  2. bash scripts/bake.sh street vestibule ballroom
# Re-bake whenever a procedural building, wall or stair changes.
set -euo pipefail
GT="npx -y @gltf-transform/cli"
for name in "$@"; do
  src="node_modules/.bake/$name.glb"
  tmp="node_modules/.bake/$name-tmp"
  out="public/models/baked/$name"
  rm -rf "$tmp"; mkdir -p "$tmp"
  $GT dedup "$src" "$tmp/a.glb"
  $GT weld "$tmp/a.glb" "$tmp/b.glb"
  $GT resize "$tmp/b.glb" "$tmp/c.glb" --width 1024 --height 1024
  $GT webp "$tmp/c.glb" "$tmp/d.glb" --quality 82
  rm -rf "$out"; mkdir -p "$out"
  # split files, not one .glb: hosts with a strict CSP can't decode textures embedded in a GLB
  $GT meshopt "$tmp/d.glb" "$out/$name.gltf"
  du -sh "$out"
done
