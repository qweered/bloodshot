#!/usr/bin/env bash
# Pack the actual geometry and copy just the still gallery into the Site checkout.
set -euo pipefail
out=sites/aurora-studio/dist
mkdir -p "$out/skating"
node studio/pack-viewer.mjs
cp renders/aurora-front.png "$out/front.png"
cp renders/aurora-portrait.png "$out/portrait.png"
cp renders/skating/{front,portrait}.png "$out/skating/"
