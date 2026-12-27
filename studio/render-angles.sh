#!/usr/bin/env bash
# Run from the repository root. Bloodshot reads the GLB relative to its working directory.
set -euo pipefail
root=$PWD
out="$root/renders/hd/${1:?original or skating}"
case "$1" in
  original) model="$root/renders/aurora-studio.glb" ;;
  skating) model="$root/renders/skating/aurora-studio.glb" ;;
  *) exit 2 ;;
esac
mkdir -p "$out"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
mkdir renders
ln -s "$model" renders/aurora-studio.glb
export BLOODSHOT_TRACE=cpu
if [[ "$1" == skating ]]; then
  "$root/result-aurora/bin/aurora" --still "$root/renders/skating/front.png" --size 800x1600 --at f0
  "$root/result-aurora/bin/aurora" --still "$root/renders/skating/portrait.png" --size 720x864 --at f374
fi
"$root/result-aurora/bin/aurora" --stills "$out" --size 800x1600 --at f30,f60,f90,f120,f150,f180,f210,f240,f270,f300,f330
