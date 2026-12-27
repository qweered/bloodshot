{
  description = "Bloodshot standalone CLI for Linux";

  inputs = {
    blood-nix.url = "github:sakompella/blood.nix";
    nixpkgs.follows = "blood-nix/nixpkgs";
    bloodshot = {
      url = "github:anomalyco/bloodshot/v0.1.1";
      flake = false;
    };
  };

  outputs =
    {
      blood-nix,
      nixpkgs,
      bloodshot,
      ...
    }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs {
        inherit system;
        overlays = [ blood-nix.overlays.default ];
      };
      # Bloodshot pins a newer release than the default in blood.nix.
      blood = pkgs.blood.release.overrideAttrs (old: {
        version = "0.0.23";
        meta.platforms = [ system ];
        nativeBuildInputs = old.nativeBuildInputs ++ [ pkgs.blood.bootstrap.clang.bintools ];
        src = pkgs.fetchurl {
          url = "https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-linux-x86_64.tar.gz";
          sha256 = "22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a";
        };
        installPhase = old.installPhase + ''
          # Patching the ELF interpreter changes the compiler fingerprint.
          # Seal its standard library again with the installed binary.
          mkdir source
          tar -xf ${bloodSource} --strip-components=1 -C source
          cd source
          export HOME=$TMPDIR BLOOD_JOBS=$NIX_BUILD_CORES BLOOD_THREADS=$NIX_BUILD_CORES
          export BLOOD_CC=${pkgs.blood.bootstrap.clang}/bin/clang BLOOD_DIRECT_LD=0
          "$out/bin/blood" build --std-store "$out/bin/std-store"
        '';
      });
      bloodSource = pkgs.fetchurl {
        url = "https://github.com/anomalyco/blood/archive/f3fc22cb0beab5bef698feaf274a7d472deb61af.tar.gz";
        sha256 = "c60354962c04f70e8a442c07977edf244d5383e2d626469df023f9e4fc55b4f9";
      };
      buildBloodPackage = pkgs.buildBloodPackage.override { inherit blood; };
    in
    {
      packages.${system} = rec {
        default = bloodshot-cli;
        aurora = bloodshot-cli.overrideAttrs (old: {
          pname = "aurora";
          postPatch = old.postPatch + ''
            cp ${./studio/aurora.blood} src/examples/flagship/aurora.blood
          '';
          buildPhase =
            builtins.replaceStrings [ "bloodshot.cli.main" ] [ "bloodshot.aurora.main" ]
              old.buildPhase;
          installPhase = ''install -Dm755 "$TMPDIR/program" "$out/bin/aurora"'';
          doInstallCheck = false;
          meta.mainProgram = "aurora";
        });
        project-render = bloodshot-cli.overrideAttrs (old: {
          pname = "bloodshot-project-render";
          buildPhase =
            builtins.replaceStrings [ "bloodshot.cli.main" ] [ "bloodshot.project_render.main" ]
              old.buildPhase;
          installPhase = ''install -Dm755 "$TMPDIR/program" "$out/bin/bloodshot-project-render"'';
          doInstallCheck = false;
          meta.mainProgram = "bloodshot-project-render";
        });
        bloodshot-cli = buildBloodPackage {
          pname = "bloodshot";
          version = "0.1.1";
          src = bloodshot;
          entry = "bloodshot.cli.main";
          buildInputs = with pkgs; [
            libGLU
            fribidi
            libexif
            cairo
            ffmpeg
            zlib
            libpng
            harfbuzz
            fontconfig
            freetype
            wgpu-native
            wayland
            libxkbcommon
            libxcb
            icu
          ];
          nativeBuildInputs = [
            pkgs.blood.bootstrap.clang
            pkgs.rsync
          ];
          env.BLOOD_CC = "${pkgs.blood.bootstrap.clang}/bin/clang";
          env.BLOOD_DIRECT_LD = "0";
          env.NIX_CFLAGS_COMPILE = "-I${pkgs.fribidi.dev}/include/fribidi -I${pkgs.freetype.dev}/include/freetype2 -I${pkgs.harfbuzz.dev}/include/harfbuzz";
          postPatch = ''
            mkdir -p "$TMPDIR/blood-src"
            tar -xf ${bloodSource} --strip-components=1 -C "$TMPDIR/blood-src" --wildcards '*/pkg/*'
            # Reuse the release installer’s workspace pruning without its downloads.
            ROOT="$PWD"
            source <(sed -n '/^TOP_DIRS=/,/^download() {/ { /^download() {/!p; }' scripts/install-toolchain.sh)
            stage_packages_from_src "$TMPDIR/blood-src" "$PWD/pkg"
            substituteInPlace src/cli/bloodshot.blood \
              --replace-fail '"0.0.0-local"' '"0.1.1"' \
              --replace-fail 'BLOODSHOT_CHANNEL: str = "dev"' 'BLOODSHOT_CHANNEL: str = "stable"'
            for manifest in src/package.blood pkg/ui/package.blood; do
              sed -i -E 's@, "-I/usr/[^"]+"@@g; /ld_flags: .*local/d' "$manifest"
            done
          '';
          doCheck = false;
          doInstallCheck = true;
          installCheckPhase = ''
            "$out/bin/bloodshot" --version | grep -Fx "bloodshot $version"
          '';
        };
      };
    };
}
