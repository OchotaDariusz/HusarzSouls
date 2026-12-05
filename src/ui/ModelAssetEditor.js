import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  createEditableHumanoidProxy,
  ensureSkeletonForModel,
  inspectModelSkeleton,
  matchModelToAttachedObject,
  rotateModelAndBake,
} from '../assets/AutoRigBuilder.js';
import { autoGenerateModelTextures } from '../assets/ProceduralTextureGenerator.js';

function createEditableWorldTerrainProxy() {
  const group = new THREE.Group();
  group.name = 'Citadel_Terrain_Proxy';

  const geo = new THREE.CylinderGeometry(36, 38, 1.4, 48, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0) {
      const r = Math.hypot(x, z);
      const wave = Math.sin(x * 0.25) * Math.cos(z * 0.25) * 0.28;
      const rim = r > 22 ? Math.sin(r * 0.35) * 0.45 : 0;
      pos.setY(i, y + wave + rim);
    }
  }
  geo.computeVertexNormals();

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    roughness: 0.88,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geo, floorMat);
  mesh.name = 'Citadel_Ground_Surface';
  mesh.position.y = -0.7;
  mesh.receiveShadow = true;
  group.add(mesh);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x6f583c,
    roughness: 0.72,
    metalness: 0.22,
  });
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(18, 0.45, 8, 48), ringMat);
  innerRing.name = 'Arena_Border_Ring';
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.08;
  group.add(innerRing);

  return group;
}

function getAllMeshes(root) {
  const meshes = [];
  if (!root) return meshes;
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  return meshes;
}

function getAllMaterials(root, scopeMesh = null) {
  const seen = new Set();
  const list = [];
  const targets = scopeMesh ? [scopeMesh] : getAllMeshes(root);
  for (const m of targets) {
    if (!m.material) continue;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (mat && !seen.has(mat)) {
        seen.add(mat);
        list.push(mat);
      }
    }
  }
  return list;
}

function makeUniqueEditorMaterials(root) {
  if (!root) return;
  const clonedCache = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const cloneOne = (m) => {
      if (clonedCache.has(m)) return clonedCache.get(m);
      const next = m.clone();
      delete next.onBeforeCompile;
      delete next.customProgramCacheKey;
      next.needsUpdate = true;
      clonedCache.set(m, next);
      return next;
    };
    obj.material = Array.isArray(obj.material)
      ? obj.material.map(cloneOne)
      : cloneOne(obj.material);
  });
}

function formatTargetLabel(target) {
  if (target === 'player') return 'Main Character (Husar)';
  if (target === 'enemy:cultist') return 'Enemy: Hollow Cultist';
  if (target === 'enemy:boss') return 'Boss: Arch-Hollow Prelate';
  if (target === 'world:shape') return 'World Map Shape / Surface';
  return target;
}

