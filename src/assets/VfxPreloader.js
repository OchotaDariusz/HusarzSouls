import * as THREE from 'three';

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Preloads external assets, sprite sheets, Canvas2D VFX stamp caches,
 * and warms up 3D Three.js VFX shaders & post-processing passes at game start
 * to eliminate mid-combat frame hitches.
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

      report(8, 'Loading Enemy Sprites & Asset Manifest...');
      await nextFrame();

      // 1. Load external manifest & chroma-keyed enemy sprite sheets in parallel
      const manifestPromise = assetManager
        ? assetManager.loadManifest('./assets/asset-manifest.json').catch(() => null)
        : Promise.resolve(null);
      const spritePromise = enemyManager?.texturesPromise || Promise.resolve();

      await Promise.all([manifestPromise, spritePromise]);
      hud?.renderAssetSlots?.();
      report(34, 'Pre-rendering Canvas2D VFX Glow & Blood Stamps...');
      await nextFrame();

      // 2. Wait briefly for web fonts & pre-build Canvas2D VFX offscreen sprite stamps
      const fontReady = document.fonts?.ready
        ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))])
        : Promise.resolve();
      await fontReady;
      hud?.preloadVfxCaches?.();

      report(58, 'Compiling 3D Particle, Slash & Ghost Shaders...');
      await nextFrame();

      // 3. Pre-compile 3D VFX materials & shader variants (opaque + transparent ghost + additive VFX)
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

        // First compile with opaque knight materials + active additive VFX rings/auras
        knight?.setVfxWarmupState?.(true, false);
        arena?.setVfxWarmupState?.(true);
        soulSiphon?.setWarmupState?.(true);
        if (soulEchoMesh?.root) {
          soulEchoMesh.root.visible = true;
        }
        renderer.compile(scene, camera);

        report(76, 'Warming Up Dodge I-Frame & Boss Aura Shaders...');
        await nextFrame();

        // Second compile with transparent ghost knight materials (eliminates first dodge-roll hitch)
        knight?.setVfxWarmupState?.(true, true);
        enemyManager?.warmupVfx?.(renderer, camera);
        renderer.compile(scene, camera);

        report(90, 'Priming Bloom & Post-Processing Pipeline...');
        await nextFrame();

        // 4. Execute one silent composer warmup render so Bloom FBOs & ShaderPass compile on GPU
        if (composer) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      } finally {
        // Restore clean initial state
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
