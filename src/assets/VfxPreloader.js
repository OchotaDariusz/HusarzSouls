// PlayCanvas VFX shader & asset warmup preloader

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Preloads external assets, sprite sheets, Canvas2D VFX stamp caches,
 * pre-stages Wave 1 enemies, and compiles PlayCanvas shaders in a minimal
 * pass to eliminate startup and mid-combat frame hitches.
 */
export function createVfxPreloader({
  renderer,
  scene,
  camera,
  composer,
  chromaticPass,
  parryImpactPass,
  knight,
  arena,
  enemyManager,
  soulEchoMesh,
  soulSiphon,
  shatterRingMesh,
  shatterRingMat,
  hud,
  assetManager,
  shouldStageWave = () => true,
}) {
  let completed = false;
  let runningPromise = null;

  async function run(onProgress) {
    if (completed) {
      onProgress?.({ progress: 100, label: 'Assets & VFX Preloaded · Ready', done: true });
      return true;
    }
    if (runningPromise) return runningPromise;

    runningPromise = (async () => {
      const report = (progress, label, done = false) => {
        onProgress?.({ progress: Math.max(0, Math.min(100, Math.round(progress))), label, done });
      };

      report(8, 'Loading Enemy Models, Fonts & Asset Manifest...');
      await nextFrame();

      // 1. Load external manifest, chroma-keyed sprites, realm geometry, and web fonts in parallel
      const manifestPromise = assetManager
        ? assetManager.loadManifest('./assets/asset-manifest.json').catch(() => null)
        : Promise.resolve(null);
      const spritePromise = enemyManager?.texturesPromise || Promise.resolve();
      const arenaReadyPromise = arena?.whenReady ? arena.whenReady().catch(() => null) : Promise.resolve();
      const fontReady = document.fonts?.ready
        ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 450))])
        : Promise.resolve();

      await Promise.all([manifestPromise, spritePromise, arenaReadyPromise, fontReady]);
      hud?.renderAssetSlots?.();

      report(38, 'Pre-rendering Canvas2D VFX Glow & Blood Stamps...');
      await nextFrame();

      // 2. Pre-build Canvas2D VFX offscreen sprite stamps & pre-stage Wave 1 enemies
      hud?.preloadVfxCaches?.();
      const wave1Preload = shouldStageWave() ? enemyManager?.preloadWave?.(1) : null;

      report(62, 'Compiling 3D Particle, Slash & Boss Shaders...');
      await nextFrame();

      // 3. Single consolidated PlayCanvas shader warmup render covering opaque,
      //    ghost/transparent, additive VFX, enemy boss probe, and post-FX passes
      const prevShatterVis = shatterRingMesh ? shatterRingMesh.visible : false;
      const prevShatterOp = shatterRingMat ? shatterRingMat.opacity : 0;
      const prevChromatic = chromaticPass?.uniforms?.uIntensity?.value ?? 0;
      const prevParryImpact = parryImpactPass?.uniforms?.uIntensity?.value ?? 0;
      const prevSoulEchoVis = soulEchoMesh?.root ? soulEchoMesh.root.visible : false;

      try {
        if (shatterRingMesh && shatterRingMat) {
          shatterRingMesh.visible = true;
          shatterRingMat.opacity = 0.05;
        }
        if (chromaticPass?.uniforms?.uIntensity) {
          chromaticPass.uniforms.uIntensity.value = 0.05;
        }
        if (parryImpactPass?.uniforms?.uIntensity) {
          parryImpactPass.uniforms.uIntensity.value = 0.05;
        }

        knight?.setVfxWarmupState?.(true, true);
        arena?.setVfxWarmupState?.(true);
        soulSiphon?.setWarmupState?.(true);
        if (soulEchoMesh?.root) {
          soulEchoMesh.root.visible = true;
        }
        if (enemyManager?.setWarmupProbeActive) {
          enemyManager.setWarmupProbeActive(true);
        }

        report(82, 'Priming Bloom & Post-Processing Pipeline...');
        await nextFrame();

        // Single render warms both scene shaders and post-FX FBOs together
        if (composer) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      } finally {
        enemyManager?.setWarmupProbeActive?.(false);
        knight?.setVfxWarmupState?.(false, false);
        arena?.setVfxWarmupState?.(false);
        soulSiphon?.setWarmupState?.(false);
        if (shatterRingMesh && shatterRingMat) {
          shatterRingMesh.visible = prevShatterVis;
          shatterRingMat.opacity = prevShatterOp;
        }
        if (chromaticPass?.uniforms?.uIntensity) {
          chromaticPass.uniforms.uIntensity.value = prevChromatic;
        }
        if (parryImpactPass?.uniforms?.uIntensity) {
          parryImpactPass.uniforms.uIntensity.value = prevParryImpact;
        }
        if (soulEchoMesh?.root) {
          soulEchoMesh.root.visible = prevSoulEchoVis;
        }
      }

      // Ensure Wave 1 enemy staging has completed before finishing preload
      await wave1Preload;
      await nextFrame();
      completed = true;
      report(100, 'VFX Shaders & World Assets Ready', true);
      return true;
    })();

    return runningPromise;
  }

  return {
    run,
    isCompleted: () => completed,
  };
}