export function createModelAssetEditor({
  assetManager,
  loadingScreen,
  onApplied,
  onOpen,
  onClose,
  onLog,
}) {
  const modalEl = document.getElementById('model-editor-modal');
  const btnCloseEl = document.getElementById('btn-close-model-editor');
  const targetSelectEl = document.getElementById('me-target-select');
  const rigBadgeEl = document.getElementById('me-rig-badge');
  const statsBadgeEl = document.getElementById('me-stats-badge');
  const feedbackEl = document.getElementById('me-feedback');
  const sourceInputEl = document.getElementById('me-source-name');

  const viewportHostEl = document.getElementById('me-viewport-host');
  const fileInputEl = document.getElementById('me-file-input');
  const texFileInputEl = document.getElementById('me-tex-file-input');

  const btnImportEl = document.getElementById('me-btn-import');
  const btnProxyEl = document.getElementById('me-btn-proxy');
  const btnReloadEl = document.getElementById('me-btn-reload');
  const btnAutoRigHeaderEl = document.getElementById('me-btn-autorig-top');
  const btnAutoRigTabEl = document.getElementById('me-btn-autorig');
  const btnApplyEl = document.getElementById('me-btn-apply');
  const btnExportEl = document.getElementById('me-btn-export');

  const btnToggleSkeletonEl = document.getElementById('me-btn-toggle-skeleton');
  const btnToggleWireEl = document.getElementById('me-btn-toggle-wire');
  const btnToggleBoundsEl = document.getElementById('me-btn-toggle-bounds');
  const btnToggleTurnEl = document.getElementById('me-btn-toggle-turntable');
  const btnFrameCameraEl = document.getElementById('me-btn-frame');

  const outlinerListEl = document.getElementById('me-outliner-list');
  const tabBtns = Array.from(document.querySelectorAll('.me-tab-btn'));
  const tabPanels = Array.from(document.querySelectorAll('.me-tab-panel'));

  // Transform controls
  const transformScopeEl = document.getElementById('me-transform-scope');
  const posXEl = document.getElementById('me-pos-x');
  const posYEl = document.getElementById('me-pos-y');
  const posZEl = document.getElementById('me-pos-z');
  const rotXEl = document.getElementById('me-rot-x');
  const rotYEl = document.getElementById('me-rot-y');
  const rotZEl = document.getElementById('me-rot-z');
  const scaleUniformEl = document.getElementById('me-scale-uniform');
  const scaleXEl = document.getElementById('me-scale-x');
  const scaleYEl = document.getElementById('me-scale-y');
  const scaleZEl = document.getElementById('me-scale-z');
  const btnGroundEl = document.getElementById('me-btn-ground');
  const btnCenterEl = document.getElementById('me-btn-center');
  const btnFitHeightEl = document.getElementById('me-btn-fit-height');
  const btnResetTransformEl = document.getElementById('me-btn-reset-transform');
  const btnRotYMinus90El = document.getElementById('me-rot-y-minus90');
  const btnRotYPlus90El = document.getElementById('me-rot-y-plus90');
  const btnRotY180El = document.getElementById('me-rot-y-180');
  const btnRotXUprightEl = document.getElementById('me-rot-x-upright');
  const btnMatchAttachedEl = document.getElementById('me-btn-match-attached');
  const btnMatchRefitEl = document.getElementById('me-btn-match-refit');
  const btnMatchSkeletonEl = document.getElementById('me-btn-match-skeleton');

  // Material controls
  const matScopeAllEl = document.getElementById('me-mat-scope-all');
  const matColorEl = document.getElementById('me-mat-color');
  const matEmissiveEl = document.getElementById('me-mat-emissive');
  const matEmissiveIntEl = document.getElementById('me-mat-emissive-int');
  const matEmissiveValEl = document.getElementById('me-mat-emissive-val');
  const matRoughnessEl = document.getElementById('me-mat-roughness');
  const matRoughnessValEl = document.getElementById('me-mat-roughness-val');
  const matMetalnessEl = document.getElementById('me-mat-metalness');
  const matMetalnessValEl = document.getElementById('me-mat-metalness-val');
  const matOpacityEl = document.getElementById('me-mat-opacity');
  const matOpacityValEl = document.getElementById('me-mat-opacity-val');
  const matDoubleSideEl = document.getElementById('me-mat-doubleside');
  const matFlatShadeEl = document.getElementById('me-mat-flat');
  const btnAutoGenTexEl = document.getElementById('me-btn-autogen-tex');
  const texPickBtns = Array.from(document.querySelectorAll('[data-me-tex-upload]'));
  const texClearBtns = Array.from(document.querySelectorAll('[data-me-tex-clear]'));

  // Skeleton & animation controls
  const rigDiagEl = document.getElementById('me-rig-diag');
  const boneSelectEl = document.getElementById('me-bone-select');
  const boneRotXEl = document.getElementById('me-bone-rx');
  const boneRotYEl = document.getElementById('me-bone-ry');
  const boneRotZEl = document.getElementById('me-bone-rz');
  const boneRotXValEl = document.getElementById('me-bone-rx-val');
  const boneRotYValEl = document.getElementById('me-bone-ry-val');
  const boneRotZValEl = document.getElementById('me-bone-rz-val');
  const btnResetBoneEl = document.getElementById('me-btn-reset-bone');
  const btnResetPoseEl = document.getElementById('me-btn-reset-pose');

  const animClipSelectEl = document.getElementById('me-anim-clip');
  const btnAnimPlayEl = document.getElementById('me-anim-play');
  const btnAnimStopEl = document.getElementById('me-anim-stop');
  const animSpeedEl = document.getElementById('me-anim-speed');
  const animSpeedValEl = document.getElementById('me-anim-speed-val');

  let openState = false;
  let activeTarget = 'player';
  let activeTab = 'transform';
  let activeModelRoot = null;
  let activeAnimations = [];
  let activeSourceName = 'HusarKnight_Edited.glb';
  let selectedNode = null;
  let selectedBone = null;
  let applyMatToAll = false;
  let pendingTexSlot = 'color';

  let showSkeleton = true;
  let showWireframe = false;
  let showBounds = false;
  let turntable = false;

  // Dedicated Three.js Studio Viewport
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let modelStage = null;
  let skeletonHelper = null;
  let boxHelper = null;
  let heightRefRing = null;
  let mixer = null;
  let currentAction = null;
  let animPlaying = false;
  let animSpeed = 1.0;
  let rafId = 0;
  let lastTs = 0;
  let feedbackTimer = null;

  const raycaster = new THREE.Raycaster();
  const pointerDownPos = new THREE.Vector2();
  const texLoader = new THREE.TextureLoader();

  function showFeedback(message, tone = 'info') {
    if (!feedbackEl) return;
    if (!message) {
      feedbackEl.classList.add('hidden');
      feedbackEl.textContent = '';
      return;
    }
    feedbackEl.classList.remove('hidden', 'is-error', 'is-gold');
    if (tone === 'error') feedbackEl.classList.add('is-error');
    else if (tone === 'gold') feedbackEl.classList.add('is-gold');
    feedbackEl.textContent = message;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedbackEl.classList.add('hidden');
    }, 4500);
  }

  function initViewportIfNeeded() {
    if (renderer || !viewportHostEl) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0b11);
    scene.fog = new THREE.FogExp2(0x0c0b11, 0.014);

    const w = Math.max(320, viewportHostEl.clientWidth || 640);
    const h = Math.max(260, viewportHostEl.clientHeight || 480);

    camera = new THREE.PerspectiveCamera(44, w / h, 0.05, 400);
    camera.position.set(2.3, 1.85, 3.2);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = 'me-canvas';
    viewportHostEl.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.45;
    controls.maxDistance = 160;
    controls.target.set(0, 0.95, 0);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xdbe8ff, 0x2b221a, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe9cc, 2.2);
    keyLight.position.set(4.5, 7.5, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 45;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6cd8ff, 1.35);
    rimLight.position.set(-5.0, 4.2, -4.8);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xffb66b, 0.8, 25);
    fillLight.position.set(0, 1.4, 3.8);
    scene.add(fillLight);

    // Studio Grid & Floor Shadow Catcher
    const grid = new THREE.GridHelper(16, 16, 0x8b6a3b, 0x27232d);
    grid.position.y = 0.002;
    scene.add(grid);

    const groundPlane = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({ color: 0x110f17, roughness: 0.94, metalness: 0.05 })
    );
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);

    heightRefRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x52d6ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      })
    );
    heightRefRing.rotation.x = -Math.PI / 2;
    heightRefRing.position.y = 0.008;
    scene.add(heightRefRing);

    modelStage = new THREE.Group();
    modelStage.name = 'EditorModelStage';
    scene.add(modelStage);

    // Pointer click raycasting for mesh selection (ignoring OrbitControls drags)
    renderer.domElement.addEventListener('pointerdown', (e) => {
      pointerDownPos.set(e.clientX, e.clientY);
    });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !activeModelRoot) return;
      const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (distMoved > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(getAllMeshes(activeModelRoot), false);
      if (hits.length > 0) {
        selectSceneNode(hits[0].object);
      }
    });

    // Drag & Drop 3D / Texture files directly onto the 3D Viewport
    viewportHostEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      viewportHostEl.classList.add('is-dragover');
    });
    viewportHostEl.addEventListener('dragleave', () => {
      viewportHostEl.classList.remove('is-dragover');
    });
    viewportHostEl.addEventListener('drop', (e) => {
      e.preventDefault();
      viewportHostEl.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) {
        handleImportFiles(e.dataTransfer.files);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => scheduleViewportResize());
      ro.observe(viewportHostEl);
    }
    window.addEventListener('resize', scheduleViewportResize);
  }

  let resizeRafId = 0;
  let lastViewportW = 0;
  let lastViewportH = 0;

  function scheduleViewportResize() {
    if (resizeRafId) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = 0;
      resizeViewport();
    });
  }

  function resizeViewport() {
    if (!renderer || !camera || !viewportHostEl || !openState) return;
    const rawW = viewportHostEl.clientWidth;
    const rawH = viewportHostEl.clientHeight;
    if (rawW <= 0 || rawH <= 0) return;
    const w = Math.max(240, rawW);
    const h = Math.max(220, rawH);
    if (w === lastViewportW && h === lastViewportH) return;
    lastViewportW = w;
    lastViewportH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function startRenderLoop() {
    if (rafId) return;
    lastTs = performance.now();
    const tick = (now) => {
      if (!openState) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;

      if (mixer && animPlaying) {
        mixer.update(dt * animSpeed);
      }
      if (turntable && modelStage) {
        modelStage.rotation.y += dt * 0.55;
      }
      if (boxHelper && boxHelper.visible) {
        boxHelper.update();
      }
      controls?.update();
      renderer?.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopRenderLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function disposeHelpers() {
    if (skeletonHelper) {
      scene?.remove(skeletonHelper);
      skeletonHelper.dispose?.();
      skeletonHelper = null;
    }
    if (boxHelper) {
      scene?.remove(boxHelper);
      boxHelper.dispose?.();
      boxHelper = null;
    }
  }

  function rebuildHelpers() {
    disposeHelpers();
    if (!scene || !activeModelRoot) return;

    const skelInfo = inspectModelSkeleton(activeModelRoot);
    if (skelInfo.hasSkeleton) {
      skeletonHelper = new THREE.SkeletonHelper(activeModelRoot);
      if (Array.isArray(skeletonHelper.material)) {
        for (const m of skeletonHelper.material) {
          m.depthTest = false;
          m.transparent = true;
          m.opacity = 0.92;
        }
      } else if (skeletonHelper.material) {
        skeletonHelper.material.depthTest = false;
        skeletonHelper.material.transparent = true;
        skeletonHelper.material.opacity = 0.92;
        skeletonHelper.material.linewidth = 2;
      }
      skeletonHelper.renderOrder = 999;
      skeletonHelper.visible = showSkeleton;
      scene.add(skeletonHelper);
    }

    boxHelper = new THREE.BoxHelper(activeModelRoot, 0xffd27a);
    boxHelper.visible = showBounds;
    scene.add(boxHelper);

    btnToggleSkeletonEl?.classList.toggle('is-active', showSkeleton && Boolean(skeletonHelper));
    btnToggleWireEl?.classList.toggle('is-active', showWireframe);
    btnToggleBoundsEl?.classList.toggle('is-active', showBounds);
    btnToggleTurnEl?.classList.toggle('is-active', turntable);
  }

  function applyWireframeFlag() {
    if (!activeModelRoot) return;
    for (const mat of getAllMaterials(activeModelRoot, null)) {
      mat.wireframe = showWireframe;
      mat.needsUpdate = true;
    }
  }

  function frameCameraToModel() {
    if (!camera || !controls || !activeModelRoot) return;
    activeModelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(activeModelRoot);
    if (box.isEmpty()) return;

    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(0.8, size.x, size.y, size.z);
    const dist = maxDim * 1.85;

    controls.target.copy(center);
    camera.position.set(
      center.x + dist * 0.62,
      center.y + Math.max(0.45, size.y * 0.28),
      center.z + dist * 0.88
    );
    controls.update();
  }

  function resetAnimationPoseCleanly() {
    if (mixer) {
      mixer.stopAllAction();
      currentAction = null;
    }
    animPlaying = false;
    updateAnimPlayButton();

    if (activeModelRoot) {
      const info = inspectModelSkeleton(activeModelRoot);
      const resetSkels = new Set();
      for (const sm of info.skinnedMeshes) {
        if (sm.skeleton && !resetSkels.has(sm.skeleton)) {
          resetSkels.add(sm.skeleton);
          sm.skeleton.pose();
        }
      }
      // Also zero custom bone offsets if unbound Bones exist
      if (resetSkels.size === 0 && info.bones.length > 0) {
        // Leave geometry-driven bind pose untouched when unbound
      }
      activeModelRoot.updateMatrixWorld(true);
    }
    syncBoneInputs();
  }

  function setupAnimationMixer() {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
      mixer = null;
      currentAction = null;
    }
    animPlaying = false;
    updateAnimPlayButton();

    if (!activeModelRoot || activeAnimations.length === 0) {
      refreshAnimClipList();
      return;
    }

    mixer = new THREE.AnimationMixer(activeModelRoot);
    refreshAnimClipList();
  }

  function refreshAnimClipList() {
    if (!animClipSelectEl) return;
    animClipSelectEl.innerHTML = '';
    if (!activeAnimations || activeAnimations.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No animation clips (Auto-Rig to generate)';
      animClipSelectEl.appendChild(opt);
      animClipSelectEl.disabled = true;
      if (btnAnimPlayEl) btnAnimPlayEl.disabled = true;
      if (btnAnimStopEl) btnAnimStopEl.disabled = true;
      return;
    }

    animClipSelectEl.disabled = false;
    if (btnAnimPlayEl) btnAnimPlayEl.disabled = false;
    if (btnAnimStopEl) btnAnimStopEl.disabled = false;

    activeAnimations.forEach((clip, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${clip.name || `Clip ${idx + 1}`} (${clip.duration.toFixed(2)}s)`;
      animClipSelectEl.appendChild(opt);
    });
  }

  function updateAnimPlayButton() {
    if (!btnAnimPlayEl) return;
    btnAnimPlayEl.textContent = animPlaying ? 'PAUSE CLIP' : 'PLAY CLIP';
    btnAnimPlayEl.classList.toggle('is-active', animPlaying);
  }

  function playSelectedClip() {
    if (!mixer || activeAnimations.length === 0) return;
    const idx = Math.max(0, Math.min(activeAnimations.length - 1, Number(animClipSelectEl?.value) || 0));
    const clip = activeAnimations[idx];
    if (!clip) return;

    if (currentAction && currentAction.getClip() === clip) {
      animPlaying = !animPlaying;
      currentAction.paused = !animPlaying;
      updateAnimPlayButton();
      return;
    }

    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    currentAction = action;
    animPlaying = true;
    updateAnimPlayButton();
  }

  function selectSceneNode(node) {
    selectedNode = node || activeModelRoot;
    renderOutliner();
    syncTransformInputs();
    syncMaterialInputs();
  }

  function selectBoneNode(bone) {
    selectedBone = bone || null;
    if (boneSelectEl && selectedBone) {
      const idx = inspectModelSkeleton(activeModelRoot).bones.indexOf(selectedBone);
      if (idx >= 0) boneSelectEl.value = String(idx);
    }
    renderOutliner();
    syncBoneInputs();
  }

  function renderOutliner() {
    if (!outlinerListEl) return;
    outlinerListEl.innerHTML = '';
    if (!activeModelRoot) {
      const empty = document.createElement('div');
      empty.className = 'asset-log-empty';
      empty.textContent = 'No 3D object loaded.';
      outlinerListEl.appendChild(empty);
      return;
    }

    const addEntry = (label, badgeText, isSelected, onClick, isBone = false) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `me-outliner-item${isSelected ? ' is-selected' : ''}${isBone ? ' is-bone' : ''}`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'me-outliner-name';
      nameSpan.textContent = label;
      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'me-outliner-kind';
      badgeSpan.textContent = badgeText;
      btn.appendChild(nameSpan);
      btn.appendChild(badgeSpan);
      btn.addEventListener('click', onClick);
      outlinerListEl.appendChild(btn);
    };

    addEntry(
      activeModelRoot.name || 'ModelRoot',
      'ROOT',
      selectedNode === activeModelRoot,
      () => selectSceneNode(activeModelRoot)
    );

    const meshes = getAllMeshes(activeModelRoot);
    meshes.forEach((mesh, idx) => {
      addEntry(
        mesh.name || `Mesh_${idx + 1}`,
        mesh.isSkinnedMesh ? 'SKINNED' : 'MESH',
        selectedNode === mesh,
        () => selectSceneNode(mesh)
      );
    });

    const bones = inspectModelSkeleton(activeModelRoot).bones;
    bones.forEach((bone, idx) => {
      addEntry(
        `↳ ${bone.name || `Bone_${idx + 1}`}`,
        'BONE',
        selectedBone === bone,
        () => {
          selectBoneNode(bone);
          switchTab('skeleton');
        },
        true
      );
    });
  }

  function updateSkeletonStatusAndDiagnostics() {
    const info = inspectModelSkeleton(activeModelRoot);
    const meshes = getAllMeshes(activeModelRoot);
    let vertCount = 0;
    for (const m of meshes) {
      vertCount += m.geometry?.attributes?.position?.count || 0;
    }

    if (rigBadgeEl) {
      rigBadgeEl.classList.remove('is-auto', 'is-native', 'is-none');
      if (!activeModelRoot || meshes.length === 0) {
        rigBadgeEl.textContent = 'NO MESH';
        rigBadgeEl.classList.add('is-none');
      } else if (info.hasSkeleton) {
        if (info.isAutoRigged) {
          rigBadgeEl.textContent = `AUTO-RIGGED · ${info.bones.length} BONES`;
          rigBadgeEl.classList.add('is-auto');
        } else {
          rigBadgeEl.textContent = `NATIVE RIG · ${info.bones.length} BONES`;
          rigBadgeEl.classList.add('is-native');
        }
      } else {
        rigBadgeEl.textContent = 'UNRIGGED STATIC MESH';
        rigBadgeEl.classList.add('is-none');
      }
    }

    if (statsBadgeEl) {
      statsBadgeEl.textContent = `${meshes.length} MESHES · ${vertCount.toLocaleString()} VERTS · ${activeAnimations.length} CLIPS`;
    }

    if (btnAutoRigHeaderEl) {
      btnAutoRigHeaderEl.textContent = info.hasSkeleton
        ? 'REBUILD SKELETON'
        : 'AUTO-GENERATE SKELETON';
      btnAutoRigHeaderEl.disabled = activeTarget === 'world:shape' || meshes.length === 0;
    }
    if (btnAutoRigTabEl) {
      btnAutoRigTabEl.textContent = info.hasSkeleton
        ? 'REBUILD 17-BONE HUMANOID SKELETON'
        : 'AUTO-GENERATE 17-BONE SKELETON';
      btnAutoRigTabEl.disabled = meshes.length === 0;
    }

    if (rigDiagEl) {
      if (!activeModelRoot) {
        rigDiagEl.textContent = 'No model loaded.';
      } else if (info.hasSkeleton) {
        rigDiagEl.textContent = `${info.isAutoRigged ? 'Auto-Generated Humanoid Rig' : 'Existing Native Rig'} · ${info.bones.length} Bones · ${info.skinnedMeshes.length} SkinnedMesh(es) · ${activeAnimations.length} Clip(s)`;
      } else {
        rigDiagEl.textContent =
          activeTarget === 'world:shape'
            ? 'World terrain surfaces normally remain static meshes (no skeleton required).'
            : 'No skeleton detected yet. Click Auto-Generate Skeleton to bind a 17-bone humanoid rig & combat clips!';
      }
    }

    if (boneSelectEl) {
      boneSelectEl.innerHTML = '';
      if (info.bones.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No bones in model';
        boneSelectEl.appendChild(opt);
        boneSelectEl.disabled = true;
        selectedBone = null;
      } else {
        boneSelectEl.disabled = false;
        info.bones.forEach((b, idx) => {
          const opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = b.name || `Bone_${idx + 1}`;
          boneSelectEl.appendChild(opt);
        });
        if (!selectedBone || !info.bones.includes(selectedBone)) {
          selectedBone = info.bones[0];
        }
        const curIdx = info.bones.indexOf(selectedBone);
        if (curIdx >= 0) boneSelectEl.value = String(curIdx);
      }
    }
    syncBoneInputs();
  }

  function getActiveTransformNode() {
    const scope = transformScopeEl?.value || 'root';
    if (scope === 'selected' && selectedNode && selectedNode !== activeModelRoot && !selectedNode.isBone) {
      return selectedNode;
    }
    return activeModelRoot;
  }

  function syncTransformInputs() {
    const node = getActiveTransformNode();
    if (!node) return;
    if (posXEl) posXEl.value = node.position.x.toFixed(2);
    if (posYEl) posYEl.value = node.position.y.toFixed(2);
    if (posZEl) posZEl.value = node.position.z.toFixed(2);
    if (rotXEl) rotXEl.value = Math.round(THREE.MathUtils.radToDeg(node.rotation.x));
    if (rotYEl) rotYEl.value = Math.round(THREE.MathUtils.radToDeg(node.rotation.y));
    if (rotZEl) rotZEl.value = Math.round(THREE.MathUtils.radToDeg(node.rotation.z));
    if (scaleUniformEl) scaleUniformEl.value = ((node.scale.x + node.scale.y + node.scale.z) / 3).toFixed(2);
    if (scaleXEl) scaleXEl.value = node.scale.x.toFixed(2);
    if (scaleYEl) scaleYEl.value = node.scale.y.toFixed(2);
    if (scaleZEl) scaleZEl.value = node.scale.z.toFixed(2);
  }

  function syncMaterialInputs() {
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const mats = getAllMaterials(activeModelRoot, scopeMesh);
    const mat = mats[0];
    if (!mat) return;

    if (matColorEl && mat.color) matColorEl.value = `#${mat.color.getHexString()}`;
    if (matEmissiveEl && mat.emissive) matEmissiveEl.value = `#${mat.emissive.getHexString()}`;
    const emInt = typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0;
    if (matEmissiveIntEl) matEmissiveIntEl.value = emInt.toFixed(2);
    if (matEmissiveValEl) matEmissiveValEl.textContent = emInt.toFixed(2);

    const rough = typeof mat.roughness === 'number' ? mat.roughness : 0.65;
    if (matRoughnessEl) matRoughnessEl.value = rough.toFixed(2);
    if (matRoughnessValEl) matRoughnessValEl.textContent = rough.toFixed(2);

    const metal = typeof mat.metalness === 'number' ? mat.metalness : 0.25;
    if (matMetalnessEl) matMetalnessEl.value = metal.toFixed(2);
    if (matMetalnessValEl) matMetalnessValEl.textContent = metal.toFixed(2);

    const opac = typeof mat.opacity === 'number' ? mat.opacity : 1;
    if (matOpacityEl) matOpacityEl.value = opac.toFixed(2);
    if (matOpacityValEl) matOpacityValEl.textContent = opac.toFixed(2);

    if (matDoubleSideEl) matDoubleSideEl.checked = mat.side === THREE.DoubleSide;
    if (matFlatShadeEl) matFlatShadeEl.checked = Boolean(mat.flatShading);
  }

  function syncBoneInputs() {
    const disabled = !selectedBone;
    if (boneRotXEl) boneRotXEl.disabled = disabled;
    if (boneRotYEl) boneRotYEl.disabled = disabled;
    if (boneRotZEl) boneRotZEl.disabled = disabled;
    if (btnResetBoneEl) btnResetBoneEl.disabled = disabled;
    if (!selectedBone) {
      if (boneRotXValEl) boneRotXValEl.textContent = '0°';
      if (boneRotYValEl) boneRotYValEl.textContent = '0°';
      if (boneRotZValEl) boneRotZValEl.textContent = '0°';
      return;
    }
    const dx = Math.round(THREE.MathUtils.radToDeg(selectedBone.rotation.x));
    const dy = Math.round(THREE.MathUtils.radToDeg(selectedBone.rotation.y));
    const dz = Math.round(THREE.MathUtils.radToDeg(selectedBone.rotation.z));
    if (boneRotXEl) boneRotXEl.value = String(dx);
    if (boneRotYEl) boneRotYEl.value = String(dy);
    if (boneRotZEl) boneRotZEl.value = String(dz);
    if (boneRotXValEl) boneRotXValEl.textContent = `${dx}°`;
    if (boneRotYValEl) boneRotYValEl.textContent = `${dy}°`;
    if (boneRotZValEl) boneRotZValEl.textContent = `${dz}°`;
  }

  function setActiveModel(modelScene, animations = [], sourceName = '3D Model') {
    if (!modelStage) return;
    resetAnimationPoseCleanly();
    while (modelStage.children.length > 0) {
      modelStage.remove(modelStage.children[0]);
    }
    modelStage.rotation.set(0, 0, 0);

    activeModelRoot = modelScene;
    activeAnimations = Array.isArray(animations) ? animations : [];
    activeSourceName = sourceName || formatTargetLabel(activeTarget);
    if (sourceInputEl) sourceInputEl.value = activeSourceName;

    if (activeModelRoot) {
      makeUniqueEditorMaterials(activeModelRoot);
      activeModelRoot.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      modelStage.add(activeModelRoot);
      if (heightRefRing) {
        heightRefRing.visible = activeTarget !== 'world:shape';
        const ringScale = activeTarget === 'enemy:boss' ? 1.35 : 0.95;
        heightRefRing.scale.setScalar(ringScale);
      }
      applyWireframeFlag();
    }

    selectedNode = activeModelRoot;
    selectedBone = null;

    setupAnimationMixer();
    updateSkeletonStatusAndDiagnostics();
    rebuildHelpers();
    renderOutliner();
    syncTransformInputs();
    syncMaterialInputs();
    frameCameraToModel();
  }

  function loadTargetFromGameOrProxy(target) {
    activeTarget = target;
    if (targetSelectEl) targetSelectEl.value = target;

    const existing = assetManager?.getSlotModelPayload?.(target);
    if (existing?.scene) {
      setActiveModel(
        existing.scene,
        existing.animations || [],
        existing.sourceName || formatTargetLabel(target)
      );
      showFeedback(`Loaded active model for ${formatTargetLabel(target)}.`, 'info');
      return;
    }

    if (target === 'world:shape') {
      const terrain = createEditableWorldTerrainProxy();
      setActiveModel(terrain, [], 'Citadel_Terrain_Custom.glb');
      showFeedback('Loaded editable Citadel terrain surface proxy.', 'info');
    } else {
      const variant =
        target === 'enemy:boss' ? 'boss' : target === 'enemy:cultist' ? 'cultist' : 'player';
      const proxy = createEditableHumanoidProxy(variant);
      setActiveModel(proxy, [], `${proxy.name}.glb`);
      showFeedback(
        `No custom model attached yet — loaded editable ${variant} 3D proxy. Click "Auto-Generate Skeleton" to rig it!`,
        'info'
      );
    }
  }

  async function runAutoRig(forceRebuild = true) {
    if (!activeModelRoot) return;
    const execute = (update) => {
      resetAnimationPoseCleanly();
      update?.({ progress: 35, status: 'Scanning mesh bounds & limb proportions...' });

      const result = ensureSkeletonForModel(activeModelRoot, {
        target: activeTarget,
        animations: activeAnimations,
        forceRebuild,
      });

      if (!result.rigged && !result.alreadyHasSkeleton) {
        showFeedback('No mesh geometry found to build a skeleton.', 'error');
        return;
      }

      update?.({ progress: 82, status: 'Binding 17-bone hierarchy & animation clips...' });
      activeAnimations = result.animations || activeAnimations;
      selectedNode = activeModelRoot;
      setupAnimationMixer();
      updateSkeletonStatusAndDiagnostics();
      rebuildHelpers();
      renderOutliner();
      syncTransformInputs();
      syncMaterialInputs();

      const msg = `Generated ${result.boneCount}-bone humanoid skeleton & ${activeAnimations.length} animation clips!`;
      showFeedback(msg, 'gold');
      onLog?.(`🦴 Editor: ${msg} (${activeSourceName})`, 'special');
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: 'SKELETON AUTO-RIGGER',
          title: 'GENERATING 17-BONE RIG',
          status: 'Analyzing mesh geometry & joints...',
          progress: 12,
          theme: 'cyan',
          minDurationMs: 220,
        },
        execute
      );
    } else {
      execute();
    }
  }

  async function handleImportFiles(fileList) {
    if (!fileList || fileList.length === 0 || !assetManager?.loadRawFilesForEditor) return;
    const execute = async (update) => {
      try {
        update?.({ progress: 24, status: `Loading ${fileList.length} selected file(s)...` });
        const loaded = await assetManager.loadRawFilesForEditor(fileList, activeTarget);
        if (!loaded?.scene) {
          showFeedback(
            'Please select a valid 3D model (.glb, .gltf, .obj, .fbx). Textures are auto-generated if missing.',
            'error'
          );
          return;
        }
        update?.({
          progress: 76,
          status: `Building studio scene & auto-generating textures for "${loaded.sourceName}"...`,
        });
        setActiveModel(loaded.scene, loaded.animations || [], loaded.sourceName);
        if (renderer && scene && camera) {
          renderer.compile(scene, camera);
        }
        const info = inspectModelSkeleton(loaded.scene);
        const texSummary =
          loaded.autoTexInfo?.updatedMaterials > 0
            ? ` Auto-generated PBR textures for ${loaded.autoTexInfo.updatedMaterials} material(s).`
            : '';
        if (!info.hasSkeleton && activeTarget !== 'world:shape') {
          showFeedback(
            `Imported "${loaded.sourceName}" (static mesh).${texSummary} Click Auto-Generate Skeleton or Apply to Game to auto-rig it!`,
            'gold'
          );
        } else {
          showFeedback(`Imported "${loaded.sourceName}" into 3D Editor.${texSummary}`, 'info');
        }
      } catch (err) {
        console.error('[ModelAssetEditor] Import failed:', err);
        showFeedback(`Import failed: ${err?.message || 'Unable to parse 3D file'}`, 'error');
      }
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: '3D ASSET IMPORT',
          title: 'LOADING 3D MODEL FILE',
          status: 'Parsing geometry, auto-generating textures & animations...',
          progress: 10,
          theme: 'cyan',
          minDurationMs: 260,
        },
        execute
      );
    } else {
      await execute();
    }
  }

  function cloneCleanPayloadForOutput() {
    if (!activeModelRoot) return null;
    resetAnimationPoseCleanly();
    // Temporarily disable wireframe before exporting/applying to game
    const prevWire = showWireframe;
    if (prevWire) {
      showWireframe = false;
      applyWireframeFlag();
    }
    const cleanScene = SkeletonUtils.clone(activeModelRoot);
    const cleanAnims = (activeAnimations || []).map((c) => c.clone());
    if (prevWire) {
      showWireframe = true;
      applyWireframeFlag();
    }
    return {
      scene: cleanScene,
      animations: cleanAnims,
      sourceName: (sourceInputEl?.value || activeSourceName || 'edited-model').trim(),
    };
  }

  function switchTab(tabId) {
    activeTab = tabId;
    for (const btn of tabBtns) {
      btn.classList.toggle('is-active', btn.dataset.meTab === tabId);
    }
    for (const panel of tabPanels) {
      panel.classList.toggle('hidden', panel.dataset.mePanel !== tabId);
    }
  }

  // Bind UI Events
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.meTab || 'transform'));
  });

  btnCloseEl?.addEventListener('click', () => close());

  async function switchTargetWithLoading(nextTarget) {
    const label = formatTargetLabel(nextTarget);
    const run = (update) => {
      update?.({ progress: 45, status: `Loading ${label}...` });
      loadTargetFromGameOrProxy(nextTarget);
      if (renderer && scene && camera) {
        renderer.compile(scene, camera);
      }
    };
    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: '3D MODEL STUDIO',
          title: 'LOADING MODEL SLOT',
          status: `Preparing ${label}...`,
          progress: 15,
          theme: 'cyan',
          minDurationMs: 200,
        },
        run
      );
    } else {
      run();
    }
  }

  targetSelectEl?.addEventListener('change', (e) => {
    switchTargetWithLoading(e.target.value);
  });

  btnImportEl?.addEventListener('click', () => fileInputEl?.click());
  fileInputEl?.addEventListener('change', (e) => {
    handleImportFiles(e.target.files);
    e.target.value = '';
  });

  btnProxyEl?.addEventListener('click', () => {
    if (activeTarget === 'world:shape') {
      const terrain = createEditableWorldTerrainProxy();
      setActiveModel(terrain, [], 'Citadel_Terrain_Proxy.glb');
      showFeedback('Loaded clean Citadel Terrain 3D proxy.', 'info');
    } else {
      const variant =
        activeTarget === 'enemy:boss'
          ? 'boss'
          : activeTarget === 'enemy:cultist'
            ? 'cultist'
            : 'player';
      const proxy = createEditableHumanoidProxy(variant);
      setActiveModel(proxy, [], `${proxy.name}.glb`);
      showFeedback(`Loaded unrigged ${variant} 3D humanoid proxy.`, 'info');
    }
  });

  btnReloadEl?.addEventListener('click', () => switchTargetWithLoading(activeTarget));

  btnAutoRigHeaderEl?.addEventListener('click', () => runAutoRig(true));
  btnAutoRigTabEl?.addEventListener('click', () => runAutoRig(true));

  btnApplyEl?.addEventListener('click', async () => {
    const execute = (update) => {
      update?.({ progress: 28, status: 'Preparing clean geometry & skeleton payload...' });
      const payload = cloneCleanPayloadForOutput();
      if (!payload) return;
      update?.({ progress: 70, status: `Binding to ${formatTargetLabel(activeTarget)}...` });
      const res = assetManager?.applyEditedModel?.(activeTarget, payload);
      if (res?.ok) {
        if (
          res.skeletonSummary &&
          !inspectModelSkeleton(activeModelRoot).hasSkeleton &&
          activeTarget !== 'world:shape'
        ) {
          const rigResult = ensureSkeletonForModel(activeModelRoot, {
            target: activeTarget,
            animations: activeAnimations,
            forceRebuild: false,
          });
          if (rigResult?.animations) {
            activeAnimations = rigResult.animations;
          }
          setupAnimationMixer();
          updateSkeletonStatusAndDiagnostics();
          rebuildHelpers();
        }
        showFeedback(
          `Applied "${payload.sourceName}" directly to ${formatTargetLabel(activeTarget)}!`,
          'gold'
        );
        onApplied?.(res);
      } else {
        showFeedback(res?.error || 'Could not apply model to game slot.', 'error');
      }
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: '3D MODEL STUDIO',
          title: 'APPLYING MODEL TO GAME',
          status: `Integrating asset into ${formatTargetLabel(activeTarget)}...`,
          progress: 12,
          theme: 'gold',
          minDurationMs: 240,
        },
        execute
      );
    } else {
      execute();
    }
  });

  btnExportEl?.addEventListener('click', async () => {
    const payload = cloneCleanPayloadForOutput();
    if (!payload || !assetManager?.exportModel) return;
    btnExportEl.disabled = true;
    btnExportEl.textContent = 'EXPORTING...';
    try {
      const res = await assetManager.exportModel(activeTarget, payload);
      if (res?.ok) {
        showFeedback(
          `Exported "${res.fileName}" (${Math.max(1, Math.round((res.bytes || 0) / 1024))} KB).`,
          'gold'
        );
      } else {
        showFeedback(res?.error || 'Export failed.', 'error');
      }
    } finally {
      btnExportEl.disabled = false;
      btnExportEl.textContent = 'EXPORT .GLB';
    }
  });

  // Viewport Toolbar Buttons
  btnToggleSkeletonEl?.addEventListener('click', () => {
    showSkeleton = !showSkeleton;
    if (skeletonHelper) skeletonHelper.visible = showSkeleton;
    btnToggleSkeletonEl.classList.toggle('is-active', showSkeleton && Boolean(skeletonHelper));
  });
  btnToggleWireEl?.addEventListener('click', () => {
    showWireframe = !showWireframe;
    applyWireframeFlag();
    btnToggleWireEl.classList.toggle('is-active', showWireframe);
  });
  btnToggleBoundsEl?.addEventListener('click', () => {
    showBounds = !showBounds;
    if (boxHelper) {
      boxHelper.update();
      boxHelper.visible = showBounds;
    }
    btnToggleBoundsEl.classList.toggle('is-active', showBounds);
  });
  btnToggleTurnEl?.addEventListener('click', () => {
    turntable = !turntable;
    btnToggleTurnEl.classList.toggle('is-active', turntable);
  });
  btnFrameCameraEl?.addEventListener('click', () => frameCameraToModel());

  // Transform Bindings
  transformScopeEl?.addEventListener('change', () => syncTransformInputs());

  function applyTransformFromInputs(useUniformScale = false) {
    const node = getActiveTransformNode();
    if (!node) return;
    node.position.set(
      Number(posXEl?.value) || 0,
      Number(posYEl?.value) || 0,
      Number(posZEl?.value) || 0
    );
    node.rotation.set(
      THREE.MathUtils.degToRad(Number(rotXEl?.value) || 0),
      THREE.MathUtils.degToRad(Number(rotYEl?.value) || 0),
      THREE.MathUtils.degToRad(Number(rotZEl?.value) || 0)
    );
    if (useUniformScale) {
      const s = Math.max(0.05, Number(scaleUniformEl?.value) || 1);
      node.scale.set(s, s, s);
      if (scaleXEl) scaleXEl.value = s.toFixed(2);
      if (scaleYEl) scaleYEl.value = s.toFixed(2);
      if (scaleZEl) scaleZEl.value = s.toFixed(2);
    } else {
      const sx = Math.max(0.05, Number(scaleXEl?.value) || 1);
      const sy = Math.max(0.05, Number(scaleYEl?.value) || 1);
      const sz = Math.max(0.05, Number(scaleZEl?.value) || 1);
      node.scale.set(sx, sy, sz);
      if (scaleUniformEl) scaleUniformEl.value = ((sx + sy + sz) / 3).toFixed(2);
    }
    node.updateMatrixWorld(true);
    boxHelper?.update();
  }

  [posXEl, posYEl, posZEl, rotXEl, rotYEl, rotZEl, scaleXEl, scaleYEl, scaleZEl].forEach((el) => {
    el?.addEventListener('input', () => applyTransformFromInputs(false));
  });
  scaleUniformEl?.addEventListener('input', () => applyTransformFromInputs(true));

  btnGroundEl?.addEventListener('click', () => {
    if (!activeModelRoot) return;
    activeModelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(activeModelRoot);
    if (!box.isEmpty()) {
      activeModelRoot.position.y -= box.min.y;
      activeModelRoot.updateMatrixWorld(true);
      syncTransformInputs();
      boxHelper?.update();
      showFeedback('Grounded model base cleanly to Y = 0.', 'info');
    }
  });

  btnCenterEl?.addEventListener('click', () => {
    if (!activeModelRoot) return;
    activeModelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(activeModelRoot);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      activeModelRoot.position.x -= center.x;
      activeModelRoot.position.z -= center.z;
      activeModelRoot.updateMatrixWorld(true);
      syncTransformInputs();
      boxHelper?.update();
      showFeedback('Centered model horizontally on X = 0, Z = 0.', 'info');
    }
  });

  btnFitHeightEl?.addEventListener('click', () => {
    if (!activeModelRoot) return;
    activeModelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(activeModelRoot);
    if (box.isEmpty()) return;
    const sz = box.getSize(new THREE.Vector3());
    const factor =
      activeTarget === 'world:shape'
        ? 136 / Math.max(0.05, sz.x, sz.z)
        : (activeTarget === 'enemy:boss' ? 2.85 : activeTarget === 'enemy:cultist' ? 1.98 : 1.88) /
          Math.max(0.05, sz.y);
    activeModelRoot.scale.multiplyScalar(factor);
    activeModelRoot.updateMatrixWorld(true);
    const nextBox = new THREE.Box3().setFromObject(activeModelRoot);
    const nextCenter = nextBox.getCenter(new THREE.Vector3());
    activeModelRoot.position.x -= nextCenter.x;
    activeModelRoot.position.z -= nextCenter.z;
    activeModelRoot.position.y -= nextBox.min.y;
    activeModelRoot.updateMatrixWorld(true);
    syncTransformInputs();
    frameCameraToModel();
    boxHelper?.update();
    showFeedback('Scaled and grounded model to match game proportions.', 'gold');
  });

  btnResetTransformEl?.addEventListener('click', () => {
    const node = getActiveTransformNode();
    if (!node) return;
    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.set(1, 1, 1);
    node.updateMatrixWorld(true);
    syncTransformInputs();
    boxHelper?.update();
  });

  function runQuickRotate({ rxDeg = 0, ryDeg = 0, rzDeg = 0 }, label) {
    if (!activeModelRoot) return;
    resetAnimationPoseCleanly();
    const res = rotateModelAndBake(activeModelRoot, {
      rxDeg,
      ryDeg,
      rzDeg,
      bakeIntoRig: false,
      target: activeTarget,
      animations: activeAnimations,
    });
    if (res?.animations) activeAnimations = res.animations;
    syncTransformInputs();
    boxHelper?.update();
    frameCameraToModel();
    showFeedback(`Rotated model ${label} & re-grounded Y=0.`, 'info');
  }

  async function runMatchToAttached(refitSkeleton = false) {
    if (!activeModelRoot) return;
    const execute = (update) => {
      resetAnimationPoseCleanly();
      update?.({ progress: 32, status: 'Measuring attached object & skeleton orientation...' });
      const attachedPayload = assetManager?.getSlotModelPayload?.(activeTarget);
      const referenceScene = attachedPayload?.scene || null;
      const res = matchModelToAttachedObject(activeModelRoot, {
        target: activeTarget,
        referenceScene,
        autoOrient: true,
        matchScale: true,
        refitSkeleton,
        animations: activeAnimations,
      });
      if (res?.animations) {
        activeAnimations = res.animations;
      }
      update?.({ progress: 82, status: 'Refreshing helpers, bones & studio viewport...' });
      setupAnimationMixer();
      updateSkeletonStatusAndDiagnostics();
      rebuildHelpers();
      renderOutliner();
      syncTransformInputs();
      syncMaterialInputs();
      frameCameraToModel();
      showFeedback(res?.message || 'Matched asset to attached object & skeleton.', 'gold');
      onLog?.(`📐 Editor: ${res?.message || 'Matched asset to attached skeleton.'}`, 'special');
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: '3D MODEL ALIGNMENT',
          title: refitSkeleton ? 'MATCHING & REFITTING BONES' : 'MATCHING ASSET ORIENTATION',
          status: 'Aligning character axis, ground height & scale...',
          progress: 14,
          theme: 'cyan',
          minDurationMs: 220,
        },
        execute
      );
    } else {
      execute();
    }
  }

  btnRotYMinus90El?.addEventListener('click', () => runQuickRotate({ ryDeg: -90 }, '-90° Y'));
  btnRotYPlus90El?.addEventListener('click', () => runQuickRotate({ ryDeg: 90 }, '+90° Y'));
  btnRotY180El?.addEventListener('click', () => runQuickRotate({ ryDeg: 180 }, '180° Y'));
  btnRotXUprightEl?.addEventListener('click', () => runQuickRotate({ rxDeg: -90 }, '-90° X (Upright)'));
  btnMatchAttachedEl?.addEventListener('click', () => runMatchToAttached(false));
  btnMatchRefitEl?.addEventListener('click', () => runMatchToAttached(true));
  btnMatchSkeletonEl?.addEventListener('click', () => runMatchToAttached(true));

  // Material Bindings
  matScopeAllEl?.addEventListener('change', (e) => {
    applyMatToAll = Boolean(e.target.checked);
    syncMaterialInputs();
  });

  function updateMaterials(mutator) {
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const mats = getAllMaterials(activeModelRoot, scopeMesh);
    for (const mat of mats) {
      mutator(mat);
      mat.needsUpdate = true;
    }
  }

  matColorEl?.addEventListener('input', (e) => {
    const hex = e.target.value;
    updateMaterials((mat) => {
      if (mat.color) mat.color.set(hex);
    });
  });

  matEmissiveEl?.addEventListener('input', (e) => {
    const hex = e.target.value;
    updateMaterials((mat) => {
      if (mat.emissive) mat.emissive.set(hex);
    });
  });

  matEmissiveIntEl?.addEventListener('input', (e) => {
    const v = Number(e.target.value) || 0;
    if (matEmissiveValEl) matEmissiveValEl.textContent = v.toFixed(2);
    updateMaterials((mat) => {
      if ('emissiveIntensity' in mat) mat.emissiveIntensity = v;
    });
  });

  matRoughnessEl?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (matRoughnessValEl) matRoughnessValEl.textContent = v.toFixed(2);
    updateMaterials((mat) => {
      if ('roughness' in mat) mat.roughness = v;
    });
  });

  matMetalnessEl?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (matMetalnessValEl) matMetalnessValEl.textContent = v.toFixed(2);
    updateMaterials((mat) => {
      if ('metalness' in mat) mat.metalness = v;
    });
  });

  matOpacityEl?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (matOpacityValEl) matOpacityValEl.textContent = v.toFixed(2);
    updateMaterials((mat) => {
      mat.opacity = v;
      mat.transparent = v < 0.995;
    });
  });

  matDoubleSideEl?.addEventListener('change', (e) => {
    const checked = Boolean(e.target.checked);
    updateMaterials((mat) => {
      mat.side = checked ? THREE.DoubleSide : THREE.FrontSide;
    });
  });

  matFlatShadeEl?.addEventListener('change', (e) => {
    const checked = Boolean(e.target.checked);
    updateMaterials((mat) => {
      if ('flatShading' in mat) mat.flatShading = checked;
    });
  });

  texPickBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingTexSlot = btn.dataset.meTexUpload || 'color';
      texFileInputEl?.click();
    });
  });

  texFileInputEl?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeModelRoot) return;
    const url = URL.createObjectURL(file);
    texLoader.load(
      url,
      (tex) => {
        tex.colorSpace = pendingTexSlot === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        updateMaterials((mat) => {
          if (pendingTexSlot === 'color') {
            mat.map = tex;
            if (mat.color && mat.color.getHex() === 0x000000) mat.color.setHex(0xffffff);
          } else if (pendingTexSlot === 'normal') {
            mat.normalMap = tex;
          } else if (pendingTexSlot === 'roughness') {
            mat.roughnessMap = tex;
          } else if (pendingTexSlot === 'metalness') {
            mat.metalnessMap = tex;
          }
        });
        showFeedback(`Applied ${pendingTexSlot} texture "${file.name}".`, 'info');
      },
      undefined,
      () => {
        URL.revokeObjectURL(url);
        showFeedback(`Failed to decode texture "${file.name}".`, 'error');
      }
    );
  });

  texClearBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.meTexClear || 'color';
      updateMaterials((mat) => {
        if (slot === 'color') mat.map = null;
        else if (slot === 'normal') mat.normalMap = null;
        else if (slot === 'roughness') mat.roughnessMap = null;
        else if (slot === 'metalness') mat.metalnessMap = null;
      });
      showFeedback(`Cleared ${slot} texture map.`, 'info');
    });
  });

  btnAutoGenTexEl?.addEventListener('click', () => {
    if (!activeModelRoot) return;
    const targetNode = !applyMatToAll && selectedNode?.isMesh ? selectedNode : activeModelRoot;
    const res = autoGenerateModelTextures(targetNode, {
      target: activeTarget,
      sourceName: activeSourceName || 'Model',
      overwriteExisting: true,
    });
    syncMaterialInputs();
    showFeedback(
      `Auto-generated PBR textures across ${res.updatedMaterials} material(s) (${res.generatedMaps} maps).`,
      'gold'
    );
  });

  // Bone & Animation Bindings
  boneSelectEl?.addEventListener('change', (e) => {
    const bones = inspectModelSkeleton(activeModelRoot).bones;
    const idx = Number(e.target.value);
    if (bones[idx]) {
      selectBoneNode(bones[idx]);
    }
  });

  function applyBoneRotationFromSliders() {
    if (!selectedBone) return;
    // Pause mixer while manually posing bones
    if (animPlaying && currentAction) {
      animPlaying = false;
      currentAction.paused = true;
      updateAnimPlayButton();
    }
    const dx = Number(boneRotXEl?.value) || 0;
    const dy = Number(boneRotYEl?.value) || 0;
    const dz = Number(boneRotZEl?.value) || 0;
    if (boneRotXValEl) boneRotXValEl.textContent = `${dx}°`;
    if (boneRotYValEl) boneRotYValEl.textContent = `${dy}°`;
    if (boneRotZValEl) boneRotZValEl.textContent = `${dz}°`;
    selectedBone.rotation.set(
      THREE.MathUtils.degToRad(dx),
      THREE.MathUtils.degToRad(dy),
      THREE.MathUtils.degToRad(dz)
    );
    selectedBone.updateMatrixWorld(true);
  }

  [boneRotXEl, boneRotYEl, boneRotZEl].forEach((el) => {
    el?.addEventListener('input', applyBoneRotationFromSliders);
  });

  btnResetBoneEl?.addEventListener('click', () => {
    if (!selectedBone) return;
    selectedBone.rotation.set(0, 0, 0);
    selectedBone.updateMatrixWorld(true);
    syncBoneInputs();
  });

  btnResetPoseEl?.addEventListener('click', () => {
    resetAnimationPoseCleanly();
    showFeedback('Restored skeleton to clean bind rest pose.', 'info');
  });

  animClipSelectEl?.addEventListener('change', () => {
    if (animPlaying) {
      mixer?.stopAllAction();
      currentAction = null;
      animPlaying = false;
      playSelectedClip();
    }
  });

  btnAnimPlayEl?.addEventListener('click', () => playSelectedClip());
  btnAnimStopEl?.addEventListener('click', () => resetAnimationPoseCleanly());
  animSpeedEl?.addEventListener('input', (e) => {
    animSpeed = Math.max(0.2, Number(e.target.value) || 1.0);
    if (animSpeedValEl) animSpeedValEl.textContent = `${animSpeed.toFixed(1)}×`;
  });

  async function open(target = 'player') {
    if (!modalEl) return;
    const resolvedTarget = target || activeTarget || 'player';
    const runOpen = (update) => {
      onOpen?.();
      update?.({ progress: 25, status: 'Initializing 3D Studio WebGL renderer & lights...' });
      initViewportIfNeeded();
      openState = true;
      modalEl.classList.remove('hidden');
      resizeViewport();
      update?.({ progress: 62, status: `Loading ${formatTargetLabel(resolvedTarget)}...` });
      loadTargetFromGameOrProxy(resolvedTarget);
      update?.({ progress: 88, status: 'Compiling studio shaders & framing camera...' });
      if (renderer && scene && camera) {
        renderer.compile(scene, camera);
        renderer.render(scene, camera);
      }
      startRenderLoop();
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: '3D MODEL STUDIO',
          title: 'OPENING 3D MODEL EDITOR',
          status: `Preparing studio viewport for ${formatTargetLabel(resolvedTarget)}...`,
          progress: 10,
          theme: 'cyan',
          minDurationMs: 300,
        },
        runOpen
      );
    } else {
      runOpen();
    }
  }

  function close() {
    if (!modalEl) return;
    openState = false;
    resetAnimationPoseCleanly();
    stopRenderLoop();
    modalEl.classList.add('hidden');
    onClose?.();
  }

  function isOpen() {
    return Boolean(openState && modalEl && !modalEl.classList.contains('hidden'));
  }

  return {
    open,
    close,
    isOpen,
  };
}
