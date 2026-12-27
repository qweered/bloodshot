<img src="assets/icon.svg" width="64" height="64" alt="">

# Bloodshot

Build [Anomaly’s Bloodshot](https://github.com/anomalyco/bloodshot/tree/v0.1.1) standalone CLI on x86_64 Linux with [blood.nix](https://github.com/sakompella/blood.nix).

```sh
nix build
./result/bin/bloodshot --version
./result/bin/bloodshot --help
```

You can also run the CLI directly with `nix run . -- --help`. The standalone CLI includes the viewer and built-in demos. Compiling custom films requires the upstream development workspace.

The flake uses `buildBloodPackage` with the Blood 0.0.23 compiler and workspace sources pinned by Bloodshot v0.1.1. The Linux compiler requires an x86-64-v3 CPU. GPU rendering requires a working Vulkan driver.

## Render the character sheet

```sh
nix build .#project-render -o result-render
export BLOODSHOT_PROJECT_RENDER="$PWD/result-render/bin/bloodshot-project-render"
./result/bin/bloodshot project still renders/sheet.json --at f0 -o renders/frame.png
```

The project uses a 1280 × 854 canvas because Bloodshot requires even dimensions.

## Aurora 3D studio

Open [the standalone 3D viewer](renders/aurora-studio.html) in a modern browser. It works offline and draws both models with WebGL 2 or a software triangle renderer. The [GLB](renders/aurora-studio.glb) contains the static meshes and the embedded color texture.

The [Blood scene](studio/aurora.blood) imports the GLB and rotates the model inside a three-light studio. Frames 0–359 show the full figure. Frames 360–719 use the closer camera at the same angles. Each frame advances one degree.

Run from the repository root with Nix and Node.js. The flake compiles the scene with the pinned Bloodshot sources. The CPU trace path avoids an incomplete GPU tile observed on this host. The Linux canvas still needs Vulkan.

```sh
nix build .#aurora -o result-aurora
node studio/model.mjs
export BLOODSHOT_TRACE=cpu
./result-aurora/bin/aurora --still renders/aurora-front.png --size 800x1600 --at f0
./result-aurora/bin/aurora --still renders/aurora-portrait.png --size 720x864 --at f374
```

[The model generator](studio/model.mjs) builds the surfaces from measured cross sections and maps them to [the front and back atlas](studio/atlas.png). The atlas was generated from the dressed figure in [the reference sheet](renders/reference.png) with [this prompt](studio/texture-prompt.txt). Side and back clothing details are inferred. Some fabric folds, fasteners, reflections and facial features are painted into the texture and can stretch in profile.

## Compare the original with On Ice

[Open the public studio](https://aurora-bloodshot-studio.grubian2.chatgpt.site) to rotate both versions together. The live viewer uses indexed geometry for both models. It includes a shared compressed texture and mesh sections from the [original](renders/aurora-studio.glb) and [skating](renders/skating/aurora-studio.glb) GLBs. Visitors receive those web assets. Bloodshot renders the separate studio stills.

Drag horizontally to rotate or vertically to tilt. **Clay** hides the texture to reveal the geometry. Use a mouse wheel, pinch or the zoom buttons for 1× to 5× magnification. Zooming enables pan. Select **Rotate** to turn while zoomed. Shift-drag also rotates while panning. Use the left and right arrow keys to step, up and down to tilt, C for clay, Shift and the arrow keys to pan, Space for playback, F for full screen and 0 to reset. **Copy link** saves the selected model, angle, tilt, finish, zoom and pan in the URL fragment.

The website checkout lives in a separate Git repository under `sites/aurora-studio`. Run the following in the Bloodshot project root after building the original scene and stills. The packaging script needs `cwebp` from libwebp on PATH.

```sh
node studio/skating.mjs
bash studio/stage-site.sh
node studio/viewer.mjs
```

To regenerate the skating stills and optional angle exports, run `bash studio/render-angles.sh skating` after generating the mesh and before packaging. The live viewer only needs the packed meshes and texture.

The revised model has a continuous pleated skirt, fitted belt, separate sleeve stripes, ankle clasps and curved runners. The shared source texture limits fine detail at the highest zoom.
