import { createSpawnEditor } from './SpawnEditor.js';
import { createPaintHistory } from '../assets/PaintHistory.js';
import { bossForTarget } from '../scene/BossProfiles.js';
import * as THREE from '../engine/index.js';
import { OrbitControls, SkeletonUtils } from '../engine/index.js';
import {
  createEditableHumanoidProxy,
  ensureSkeletonForModel,
  inspectModelSkeleton,
  matchModelToAttachedObject,
  rotateModelAndBake,
} from '../assets/AutoRigBuilder.js';
import {
  autoGenerateModelTextures,
  autoUnwrapModelUVs,
  denoiseModelPbrTextures,
  inspectModelTextureMaps,
} from '../assets/ProceduralTextureGenerator.js';
import {
  formatIntegrityReportLogLines,
  verifySceneGraphIntegrity,
} from '../assets/ModelIntegrityChecker.js';
import {
  generateAutoLodsForModel,
  getDefaultLodPreset,
  inspectModelLods,
  unwrapAutoLods,
} from '../assets/AutoLodBuilder.js';
import {
  VERTEX_BLEND_MODES,
  applyVertexBlendModeToModel,
  fillModelVertexColors,
  inspectModelVertexPaintState,
  paintMeshAtWorldPoint,
  syncVertexBlendShadersOnHierarchy,
  syncVertexColorsToSiblingLods,
} from '../assets/VertexPainterEngine.js';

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

function getPrimaryMeshes(root) {
  const meshes = [];
  if (!root) return meshes;
  root.traverse((obj) => {
    if (obj.isMesh && !(obj.userData?.lodLevel > 0)) {
      meshes.push(obj);
    }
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

function isolateEditorMeshes(root) {
  if (!root) return;
  const clonedCache = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry) obj.geometry = obj.geometry.clone();
    if (!obj.material) return;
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
  syncVertexBlendShadersOnHierarchy(root);
}

function formatTargetLabel(target) {
  if (target === 'player') return 'Main Character (Husar)';
  if (target === 'enemy:elder') return 'Enemy: Hollow Elder';
  if (target === 'enemy:cultist') return 'Enemy: Hollow Cultist';
  if (bossForTarget(target)) return 'Boss: ' + bossForTarget(target).name;
  if (target === 'world:shape') return 'World Map Shape / Surface';
  return target;
}

export function createModelAssetEditor({
  spawnEditor,
  assetManager,
  loadingScreen,
  onApplied,
  onOpen,
  onClose,
  onLog,
}) {
  const modalEl = document.getElementById('model-editor-modal');
  const zones = createSpawnEditor(modalEl, spawnEditor, scheduleViewportResize);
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
  const btnIntegrityEl = document.getElementById('me-btn-integrity');
  const integrityBadgeEl = document.getElementById('me-integrity-badge');
  const btnAutoLodEl = document.getElementById('me-btn-auto-lod');
  const lodBadgeEl = document.getElementById('me-lod-badge');
  const integrityPanelEl = document.getElementById('me-integrity-panel');
  const integrityStatusEl = document.getElementById('me-integrity-status');
  const integrityMetricsEl = document.getElementById('me-integrity-metrics');
  const integrityListEl = document.getElementById('me-integrity-list');
  const btnIntegrityRescanEl = document.getElementById('me-btn-integrity-rescan');
  const btnIntegrityCloseEl = document.getElementById('me-btn-integrity-close');
  const btnAutoRigHeaderEl = document.getElementById('me-btn-autorig-top');
  const btnAutoRigTabEl = document.getElementById('me-btn-autorig');
  const btnApplyEl = document.getElementById('me-btn-apply');
  const btnExportEl = document.getElementById('me-btn-export');
  const btnBatchExportEl = document.getElementById('me-btn-batch-export');

  const btnToggleSkeletonEl = document.getElementById('me-btn-toggle-skeleton');
  const btnToggleWireEl = document.getElementById('me-btn-toggle-wire');
  const btnToggleBoundsEl = document.getElementById('me-btn-toggle-bounds');
  const btnToggleTurnEl = document.getElementById('me-btn-toggle-turntable');
  const btnFrameCameraEl = document.getElementById('me-btn-frame');
  const btnAutoUvToolbarEl = document.getElementById('me-btn-auto-uv-unwrap');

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

  // Auto-LOD controls
  const lodLivePillEl = document.getElementById('me-lod-live-pill');
  const lodDiagEl = document.getElementById('me-lod-diag');
  const lod1DistEl = document.getElementById('me-lod1-dist');
  const lod2DistEl = document.getElementById('me-lod2-dist');
  const lod1RatioEl = document.getElementById('me-lod1-ratio');
  const lod2RatioEl = document.getElementById('me-lod2-ratio');
  const btnAutoLodPanelEl = document.getElementById('me-btn-auto-lod-panel');
  const btnClearLodEl = document.getElementById('me-btn-clear-lod');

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
  const btnDenoiseTexEl = document.getElementById('me-btn-denoise-tex');
  const texPickBtns = Array.from(document.querySelectorAll('[data-me-tex-upload]'));
  const texClearBtns = Array.from(document.querySelectorAll('[data-me-tex-clear]'));
  const texValidatorEl = document.getElementById('me-tex-validator');
  const valSummaryBadgeEl = document.getElementById('me-val-summary-badge');
  const valDiagEl = document.getElementById('me-val-diag');
  const btnScanMapsEl = document.getElementById('me-btn-scan-maps');
  const btnGenMissingEl = document.getElementById('me-btn-gen-missing');
  const valRows = Array.from(document.querySelectorAll('[data-me-val-row]'));
  const valGenBtns = Array.from(document.querySelectorAll('[data-me-val-gen]'));
  const valUvRowEl = document.querySelector('[data-me-val-uv-row]');
  const valUvStatusEl = document.getElementById('me-val-uv-status');
  const btnAutoUvEl = document.getElementById('me-btn-auto-uv');
  const texThumbCountEl = document.getElementById('me-tex-thumb-count');
  const texThumbCards = Array.from(document.querySelectorAll('[data-me-thumb-card]'));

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

  // Vertex Painter controls
  const vpToggleBrushEl = document.getElementById('me-vp-toggle-brush');
  const vpDiagEl = document.getElementById('me-vp-diag');
  const vpScopeAllEl = document.getElementById('me-vp-scope-all');
  const vpModeBtns = Array.from(document.querySelectorAll('[data-me-vp-mode]'));
  const vpColorEl = document.getElementById('me-vp-color');
  const vpSwatchBtns = Array.from(document.querySelectorAll('[data-me-vp-swatch]'));
  const vpRadiusEl = document.getElementById('me-vp-radius');
  const vpRadiusValEl = document.getElementById('me-vp-radius-val');
  const vpStrengthEl = document.getElementById('me-vp-strength');
  const vpStrengthValEl = document.getElementById('me-vp-strength-val');
  const vpFalloffEl = document.getElementById('me-vp-falloff');
  const vpFalloffValEl = document.getElementById('me-vp-falloff-val');
  const btnVpUndoEl = document.getElementById('me-vp-undo');
  const btnVpFillEl = document.getElementById('me-vp-fill');
  const btnVpResetEl = document.getElementById('me-vp-reset');
  const vpBlendModeEl = document.getElementById('me-vp-blend-mode');
  const vpBlendHintEl = document.getElementById('me-vp-blend-hint');
  const vpBlendStrengthEl = document.getElementById('me-vp-blend-strength');
  const vpBlendStrengthValEl = document.getElementById('me-vp-blend-strength-val');
  const vpBlendNoiseEl = document.getElementById('me-vp-blend-noise');
  const vpBlendNoiseValEl = document.getElementById('me-vp-blend-noise-val');

  let openState = false;
  let loadVersion = 0;
  let activeTarget = 'player';
  let activeTab = 'transform';
  let activeModelRoot = null;
  let activeAnimations = [];
  let activeSourceName = 'HusarKnight_Edited.glb';
  let selectedNode = null;
  let selectedBone = null;
  let applyMatToAll = false;
  let pendingTexSlot = 'color';
  let editorDirty = false;
  const draftBadge = document.getElementById('me-draft');

  function setDirty(value) {
    editorDirty = value;
    if (draftBadge) draftBadge.hidden = !value;
  }

  function canDiscard() {
    return !editorDirty || window.confirm('Discard unapplied changes? Cancel to apply the model or export a copy first.');
  }

  sourceInputEl?.addEventListener('input', () => setDirty(true));

  let showSkeleton = true;
  let showWireframe = false;
  let showBounds = false;
  let turntable = false;

  // Vertex painter state
  let vpBrushEnabled = true;
  let vpMode = 'paint';
  let vpColorHex = '#ff1414';
  let vpBrushRadius = 0.34;
  let vpBrushStrength = 0.68;
  let vpBrushFalloff = 0.65;
  let vpScopeAll = false;
  let vpBlendMode = 'tint';
  let vpBlendStrength = 0.9;
  let vpBlendNoise = 5.5;
  const paintHistory = createPaintHistory();
  let isPaintingStroke = false;
  let wasPaintingStroke = false;
  const strokeMeshes = new Set();

  function finishPaintStroke() {
    if (!isPaintingStroke) return;
    isPaintingStroke = false;
    controls.enabled = true;
    for (const mesh of strokeMeshes) syncVertexColorsToSiblingLods(mesh);
    strokeMeshes.clear();
    paintHistory.commit();
    syncVertexPainterInputs();
  }
  let lodStatusTickCounter = 0;

  // Dedicated Three.js Studio Viewport
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let modelStage = null;
  let skeletonHelper = null;
  let boxHelper = null;
  let heightRefRing = null;
  let vpBrushCursor = null;
  let mixer = null;
  let currentAction = null;
  let animPlaying = false;
  let animSpeed = 1.0;
  let rafId = 0;
  let lastTs = 0;
  let feedbackTimer = null;

  const raycaster = new THREE.Raycaster();
  const pointerDownPos = new THREE.Vector2();
  const _brushZAxis = new THREE.Vector3(0, 0, 1);
  const _brushWorldNormal = new THREE.Vector3();
  const _brushNormalMat = new THREE.Matrix3();
  const _lodCamPos = new THREE.Vector3();
  const _lodObjPos = new THREE.Vector3();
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

    camera = new THREE.PerspectiveCamera(44, w / h, 0.05, 900);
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
    controls.maxDistance = 420;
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

    vpBrushCursor = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.0, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff4040,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      })
    );
    vpBrushCursor.renderOrder = 998;
    vpBrushCursor.visible = false;
    scene.add(vpBrushCursor);

    const computeViewportNdc = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const updateBrushCursorFromHit = (hit) => {
      if (!vpBrushCursor) return;
      if (!hit) {
        vpBrushCursor.visible = false;
        return;
      }
      if (hit.face?.normal) {
        _brushNormalMat.getNormalMatrix(hit.object.matrixWorld);
        _brushWorldNormal.copy(hit.face.normal).applyMatrix3(_brushNormalMat).normalize();
      } else {
        _brushWorldNormal.set(0, 1, 0);
      }
      vpBrushCursor.position.copy(hit.point).addScaledVector(_brushWorldNormal, 0.008);
      vpBrushCursor.quaternion.setFromUnitVectors(_brushZAxis, _brushWorldNormal);
      vpBrushCursor.scale.setScalar(vpBrushRadius);
      if (vpMode === 'smooth') vpBrushCursor.material.color.setHex(0x6ce8ff);
      else if (vpMode === 'erase') vpBrushCursor.material.color.setHex(0xffffff);
      else vpBrushCursor.material.color.set(vpColorHex);
      vpBrushCursor.visible = true;
    };

    const performPaintHit = (hit) => {
      if (!hit?.object) return;
      const res = paintMeshAtWorldPoint({
        mesh: hit.object,
        worldPoint: hit.point,
        radius: vpBrushRadius,
        strength: vpBrushStrength,
        falloff: vpBrushFalloff,
        colorHex: vpColorHex,
        mode: vpMode,
        beforePaint: paintHistory.beforePaint,
      });
      if (res.paintedVertices > 0) {
        strokeMeshes.add(hit.object);
        setDirty(true);
      }
    };

    // Pointer raycasting for vertex brush painting & mesh selection
    renderer.domElement.addEventListener('pointerdown', (e) => {
      pointerDownPos.set(e.clientX, e.clientY);
      wasPaintingStroke = false;
      if (
        e.button === 0 &&
        activeTab === 'vertex' &&
        vpBrushEnabled &&
        activeModelRoot
      ) {
        raycaster.setFromCamera(computeViewportNdc(e.clientX, e.clientY), camera);
        const hits = raycaster.intersectObjects(getPrimaryMeshes(activeModelRoot), false);
        if (hits.length > 0) {
          const hit = hits[0];
          const targetMesh = hit.object;
          if (selectedNode !== targetMesh) {
            selectedNode = targetMesh;
            renderOutliner();
          }
          if (controls) controls.enabled = false;
          isPaintingStroke = true;
          wasPaintingStroke = true;

          updateBrushCursorFromHit(hit);
          performPaintHit(hit);
          syncVertexPainterInputs();
        }
      }
    });

    renderer.domElement.addEventListener('pointermove', (e) => {
      if (!openState || !activeModelRoot) return;
      if (activeTab !== 'vertex' || !vpBrushEnabled) {
        if (vpBrushCursor) vpBrushCursor.visible = false;
        return;
      }
      raycaster.setFromCamera(computeViewportNdc(e.clientX, e.clientY), camera);
      const hits = raycaster.intersectObjects(getPrimaryMeshes(activeModelRoot), false);
      if (hits.length > 0) {
        const hit = hits[0];
        updateBrushCursorFromHit(hit);
        if (isPaintingStroke) {
          performPaintHit(hit);
        }
      } else if (vpBrushCursor) {
        vpBrushCursor.visible = false;
      }
    });

    renderer.domElement.addEventListener('pointerleave', () => {
      if (vpBrushCursor && !isPaintingStroke) vpBrushCursor.visible = false;
    });

    window.addEventListener('pointerup', finishPaintStroke);
    window.addEventListener('blur', finishPaintStroke);
    renderer.domElement.addEventListener('pointercancel', finishPaintStroke);
    renderer.domElement.addEventListener('lostpointercapture', finishPaintStroke);

    renderer.domElement.addEventListener('pointerup', (e) => {
      if (wasPaintingStroke) {
        wasPaintingStroke = false;
        finishPaintStroke();
        return;
      }
      if (e.button !== 0 || !activeModelRoot) return;
      const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (distMoved > 5) return;

      raycaster.setFromCamera(computeViewportNdc(e.clientX, e.clientY), camera);
      const hits = raycaster.intersectObjects(getPrimaryMeshes(activeModelRoot), false);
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
      const droppedFiles = Array.from(e.dataTransfer?.files || []);
      if (droppedFiles.length > 0) {
        handleImportFiles(droppedFiles);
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
    const w = rawW;
    const h = rawH;
    if (w === lastViewportW && h === lastViewportH) return;
    const resized = lastViewportW > 0;
    lastViewportW = w;
    lastViewportH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (resized && activeModelRoot) frameCameraToModel();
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
      if (zones.active) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;

      if (mixer && animPlaying) {
        mixer.update(dt * animSpeed);
      }
      if (turntable && modelStage) {
        modelStage.rotation.y += dt * 0.55;
      }
      if (turntable || animPlaying) {
        modelStage.updateMatrixWorld(true);
        if (boxHelper?.visible) boxHelper.update();
        if (skeletonHelper?.visible) skeletonHelper.update();
      }
      controls?.update();
      renderer?.render(scene, camera);
      lodStatusTickCounter += 1;
      if (lodStatusTickCounter % 8 === 0) {
        updateLiveLodPill();
      }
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
    for (const helper of [skeletonHelper, boxHelper]) {
      if (!helper) continue;
      scene.remove(helper);
      helper.geometry.dispose();
      helper.material.dispose();
    }
    skeletonHelper = null;
    boxHelper = null;
  }

  function rebuildHelpers() {
    // Rig and topology operations may replace meshes referenced by old strokes.
    paintHistory.clear();
    if (btnVpUndoEl) btnVpUndoEl.disabled = true;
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
    const dist = maxDim * 1.65 / Math.min(1, camera.aspect);
    scene.fog.density = Math.min(0.014, 0.18 / dist);
    camera.far = Math.max(900, dist + maxDim * 2);
    camera.updateProjectionMatrix();
    controls.maxDistance = Math.max(420, dist * 1.5);

    controls.target.copy(center);
    camera.position.set(
      center.x + dist * 0.62,
      center.y + Math.max(0.45, maxDim * 0.42),
      center.z + dist * 0.88
    );
    controls.syncFromCamera();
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
      activeModelRoot.updateMatrixWorld(true);
      skeletonHelper?.update();
      if (boxHelper?.visible) boxHelper.update();
    }
    syncBoneInputs();
  }

  function setupAnimationMixer() {
    if (mixer) {
      mixer.stopAllAction();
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
    syncVertexPainterInputs();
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

    const meshes = getPrimaryMeshes(activeModelRoot);
    meshes.forEach((mesh, idx) => {
      const hasLod = Boolean(mesh.parent?.isLOD && mesh.parent.userData?.isAutoLodGroup);
      const kind = mesh.isSkinnedMesh
        ? hasLod
          ? 'SKIN·LOD'
          : 'SKINNED'
        : hasLod
          ? 'MESH·LOD'
          : 'MESH';
      addEntry(
        mesh.name || `Mesh_${idx + 1}`,
        kind,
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
    const meshes = getPrimaryMeshes(activeModelRoot);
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
      if (selectedNode.parent?.isLOD && selectedNode.parent.userData?.isAutoLodGroup) {
        return selectedNode.parent;
      }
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
    renderTextureValidator();
  }

  function renderTextureValidator() {
    if (!texValidatorEl) return;
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const scan = inspectModelTextureMaps(activeModelRoot, {
      scopeMesh,
      glbAuditRoot: activeModelRoot,
    });

    const missingChannels = Object.values(scan.channels).filter(
      (c) => c.status === 'missing' || c.status === 'partial'
    );
    const glbStarterCount = Object.values(scan.channels).filter(
      (c) => c.status === 'procedural' && c.glbMissingOnUpload
    ).length;

    const allPresent = scan.materialCount > 0 && missingChannels.length === 0;
    texValidatorEl.classList.toggle('is-valid', allPresent && glbStarterCount === 0);

    if (valSummaryBadgeEl) {
      valSummaryBadgeEl.classList.remove('is-warn', 'is-ok');
      if (!activeModelRoot || scan.materialCount === 0) {
        valSummaryBadgeEl.textContent = 'NO MESH';
        valSummaryBadgeEl.classList.add('is-warn');
      } else if (missingChannels.length > 0) {
        valSummaryBadgeEl.textContent = `⚠ ${missingChannels.length} MISSING`;
        valSummaryBadgeEl.classList.add('is-warn');
      } else if (glbStarterCount > 0) {
        valSummaryBadgeEl.textContent = `⚠ GLB AUTO (${glbStarterCount})`;
        valSummaryBadgeEl.classList.add('is-warn');
      } else {
        valSummaryBadgeEl.textContent = '✓ ALL 4 PBR MAPS';
        valSummaryBadgeEl.classList.add('is-ok');
      }
    }

    if (valDiagEl) {
      if (!activeModelRoot || scan.materialCount === 0) {
        valDiagEl.textContent = 'No PBR material detected on active selection.';
      } else {
        const scopeLabel = scopeMesh ? `mesh "${scopeMesh.name || 'Part'}"` : `${scan.materialCount} material(s)`;
        const uvNote = scan.missingUvCount > 0 ? ` · ⚠ ${scan.missingUvCount} mesh missing UVs` : ' · UVs OK';
        const missingList = missingChannels.map((c) => c.shortLabel).join(', ');
        if (missingChannels.length > 0) {
          valDiagEl.textContent = `Scanned ${scopeLabel}: missing ${missingList}${uvNote}.`;
        } else if (glbStarterCount > 0) {
          valDiagEl.textContent = `Uploaded GLB lacked ${glbStarterCount} native map(s) (procedural active)${uvNote}.`;
        } else {
          valDiagEl.textContent = `Scanned ${scopeLabel}: all 4 PBR maps valid${uvNote}.`;
        }
      }
    }

    if (btnGenMissingEl) {
      btnGenMissingEl.disabled =
        !activeModelRoot || (missingChannels.length === 0 && glbStarterCount === 0);
    }

    for (const row of valRows) {
      const chKey = row.dataset.meValRow;
      const ch = scan.channels[chKey];
      if (!ch) continue;
      row.classList.remove('is-missing', 'is-partial', 'is-procedural', 'is-native');
      const statusEl = row.querySelector(`[data-me-val-status="${chKey}"]`);
      const genBtn = row.querySelector(`[data-me-val-gen="${chKey}"]`);

      if (ch.status === 'missing') {
        row.classList.add('is-missing');
        if (statusEl) statusEl.textContent = `⚠ MISSING (0/${ch.totalMaterials})`;
        if (genBtn) genBtn.textContent = 'GEN';
      } else if (ch.status === 'partial') {
        row.classList.add('is-partial');
        if (statusEl) statusEl.textContent = `⚠ PARTIAL (${ch.presentCount}/${ch.totalMaterials})`;
        if (genBtn) genBtn.textContent = 'FIX';
      } else if (ch.status === 'procedural') {
        row.classList.add('is-procedural');
        if (statusEl) {
          statusEl.textContent = ch.glbMissingOnUpload
            ? `⚠ GLB MISS · AUTO`
            : `✓ PROC ${ch.sampleRes || '256×256'}`;
        }
        if (genBtn) genBtn.textContent = 'REGEN';
      } else {
        row.classList.add('is-native');
        if (statusEl) statusEl.textContent = `✓ NATIVE ${ch.sampleRes || ''}`.trim();
        if (genBtn) genBtn.textContent = 'REGEN';
      }
      if (genBtn) genBtn.disabled = !activeModelRoot || scan.materialCount === 0;
    }

    if (valUvRowEl) {
      valUvRowEl.classList.remove('is-missing', 'is-native');
      if (!activeModelRoot || scan.meshCount === 0) {
        if (valUvStatusEl) valUvStatusEl.textContent = '--';
      } else if (scan.missingUvCount > 0) {
        valUvRowEl.classList.add('is-missing');
        if (valUvStatusEl) valUvStatusEl.textContent = `⚠ ${scan.missingUvCount} INVALID / MISSING`;
      } else {
        valUvRowEl.classList.add('is-native');
        if (valUvStatusEl) valUvStatusEl.textContent = `✓ ${scan.meshCount}/${scan.meshCount} VALID`;
      }
    }
    if (btnAutoUvEl) {
      btnAutoUvEl.disabled = !activeModelRoot || scan.meshCount === 0;
      btnAutoUvEl.textContent = scan.missingUvCount > 0 ? 'FIX UVs' : 'RE-UV';
    }
    if (btnAutoUvToolbarEl) {
      btnAutoUvToolbarEl.disabled = !activeModelRoot || scan.meshCount === 0;
      btnAutoUvToolbarEl.classList.toggle('is-needed', scan.missingUvCount > 0);
    }

    const scopedMats = matsFromValidatorScope(scopeMesh);
    if (btnDenoiseTexEl) {
      const hasDenoisableMap = scopedMats.some(
        (m) =>
          (m.normalMap && !isBlankThumbTexture(m.normalMap)) ||
          (m.roughnessMap && !isBlankThumbTexture(m.roughnessMap))
      );
      btnDenoiseTexEl.disabled = !activeModelRoot || !hasDenoisableMap;
    }

    renderTextureThumbnails(scopedMats);
  }

  function matsFromValidatorScope(scopeMesh) {
    return getAllMaterials(activeModelRoot, scopeMesh).filter(
      (mat) =>
        mat &&
        !mat.isShaderMaterial &&
        !mat.isPointsMaterial &&
        !mat.isLineBasicMaterial
    );
  }

  function isBlankThumbTexture(tex) {
    const img = tex?.image;
    if (!img) return false;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    return w > 0 && w <= 2 && h > 0 && h <= 2;
  }

  function drawTextureToCanvas(tex, canvas) {
    if (!canvas) return '';
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    if (!tex || isBlankThumbTexture(tex)) return '';
    const img = tex.image;
    if (!img) {
      ctx.fillStyle = 'rgba(114, 238, 255, 0.22)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#bdefff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GPU TEX', cw / 2, ch / 2);
      return 'GPU';
    }

    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    const resLabel = w > 0 && h > 0 ? `${w}×${h}` : '';

    try {
      if (tex.isDataTexture && img.data && w > 0 && h > 0) {
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          const clamped = new Uint8ClampedArray(w * h * 4);
          if (img.data.length === clamped.length) {
            clamped.set(img.data);
          } else {
            for (let i = 0, j = 0; i < w * h && j < img.data.length; i++) {
              clamped[i * 4] = img.data[j++] || 0;
              clamped[i * 4 + 1] = img.data[j++] ?? clamped[i * 4];
              clamped[i * 4 + 2] = img.data[j++] ?? clamped[i * 4];
              clamped[i * 4 + 3] = 255;
            }
          }
          tctx.putImageData(new ImageData(clamped, w, h), 0, 0);
          ctx.drawImage(tmp, 0, 0, cw, ch);
        }
      } else if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement && !img.complete) {
        img.addEventListener('load', () => renderTextureThumbnails(), { once: true });
      } else {
        ctx.drawImage(img, 0, 0, cw, ch);
      }
    } catch {
      ctx.fillStyle = 'rgba(214, 166, 92, 0.22)';
      ctx.fillRect(0, 0, cw, ch);
    }
    return resLabel;
  }

  function renderTextureThumbnails(explicitMats = null) {
    if (texThumbCards.length === 0) return;
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const mats = explicitMats || matsFromValidatorScope(scopeMesh);
    const channelProps = {
      color: 'map',
      normal: 'normalMap',
      roughness: 'roughnessMap',
      metalness: 'metalnessMap',
    };

    let assignedCount = 0;
    for (const card of texThumbCards) {
      const ch = card.dataset.meThumbCard;
      const prop = channelProps[ch];
      if (!prop) continue;

      const canvas = card.querySelector(`[data-me-thumb-canvas="${ch}"]`);
      const srcEl = card.querySelector(`[data-me-thumb-src="${ch}"]`);
      const resEl = card.querySelector(`[data-me-thumb-res="${ch}"]`);

      let assignedTex = null;
      let presentMats = 0;
      for (const m of mats) {
        const tex = m[prop];
        if (tex && !isBlankThumbTexture(tex)) {
          presentMats += 1;
          if (!assignedTex) assignedTex = tex;
        }
      }

      card.classList.remove('is-empty', 'is-native', 'is-procedural');

      if (!assignedTex) {
        drawTextureToCanvas(null, canvas);
        card.classList.add('is-empty');
        if (srcEl) srcEl.textContent = 'EMPTY';
        if (resEl) resEl.textContent = 'None';
      } else {
        assignedCount += 1;
        const isProc = Boolean(assignedTex.userData?.isProceduralGenerated);
        const isDenoised = Boolean(assignedTex.userData?.denoised);
        const partial = mats.length > 1 && presentMats < mats.length;
        card.classList.add(isProc ? 'is-procedural' : 'is-native');
        if (srcEl) {
          const baseTag = isProc ? 'PROC' : 'NATIVE';
          srcEl.textContent = partial
            ? `${presentMats}/${mats.length}`
            : isDenoised
              ? `${baseTag}·DN`
              : baseTag;
        }
        const resLabel = drawTextureToCanvas(assignedTex, canvas);
        if (resEl) resEl.textContent = resLabel || 'Loaded';
      }
    }

    if (texThumbCountEl) {
      texThumbCountEl.textContent = `${assignedCount} / 4 ASSIGNED`;
      texThumbCountEl.classList.toggle('is-complete', assignedCount === 4);
    }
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

  function releasePreview() {
    mixer?.stopAllAction();
    mixer = null;
    currentAction = null;
    animPlaying = false;
    disposeHelpers();
    if (activeModelRoot) {
      modelStage.remove(activeModelRoot);
      // Geometry and materials belong to the preview. Textures may belong to the game.
      for (const mesh of getAllMeshes(activeModelRoot)) mesh.geometry?.dispose();
      for (const mat of getAllMaterials(activeModelRoot)) mat.dispose();
    }
    activeModelRoot = null;
    selectedNode = null;
    selectedBone = null;
    activeAnimations = [];
    paintHistory.clear();
    strokeMeshes.clear();
  }

  function setActiveModel(modelScene, animations = [], sourceName = '3D Model') {
    if (!modelStage) return;
    finishPaintStroke();
    isolateEditorMeshes(modelScene);
    releasePreview();
    modelStage.rotation.set(0, 0, 0);

    activeModelRoot = modelScene;
    setDirty(false);
    activeAnimations = Array.isArray(animations) ? animations : [];
    activeSourceName = sourceName || formatTargetLabel(activeTarget);
    if (sourceInputEl) sourceInputEl.value = activeSourceName;

    if (activeModelRoot) {
      activeModelRoot.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      modelStage.add(activeModelRoot);
      if (heightRefRing) {
        heightRefRing.visible = activeTarget !== 'world:shape';
        const ringScale = bossForTarget(activeTarget) ? 1.35 : 0.95;
        heightRefRing.scale.setScalar(ringScale);
      }
      applyWireframeFlag();
    }

    selectedNode = activeModelRoot;
    resetAnimationPoseCleanly();

    const existingReport = activeModelRoot?.userData?.integrityReport;
    if (existingReport) {
      setIntegrityReport(existingReport, false);
    } else if (activeModelRoot) {
      const scanReport = verifySceneGraphIntegrity(activeModelRoot, {
        fileName: activeSourceName,
        target: activeTarget,
        animations: activeAnimations,
        phase: 'active-scene',
      });
      setIntegrityReport(scanReport, false);
    } else {
      setIntegrityReport(null, false);
    }

    setupAnimationMixer();
    updateSkeletonStatusAndDiagnostics();
    rebuildHelpers();
    renderOutliner();
    syncTransformInputs();
    syncMaterialInputs();
    syncLodUi(true);
    syncVertexPainterInputs();
    frameCameraToModel();
  }

  function loadTargetFromGameOrProxy(target) {
    const existing = assetManager?.getSlotModelPayload?.(target);
    activeTarget = target;
    if (targetSelectEl) targetSelectEl.value = target;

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
        bossForTarget(target) ? 'boss' : (target === 'enemy:cultist' || target === 'enemy:elder') ? 'cultist' : 'player';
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

      const postRigReport = verifySceneGraphIntegrity(activeModelRoot, {
        fileName: sourceInputEl?.value || activeSourceName || 'Active_Model',
        target: activeTarget,
        animations: activeAnimations,
        phase: 'post-autorig',
      });
      activeModelRoot.userData.integrityReport = postRigReport;
      setIntegrityReport(postRigReport, false);
      setDirty(true);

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

  let lastIntegrityReport = null;

  function renderIntegrityPanel(report) {
    if (btnIntegrityEl && integrityBadgeEl) {
      btnIntegrityEl.classList.remove('is-error', 'is-warning');
      integrityBadgeEl.classList.remove('is-ok', 'is-warn', 'is-err');
      if (!report) {
        integrityBadgeEl.textContent = '--';
        integrityBadgeEl.classList.add('is-warn');
      } else if (report.status === 'error') {
        btnIntegrityEl.classList.add('is-error');
        integrityBadgeEl.textContent = `${report.errorCount} ERR`;
        integrityBadgeEl.classList.add('is-err');
      } else if (report.status === 'warning') {
        btnIntegrityEl.classList.add('is-warning');
        integrityBadgeEl.textContent = `${report.warningCount} WARN`;
        integrityBadgeEl.classList.add('is-warn');
      } else {
        integrityBadgeEl.textContent = 'OK';
        integrityBadgeEl.classList.add('is-ok');
      }
    }

    if (!integrityPanelEl) return;

    if (integrityStatusEl) {
      integrityStatusEl.classList.remove('is-ok', 'is-warn', 'is-err');
      if (!report) {
        integrityStatusEl.textContent = 'NO SCAN';
        integrityStatusEl.classList.add('is-warn');
      } else if (report.status === 'error') {
        integrityStatusEl.textContent = report.summary;
        integrityStatusEl.classList.add('is-err');
      } else if (report.status === 'warning') {
        integrityStatusEl.textContent = report.summary;
        integrityStatusEl.classList.add('is-warn');
      } else {
        integrityStatusEl.textContent = report.summary;
        integrityStatusEl.classList.add('is-ok');
      }
    }

    if (integrityMetricsEl) {
      integrityMetricsEl.innerHTML = '';
      if (report) {
        const rootText =
          report.rootBoneNames?.length > 0 ? report.rootBoneNames.join(', ') : 'MISSING';
        const chips = [
          `File: ${report.fileName}`,
          `Phase: ${report.phase || 'pre-process'}`,
          `Nodes: ${report.nodeCount}`,
          `Meshes: ${report.meshCount} (${report.skinnedMeshCount} skinned)`,
          `Verts: ${report.totalVertices.toLocaleString()}`,
          `Bones: ${report.boneCount}`,
          `Skeletal Root: ${rootText}`,
          `Clips: ${report.animationCount}`,
        ];
        for (const text of chips) {
          const span = document.createElement('span');
          span.className = 'me-integrity-chip';
          span.textContent = text;
          integrityMetricsEl.appendChild(span);
        }
      }
    }

    if (integrityListEl) {
      integrityListEl.innerHTML = '';
      if (!report) {
        const row = document.createElement('div');
        row.className = 'me-integrity-row';
        row.textContent = 'No model scan recorded yet. Import a GLB/GLTF/OBJ/FBX or rescan the active model.';
        integrityListEl.appendChild(row);
        return;
      }

      if (!report.issues || report.issues.length === 0) {
        const row = document.createElement('div');
        row.className = 'me-integrity-row is-ok';
        const head = document.createElement('div');
        head.className = 'me-integrity-row-head';
        head.textContent = 'Scene Graph & Mesh Buffers Verified Clean';
        const detail = document.createElement('div');
        detail.className = 'me-integrity-row-detail';
        detail.textContent = `All ${report.meshCount} mesh(es) have valid finite positions, indices, and node bindings.`;
        row.appendChild(head);
        row.appendChild(detail);
        integrityListEl.appendChild(row);
        return;
      }

      for (const issue of report.issues) {
        const row = document.createElement('div');
        row.className = `me-integrity-row is-${issue.severity}`;
        const head = document.createElement('div');
        head.className = 'me-integrity-row-head';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = issue.title;
        const codeSpan = document.createElement('span');
        codeSpan.className = 'me-integrity-row-code';
        codeSpan.textContent = `${issue.severity.toUpperCase()} · ${issue.code}`;
        head.appendChild(titleSpan);
        head.appendChild(codeSpan);

        const detail = document.createElement('div');
        detail.className = 'me-integrity-row-detail';
        detail.textContent = issue.detail;

        row.appendChild(head);
        row.appendChild(detail);
        integrityListEl.appendChild(row);
      }
    }
  }

  function setIntegrityReport(report, autoReveal = false) {
    lastIntegrityReport = report;
    renderIntegrityPanel(report);
    if (autoReveal && integrityPanelEl) {
      integrityPanelEl.classList.remove('hidden');
    }
  }

  function emitIntegrityReportToLog(report, openPanel = true) {
    const activeReport =
      report ||
      (activeModelRoot
        ? verifySceneGraphIntegrity(activeModelRoot, {
            fileName: activeSourceName || 'Active_Model',
            target: activeTarget,
            animations: activeAnimations,
            phase: 'active-scene',
          })
        : null);

    if (activeReport && activeReport !== lastIntegrityReport) {
      setIntegrityReport(activeReport, false);
    }

    const lines = formatIntegrityReportLogLines(activeReport);
    for (const entry of lines) {
      onLog?.(entry.text, entry.kind);
    }
    if (activeReport?.status === 'error') {
      console.warn('[ModelAssetEditor] Integrity Report:', activeReport);
      showFeedback(
        `Integrity Report: ${activeReport.summary}. See Integrity Report panel & event log.`,
        'error'
      );
    } else if (activeReport?.status === 'warning') {
      console.warn('[ModelAssetEditor] Integrity Report:', activeReport);
      showFeedback(
        `Integrity Report logged (${activeReport.warningCount} warning(s)) — ${activeReport.rootBoneNames?.length ? `Root: ${activeReport.rootBoneNames.join(', ')}` : 'Missing skeletal root node'}.`,
        'gold'
      );
    } else if (activeReport) {
      console.info('[ModelAssetEditor] Integrity Report:', activeReport);
      showFeedback(`Integrity Report logged: ${activeReport.summary}`, 'info');
    }

    if (openPanel && integrityPanelEl) {
      integrityPanelEl.classList.remove('hidden');
    }
  }

  async function handleImportFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0 || !assetManager?.loadRawFilesForEditor || !canDiscard()) return;
    const version = ++loadVersion;
    const target = activeTarget;
    const execute = async (update) => {
      if (!openState || version !== loadVersion) return;
      try {
        update?.({ progress: 24, status: `Loading & verifying ${files.length} selected file(s)...` });
        const loaded = await assetManager.loadRawFilesForEditor(files, target);
        if (!openState || version !== loadVersion) return;
        if (!loaded) {
          showFeedback(
            'Select one GLB, glTF or OBJ model together with its companion files.',
            'error'
          );
          return;
        }
        if (loaded.integrityReport) {
          setIntegrityReport(loaded.integrityReport, Boolean(loaded.blocked));
        }
        if (loaded.blocked || !loaded.scene) {
          emitIntegrityReportToLog(loaded.integrityReport, true);
          showFeedback(
            `Import blocked: ${loaded.error || 'Malformed scene graph or mesh data.'}`,
            'error'
          );
          return;
        }
        update?.({
          progress: 76,
          status: `Building studio scene & auto-generating textures for "${loaded.sourceName}"...`,
        });
        setActiveModel(loaded.scene, loaded.animations || [], loaded.sourceName);
        setDirty(true);
        if (renderer && scene && camera) {
          renderer.compile(scene, camera);
        }
        const rep = loaded.integrityReport;
        if (rep && (rep.errorCount > 0 || rep.warningCount > 0)) {
          const lines = formatIntegrityReportLogLines(rep);
          for (const entry of lines) {
            onLog?.(entry.text, entry.kind);
          }
        }
        const info = inspectModelSkeleton(loaded.scene);
        const texSummary =
          loaded.autoTexInfo?.updatedMaterials > 0
            ? ` Auto-generated PBR textures for ${loaded.autoTexInfo.updatedMaterials} material(s).`
            : '';
        if (!info.hasSkeleton && activeTarget !== 'world:shape') {
          showFeedback(
            `Imported "${loaded.sourceName}" (missing skeletal root node).${texSummary} Click Auto-Generate Skeleton or Apply to Game to auto-rig it!`,
            'gold'
          );
        } else if (rep?.warningCount > 0) {
          showFeedback(
            `Imported "${loaded.sourceName}" with ${rep.warningCount} integrity warning(s).${texSummary} Click Integrity Report to inspect.`,
            'gold'
          );
        } else {
          showFeedback(`Imported "${loaded.sourceName}" into 3D Editor.${texSummary}`, 'info');
        }
      } catch (err) {
        if (!openState || version !== loadVersion) return;
        console.error('[ModelAssetEditor] Import failed:', err);
        const modelFile = files.find((f) => /\.(glb|gltf|obj|fbx)$/i.test(f.name));
        const failReport = verifySceneGraphIntegrity(null, {
          fileName: modelFile?.name || files[0]?.name || 'Import_File',
          fileExt: modelFile?.name.split('.').pop()?.toLowerCase() || '',
          fileSize: modelFile?.size || 0,
          target: activeTarget,
          parseError: err,
          phase: 'pre-process',
        });
        setIntegrityReport(failReport, true);
        emitIntegrityReportToLog(failReport, true);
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
    const cleanScene = SkeletonUtils.clone(activeModelRoot);
    isolateEditorMeshes(cleanScene);
    for (const material of getAllMaterials(cleanScene)) material.wireframe = false;
    const cleanAnims = (activeAnimations || []).map((c) => c.clone());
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
      btn.setAttribute('aria-pressed', String(btn.dataset.meTab === tabId));
    }
    for (const panel of tabPanels) {
      panel.classList.toggle('hidden', panel.dataset.mePanel !== tabId);
    }
    const isPaintingTab = tabId === 'vertex';
    viewportHostEl?.classList.toggle('is-painting', isPaintingTab && vpBrushEnabled);
    if (!isPaintingTab) {
      if (vpBrushCursor) vpBrushCursor.visible = false;
      finishPaintStroke();
    }
    if (tabId === 'material') {
      renderTextureValidator();
    } else if (tabId === 'vertex') {
      syncVertexPainterInputs();
    } else if (tabId === 'transform') {
      syncLodUi(false);
    }
  }

  // Bind UI Events
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.meTab || 'transform'));
  });

  btnCloseEl?.addEventListener('click', () => close());

  async function switchTargetWithLoading(nextTarget) {
    if (!canDiscard()) {
      targetSelectEl.value = activeTarget;
      return;
    }
    const version = ++loadVersion;
    const label = formatTargetLabel(nextTarget);
    const run = (update) => {
      if (!openState || version !== loadVersion) return;
      update?.({ progress: 45, status: `Loading ${label}...` });
      const previousTarget = activeTarget;
      const previousRoot = activeModelRoot;
      try {
        loadTargetFromGameOrProxy(nextTarget);
        renderer.compile(scene, camera);
      } catch (error) {
        if (activeModelRoot === previousRoot) {
          activeTarget = previousTarget;
          targetSelectEl.value = previousTarget;
        }
        showFeedback(`Unable to load ${label}: ${error.message}`, 'error');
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
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length > 0) {
      handleImportFiles(selectedFiles);
    }
  });

  btnProxyEl?.addEventListener('click', () => {
    if (!canDiscard()) return;
    loadVersion++;
    if (activeTarget === 'world:shape') {
      const terrain = createEditableWorldTerrainProxy();
      setActiveModel(terrain, [], 'Citadel_Terrain_Proxy.glb');
      setDirty(true);
      showFeedback('Loaded clean Citadel Terrain 3D proxy.', 'info');
    } else {
      const variant =
        bossForTarget(activeTarget)
          ? 'boss'
          : (activeTarget === 'enemy:cultist' || activeTarget === 'enemy:elder')
            ? 'cultist'
            : 'player';
      const proxy = createEditableHumanoidProxy(variant);
      setActiveModel(proxy, [], `${proxy.name}.glb`);
      setDirty(true);
      showFeedback(`Loaded unrigged ${variant} 3D humanoid proxy.`, 'info');
    }
  });

  btnReloadEl?.addEventListener('click', () => switchTargetWithLoading(activeTarget));

  btnIntegrityEl?.addEventListener('click', () => {
    const isHidden = integrityPanelEl?.classList.contains('hidden');
    if (isHidden) {
      emitIntegrityReportToLog(lastIntegrityReport, true);
    } else {
      integrityPanelEl?.classList.add('hidden');
    }
  });

  btnIntegrityRescanEl?.addEventListener('click', () => {
    if (!activeModelRoot) {
      emitIntegrityReportToLog(lastIntegrityReport, true);
      return;
    }
    const fresh = verifySceneGraphIntegrity(activeModelRoot, {
      fileName: sourceInputEl?.value || activeSourceName || 'Active_Model',
      target: activeTarget,
      animations: activeAnimations,
      phase: 'active-scene',
    });
    setIntegrityReport(fresh, true);
    emitIntegrityReportToLog(fresh, true);
  });

  btnIntegrityCloseEl?.addEventListener('click', () => {
    integrityPanelEl?.classList.add('hidden');
  });

  btnAutoRigHeaderEl?.addEventListener('click', () => runAutoRig(true));
  btnAutoRigTabEl?.addEventListener('click', () => runAutoRig(true));

  btnApplyEl?.addEventListener('click', async () => {
    const version = loadVersion;
    const execute = (update) => {
      if (!openState || version !== loadVersion) return;
      update?.({ progress: 28, status: 'Preparing clean geometry & skeleton payload...' });
      const payload = cloneCleanPayloadForOutput();
      if (!payload) return;
      update?.({ progress: 70, status: `Binding to ${formatTargetLabel(activeTarget)}...` });
      const res = assetManager?.applyEditedModel?.(activeTarget, payload);
      if (res?.ok) {
        setDirty(false);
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

  btnBatchExportEl?.addEventListener('click', async () => {
    if (!assetManager?.exportAllModifiedSlotsZip) return;
    btnBatchExportEl.disabled = true;
    btnBatchExportEl.textContent = 'ARCHIVING...';
    try {
      const runBatch = async (update) => {
        const activePayload = editorDirty ? cloneCleanPayloadForOutput() : null;
        return assetManager.exportAllModifiedSlotsZip({
          activeEditorOverride: activePayload
            ? { target: activeTarget, payload: activePayload, isDirty: true }
            : null,
          onProgress: ({ current, total, label }) => {
            const pct = Math.min(92, 14 + Math.round((current / Math.max(1, total)) * 78));
            update?.({
              progress: pct,
              status: `Packing ${label} (${current}/${total})...`,
            });
          },
        });
      };

      const res = loadingScreen?.runTask
        ? await loadingScreen.runTask(
            {
              eyebrow: 'PROJECT BACKUP ARCHIVE',
              title: 'BATCH EXPORTING MODIFIED SLOTS',
              status: 'Scanning modified characters, enemies & world slots...',
              progress: 10,
              theme: 'gold',
              minDurationMs: 240,
            },
            runBatch
          )
        : await runBatch();

      if (res?.ok) {
        showFeedback(
          `Archived ${res.exportedCount} modified asset(s) into "${res.fileName}" (${Math.max(1, Math.round((res.bytes || 0) / 1024))} KB).`,
          'gold'
        );
      } else {
        showFeedback(res?.error || 'No modified slots found to batch export.', res?.empty ? 'info' : 'error');
      }
    } finally {
      btnBatchExportEl.disabled = false;
      btnBatchExportEl.textContent = 'BATCH EXPORT ALL SLOTS';
    }
  });

  // Viewport Toolbar Buttons
  btnToggleSkeletonEl?.addEventListener('click', () => {
    showSkeleton = !showSkeleton;
    if (skeletonHelper) {
      skeletonHelper.visible = showSkeleton;
      if (showSkeleton) skeletonHelper.update();
    }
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
  btnAutoUvToolbarEl?.addEventListener('click', () => runAutoUvUnwrap());

  // Transform Bindings
  transformScopeEl?.addEventListener('change', () => syncTransformInputs());

  function commitTransform() {
    activeModelRoot.updateMatrixWorld(true);
    if (skeletonHelper?.visible) skeletonHelper.update();
    if (boxHelper?.visible) boxHelper.update();
    setDirty(true);
  }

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
    commitTransform();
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
      commitTransform();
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
      commitTransform();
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
        : (bossForTarget(activeTarget)?.height ?? ((activeTarget === 'enemy:cultist' || activeTarget === 'enemy:elder') ? 1.98 : 1.88)) /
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
    commitTransform();
    showFeedback('Scaled and grounded model to match game proportions.', 'gold');
  });

  btnResetTransformEl?.addEventListener('click', () => {
    const node = getActiveTransformNode();
    if (!node) return;
    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.set(1, 1, 1);
    syncTransformInputs();
    commitTransform();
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
    commitTransform();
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
      setDirty(true);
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
    if (mats.length > 0) setDirty(true);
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
    const version = loadVersion;
    const slot = pendingTexSlot;
    texLoader.load(
      url,
      (tex) => {
        URL.revokeObjectURL(url);
        if (!openState || version !== loadVersion) {
          tex.dispose();
          return;
        }
        tex.colorSpace = slot === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        updateMaterials((mat) => {
          if (slot === 'color') {
            mat.map = tex;
            if (mat.color && mat.color.getHex() === 0x000000) mat.color.setHex(0xffffff);
          } else if (slot === 'normal') {
            mat.normalMap = tex;
          } else if (slot === 'roughness') {
            mat.roughnessMap = tex;
          } else if (slot === 'metalness') {
            mat.metalnessMap = tex;
          }
        });
        syncMaterialInputs();
        showFeedback(`Applied ${slot} texture "${file.name}".`, 'info');
      },
      undefined,
      () => {
        URL.revokeObjectURL(url);
        if (!openState || version !== loadVersion) return;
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
      syncMaterialInputs();
      showFeedback(`Cleared ${slot} texture map.`, 'info');
    });
  });

  function clearAuditMissingFlags(channels) {
    const audit = activeModelRoot?.userData?.glbUploadAudit;
    if (!audit || !Array.isArray(audit.missingChannels)) return;
    const set = new Set(channels || []);
    audit.missingChannels = audit.missingChannels.filter((c) => !set.has(c));
  }

  function generateProceduralChannels(channels, label = 'PBR') {
    if (!activeModelRoot) return;
    const targetNode = !applyMatToAll && selectedNode?.isMesh ? selectedNode : activeModelRoot;
    const res = autoGenerateModelTextures(targetNode, {
      target: activeTarget,
      sourceName: activeSourceName || 'Model',
      overwriteExisting: true,
      channels,
    });
    clearAuditMissingFlags(channels);
    setDirty(true);
    syncMaterialInputs();
    showFeedback(
      `Generated procedural ${label} map across ${res.updatedMaterials} material(s).`,
      'gold'
    );
  }

  btnScanMapsEl?.addEventListener('click', () => {
    renderTextureValidator();
    showFeedback('Rescanned GLB materials & PBR texture channels.', 'info');
  });

  btnGenMissingEl?.addEventListener('click', () => {
    if (!activeModelRoot) return;
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const scan = inspectModelTextureMaps(activeModelRoot, {
      scopeMesh,
      glbAuditRoot: activeModelRoot,
    });
    const missing = Object.values(scan.channels)
      .filter((c) => c.status === 'missing' || c.status === 'partial')
      .map((c) => c.key);
    const glbAuditMissing = Object.values(scan.channels)
      .filter((c) => c.status === 'procedural' && c.glbMissingOnUpload)
      .map((c) => c.key);
    const targetChannels = missing.length > 0 ? missing : glbAuditMissing;
    if (targetChannels.length === 0) {
      renderTextureValidator();
      showFeedback('All 4 PBR texture channels are already populated.', 'info');
      return;
    }
    const targetNode = scopeMesh || activeModelRoot;
    const res = autoGenerateModelTextures(targetNode, {
      target: activeTarget,
      sourceName: activeSourceName || 'Model',
      overwriteExisting: missing.length === 0,
      channels: targetChannels,
    });
    clearAuditMissingFlags(targetChannels);
    setDirty(true);
    syncMaterialInputs();
    showFeedback(
      `Generated [${targetChannels.join(', ')}] maps across ${res.updatedMaterials} material(s).`,
      'gold'
    );
  });

  valGenBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const ch = btn.dataset.meValGen;
      if (!ch) return;
      generateProceduralChannels([ch], ch.toUpperCase());
    });
  });

  btnAutoGenTexEl?.addEventListener('click', () => {
    generateProceduralChannels(['color', 'normal', 'roughness', 'metalness'], 'ALL 4 PBR');
  });

  function runTextureDenoise() {
    if (!activeModelRoot) return;
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const scopedMats = matsFromValidatorScope(scopeMesh);
    const hasProc = scopedMats.some(
      (m) =>
        (m.normalMap &&
          !isBlankThumbTexture(m.normalMap) &&
          m.normalMap.userData?.isProceduralGenerated) ||
        (m.roughnessMap &&
          !isBlankThumbTexture(m.roughnessMap) &&
          m.roughnessMap.userData?.isProceduralGenerated)
    );
    let res = denoiseModelPbrTextures(activeModelRoot, {
      scopeMesh,
      channels: ['normal', 'roughness'],
      proceduralOnly: hasProc,
    });
    if (res.denoisedMaps === 0 && hasProc) {
      res = denoiseModelPbrTextures(activeModelRoot, {
        scopeMesh,
        channels: ['normal', 'roughness'],
        proceduralOnly: false,
      });
    }
    if (res.denoisedMaps > 0) {
      setDirty(true);
      syncMaterialInputs();
      const msg = `Denoised ${res.normalCount} Normal and ${res.roughnessCount} Roughness map(s) across ${res.updatedMaterials} material(s).`;
      showFeedback(msg, 'gold');
      onLog?.(`✨ PBR Denoise: ${msg} (${activeSourceName})`, 'special');
    } else {
      showFeedback(
        'No Normal or Roughness maps found on the active selection to denoise. Generate PBR maps first.',
        'info'
      );
    }
  }

  function runAutoUvUnwrap() {
    if (!activeModelRoot) return;
    const scopeMesh = !applyMatToAll && selectedNode?.isMesh ? selectedNode : null;
    const res = autoUnwrapModelUVs(activeModelRoot, {
      scopeMesh,
      force: true,
    });
    if (res.unwrappedCount === 0) {
      showFeedback('No valid mesh geometry available to unwrap UVs.', 'error');
      return;
    }
    const freshReport = verifySceneGraphIntegrity(activeModelRoot, {
      fileName: sourceInputEl?.value || activeSourceName || 'Active_Model',
      target: activeTarget,
      animations: activeAnimations,
      phase: 'post-auto-uv',
    });
    activeModelRoot.userData.integrityReport = freshReport;
    setIntegrityReport(freshReport, false);
    updateSkeletonStatusAndDiagnostics();
    rebuildHelpers();
    syncMaterialInputs();
    setDirty(true);

    const extra = res.expandedIndexedCount > 0 ? ` (${res.expandedIndexedCount} seam-split)` : '';
    const msg =
      res.repairedCount > 0
        ? `Auto-UV Unwrapped ${res.unwrappedCount} mesh(es), repairing ${res.repairedCount} invalid/missing UV map(s)${extra}.`
        : `Auto-UV Unwrapped ${res.unwrappedCount} mesh(es) with clean 6-face Box-Atlas UVs${extra}.`;
    showFeedback(msg, 'gold');
    onLog?.(`🗺️ Auto-UV: ${msg} (${activeSourceName})`, 'special');
  }

  btnDenoiseTexEl?.addEventListener('click', runTextureDenoise);
  btnAutoUvEl?.addEventListener('click', runAutoUvUnwrap);

  // Auto-LOD Helpers & Bindings
  function updateLiveLodPill() {
    if (!lodLivePillEl) return;
    const lodState = inspectModelLods(activeModelRoot);
    lodLivePillEl.classList.remove('is-ok', 'is-warn');
    if (!lodState.hasLod) {
      lodLivePillEl.textContent = 'NO LOD';
      lodLivePillEl.classList.add('is-warn');
      return;
    }
    let distText = '';
    if (camera && activeModelRoot) {
      camera.getWorldPosition(_lodCamPos);
      activeModelRoot.getWorldPosition(_lodObjPos);
      distText = ` · ${_lodCamPos.distanceTo(_lodObjPos).toFixed(1)}m`;
    }
    lodLivePillEl.textContent = `LOD${lodState.activeLevel}${distText}`;
    lodLivePillEl.classList.add('is-ok');
  }

  function syncLodUi(applyPreset = false) {
    const lodState = inspectModelLods(activeModelRoot);
    const preset = getDefaultLodPreset(activeTarget);
    if (applyPreset) {
      if (lodState.hasLod) {
        if (lod1DistEl) lod1DistEl.value = String(Math.round(lodState.lod1Distance));
        if (lod2DistEl) lod2DistEl.value = String(Math.round(lodState.lod2Distance));
      } else {
        if (lod1DistEl) lod1DistEl.value = String(preset.lod1Distance);
        if (lod2DistEl) lod2DistEl.value = String(preset.lod2Distance);
        if (lod1RatioEl) lod1RatioEl.value = String(Math.round(preset.lod1Ratio * 100));
        if (lod2RatioEl) lod2RatioEl.value = String(Math.round(preset.lod2Ratio * 100));
      }
    }

    if (lodBadgeEl) {
      lodBadgeEl.classList.remove('is-ok', 'is-warn');
      if (lodState.hasLod) {
        lodBadgeEl.textContent = `${lodState.groupCount}×LOD`;
        lodBadgeEl.classList.add('is-ok');
      } else {
        lodBadgeEl.textContent = 'NONE';
        lodBadgeEl.classList.add('is-warn');
      }
    }
    btnAutoLodEl?.classList.toggle('is-active', lodState.hasLod);

    if (lodDiagEl) {
      if (!activeModelRoot) {
        lodDiagEl.textContent = 'Load or import a 3D model to generate Auto-LOD chains.';
      } else if (lodState.hasLod) {
        const pct =
          lodState.lod0Tris > 0
            ? Math.max(0, Math.round((1 - lodState.lod2Tris / lodState.lod0Tris) * 100))
            : 0;
        lodDiagEl.textContent = `${lodState.groupCount} LOD group(s): ${lodState.lod0Tris.toLocaleString()} → ${lodState.lod1Tris.toLocaleString()} (${lodState.lod1Distance}m) → ${lodState.lod2Tris.toLocaleString()} tris (${lodState.lod2Distance}m, -${pct}%).`;
      } else {
        lodDiagEl.textContent =
          'Single detail level active. Click Auto-LOD to generate medium/low-poly LODs with in-game distance switching.';
      }
    }

    const hasMeshes = getPrimaryMeshes(activeModelRoot).length > 0;
    if (btnAutoLodEl) btnAutoLodEl.disabled = !hasMeshes;
    if (btnAutoLodPanelEl) btnAutoLodPanelEl.disabled = !hasMeshes;
    if (btnClearLodEl) btnClearLodEl.disabled = !lodState.hasLod;
    updateLiveLodPill();
  }

  function runAutoLodGeneration() {
    if (!activeModelRoot) return;
    resetAnimationPoseCleanly();
    const preset = getDefaultLodPreset(activeTarget);
    const lod1Distance = Math.max(2, Number(lod1DistEl?.value) || preset.lod1Distance);
    const lod2Distance = Math.max(lod1Distance + 2, Number(lod2DistEl?.value) || preset.lod2Distance);
    const lod1Ratio = Math.max(0.15, Math.min(0.85, (Number(lod1RatioEl?.value) || 50) / 100));
    const lod2Ratio = Math.max(0.08, Math.min(lod1Ratio - 0.05, (Number(lod2RatioEl?.value) || 22) / 100));

    if (lod1DistEl) lod1DistEl.value = String(Math.round(lod1Distance));
    if (lod2DistEl) lod2DistEl.value = String(Math.round(lod2Distance));

    const stats = generateAutoLodsForModel(activeModelRoot, {
      target: activeTarget,
      lod1Distance,
      lod2Distance,
      lod1Ratio,
      lod2Ratio,
      camera,
    });

    if (stats.lodGroupCount === 0) {
      showFeedback(
        'Mesh already ultra-low poly (<16 triangles) — no LOD reduction needed.',
        'info'
      );
      syncLodUi(false);
      return;
    }

    if (selectedNode && !selectedNode.parent) {
      selectedNode = stats.primaryMesh || activeModelRoot;
    }

    const freshReport = verifySceneGraphIntegrity(activeModelRoot, {
      fileName: sourceInputEl?.value || activeSourceName || 'Active_Model',
      target: activeTarget,
      animations: activeAnimations,
      phase: 'post-auto-lod',
    });
    activeModelRoot.userData.integrityReport = freshReport;
    setIntegrityReport(freshReport, false);
    setupAnimationMixer();
    updateSkeletonStatusAndDiagnostics();
    rebuildHelpers();
    renderOutliner();
    syncLodUi(false);
    setDirty(true);

    const msg = `Generated ${stats.lodGroupCount} Auto-LOD group(s): LOD0 ${stats.lod0Tris.toLocaleString()} → LOD1 ${stats.lod1Tris.toLocaleString()} (${stats.lod1Distance}m) → LOD2 ${stats.lod2Tris.toLocaleString()} tris (${stats.lod2Distance}m, -${stats.reductionPct}%).`;
    showFeedback(msg, 'gold');
    onLog?.(`⚡ Auto-LOD: ${msg} (${activeSourceName})`, 'special');
  }

  function runClearAutoLods() {
    if (!activeModelRoot) return;
    const count = unwrapAutoLods(activeModelRoot);
    if (count > 0) {
      setupAnimationMixer();
      updateSkeletonStatusAndDiagnostics();
      rebuildHelpers();
      renderOutliner();
      syncLodUi(false);
      setDirty(true);
      showFeedback(`Removed ${count} Auto-LOD container(s), restoring base LOD0 meshes.`, 'info');
    }
  }

  btnAutoLodEl?.addEventListener('click', runAutoLodGeneration);
  btnAutoLodPanelEl?.addEventListener('click', runAutoLodGeneration);
  btnClearLodEl?.addEventListener('click', runClearAutoLods);

  // Vertex Painter & Procedural Blending Bindings
  function syncVertexPainterInputs() {
    const scopeMesh = !vpScopeAll && selectedNode?.isMesh ? selectedNode : null;
    const state = inspectModelVertexPaintState(activeModelRoot, scopeMesh);
    vpBlendMode = state.blendMode || 'tint';
    vpBlendStrength = state.blendStrength ?? 0.9;
    vpBlendNoise = state.noiseScale ?? 5.5;

    if (vpToggleBrushEl) {
      vpToggleBrushEl.classList.toggle('is-active', vpBrushEnabled);
      vpToggleBrushEl.textContent = vpBrushEnabled
        ? 'BRUSH: PAINT ACTIVE (DRAG MESH)'
        : 'BRUSH PAUSED (ORBIT ONLY)';
    }
    viewportHostEl?.classList.toggle('is-painting', activeTab === 'vertex' && vpBrushEnabled);

    for (const btn of vpModeBtns) {
      btn.classList.toggle('is-active', btn.dataset.meVpMode === vpMode);
    }
    if (vpColorEl) vpColorEl.value = vpColorHex;
    if (vpRadiusEl) vpRadiusEl.value = vpBrushRadius.toFixed(2);
    if (vpRadiusValEl) vpRadiusValEl.textContent = `${vpBrushRadius.toFixed(2)}m`;
    if (vpStrengthEl) vpStrengthEl.value = vpBrushStrength.toFixed(2);
    if (vpStrengthValEl) vpStrengthValEl.textContent = vpBrushStrength.toFixed(2);
    if (vpFalloffEl) vpFalloffEl.value = vpBrushFalloff.toFixed(2);
    if (vpFalloffValEl) vpFalloffValEl.textContent = vpBrushFalloff.toFixed(2);

    if (vpBlendModeEl) vpBlendModeEl.value = vpBlendMode;
    if (vpBlendHintEl) {
      vpBlendHintEl.textContent =
        VERTEX_BLEND_MODES[vpBlendMode]?.hint || VERTEX_BLEND_MODES.tint.hint;
    }
    if (vpBlendStrengthEl) vpBlendStrengthEl.value = vpBlendStrength.toFixed(2);
    if (vpBlendStrengthValEl) vpBlendStrengthValEl.textContent = vpBlendStrength.toFixed(2);
    if (vpBlendNoiseEl) vpBlendNoiseEl.value = vpBlendNoise.toFixed(1);
    if (vpBlendNoiseValEl) vpBlendNoiseValEl.textContent = vpBlendNoise.toFixed(1);
    if (btnVpFillEl) btnVpFillEl.textContent = scopeMesh ? 'FILL MESH' : 'FILL ALL';
    if (btnVpResetEl) btnVpResetEl.textContent = scopeMesh ? 'RESET MESH' : 'RESET ALL';
    if (btnVpUndoEl) btnVpUndoEl.disabled = !paintHistory.canUndo;

    if (vpDiagEl) {
      if (!activeModelRoot || state.totalVertices === 0) {
        vpDiagEl.textContent = 'No mesh loaded to paint vertex colors.';
      } else {
        const targetText = scopeMesh ? `"${scopeMesh.name || 'Part'}"` : 'All Primary Meshes';
        vpDiagEl.textContent = `${targetText} · ${state.totalVertices.toLocaleString()} verts · ${
          state.hasVertexColors ? 'COLOR_0 Active' : 'Ready (Init on Paint)'
        } · Shader: ${VERTEX_BLEND_MODES[vpBlendMode]?.label || 'Standard Tint'}`;
      }
    }
  }

  function applyCurrentBlendMode() {
    if (!activeModelRoot) return;
    const scopeMesh = !vpScopeAll && selectedNode?.isMesh ? selectedNode : null;
    applyVertexBlendModeToModel(activeModelRoot, {
      scopeMesh,
      mode: vpBlendMode,
      strength: vpBlendStrength,
      noiseScale: vpBlendNoise,
    });
    setDirty(true);
    syncVertexPainterInputs();
  }

  vpToggleBrushEl?.addEventListener('click', () => {
    vpBrushEnabled = !vpBrushEnabled;
    if (!vpBrushEnabled && vpBrushCursor) vpBrushCursor.visible = false;
    syncVertexPainterInputs();
  });

  vpScopeAllEl?.addEventListener('change', (e) => {
    vpScopeAll = Boolean(e.target.checked);
    syncVertexPainterInputs();
  });

  vpModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      vpMode = btn.dataset.meVpMode || 'paint';
      vpBrushEnabled = true;
      syncVertexPainterInputs();
    });
  });

  vpColorEl?.addEventListener('input', (e) => {
    vpColorHex = e.target.value || '#ffffff';
    vpMode = 'paint';
    vpBrushEnabled = true;
    syncVertexPainterInputs();
  });

  vpSwatchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      vpColorHex = btn.dataset.meVpSwatch || '#ff0000';
      vpMode = 'paint';
      vpBrushEnabled = true;
      syncVertexPainterInputs();
    });
  });

  vpRadiusEl?.addEventListener('input', (e) => {
    vpBrushRadius = Math.max(0.04, Number(e.target.value) || 0.34);
    if (vpRadiusValEl) vpRadiusValEl.textContent = `${vpBrushRadius.toFixed(2)}m`;
    if (vpBrushCursor?.visible) vpBrushCursor.scale.setScalar(vpBrushRadius);
  });

  vpStrengthEl?.addEventListener('input', (e) => {
    vpBrushStrength = Math.max(0.05, Number(e.target.value) || 0.68);
    if (vpStrengthValEl) vpStrengthValEl.textContent = vpBrushStrength.toFixed(2);
  });

  vpFalloffEl?.addEventListener('input', (e) => {
    vpBrushFalloff = Math.max(0, Number(e.target.value) || 0.65);
    if (vpFalloffValEl) vpFalloffValEl.textContent = vpBrushFalloff.toFixed(2);
  });

  function undoPaint() {
    if (!paintHistory.undo()) return;
    setDirty(true);
    syncVertexPainterInputs();
    showFeedback('Undid the last paint action.', 'info');
  }

  btnVpUndoEl?.addEventListener('click', undoPaint);
  modalEl?.addEventListener('keydown', (event) => {
    if (zones.active || activeTab !== 'vertex' || event.target.matches('input, textarea, select')) return;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyZ') {
      event.preventDefault();
      undoPaint();
    }
  });

  function fillSelection(colorHex) {
    if (!activeModelRoot) return;
    finishPaintStroke();
    const scopeMesh = !vpScopeAll && selectedNode?.isMesh ? selectedNode : null;
    const count = fillModelVertexColors(activeModelRoot, {
      scopeMesh, colorHex, beforePaint: paintHistory.beforePaint,
    });
    paintHistory.commit();
    if (count > 0) {
      setDirty(true);
      syncVertexPainterInputs();
      showFeedback(`Filled ${count} mesh(es) with ${colorHex.toUpperCase()}.`, 'gold');
    }
  }

  btnVpFillEl?.addEventListener('click', () => fillSelection(vpColorHex));
  btnVpResetEl?.addEventListener('click', () => fillSelection('#ffffff'));

  vpBlendModeEl?.addEventListener('change', (e) => {
    vpBlendMode = e.target.value || 'tint';
    applyCurrentBlendMode();
    showFeedback(
      `Applied shader mode: ${VERTEX_BLEND_MODES[vpBlendMode]?.label || vpBlendMode}. Paint R/G/B/Dark masks to preview!`,
      'gold'
    );
  });

  vpBlendStrengthEl?.addEventListener('input', (e) => {
    vpBlendStrength = Math.max(0, Number(e.target.value) || 0.9);
    if (vpBlendStrengthValEl) vpBlendStrengthValEl.textContent = vpBlendStrength.toFixed(2);
    applyCurrentBlendMode();
  });

  vpBlendNoiseEl?.addEventListener('input', (e) => {
    vpBlendNoise = Math.max(1, Number(e.target.value) || 5.5);
    if (vpBlendNoiseValEl) vpBlendNoiseValEl.textContent = vpBlendNoise.toFixed(1);
    applyCurrentBlendMode();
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
    skeletonHelper?.update();
  }

  [boneRotXEl, boneRotYEl, boneRotZEl].forEach((el) => {
    el?.addEventListener('input', applyBoneRotationFromSliders);
  });

  btnResetBoneEl?.addEventListener('click', () => {
    if (!selectedBone) return;
    selectedBone.rotation.set(0, 0, 0);
    selectedBone.updateMatrixWorld(true);
    skeletonHelper?.update();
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
      update?.({ progress: 25, status: 'Initializing 3D Studio WebGL renderer & lights...' });
      initViewportIfNeeded();
      openState = true;
      lastViewportW = 0;
      lastViewportH = 0;
      modalEl.classList.remove('hidden');
      onOpen?.();
      modalEl.querySelector('.me-modal-card').scrollTop = 0;
      switchTab('transform');
      resizeViewport();
      scheduleViewportResize();
      update?.({ progress: 62, status: `Loading ${formatTargetLabel(resolvedTarget)}...` });
      try {
        loadTargetFromGameOrProxy(resolvedTarget);
      } catch (err) {
        console.error('[ModelAssetEditor] Failed loading active slot:', err);
        showFeedback(`Loaded fallback studio view (${err?.message || 'slot reload error'}).`, 'error');
      }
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
    if (!modalEl || !openState || !canDiscard() || !zones.leave()) return;
    loadVersion++;
    openState = false;
    modalEl.classList.add('hidden');
    stopRenderLoop();
    isPaintingStroke = false;
    wasPaintingStroke = false;
    strokeMeshes.clear();
    if (vpBrushCursor) vpBrushCursor.visible = false;
    if (controls) controls.enabled = true;
    try {
      releasePreview();
      setDirty(false);
    } catch (error) {
      console.warn('[ModelAssetEditor] Could not release preview:', error);
    } finally {
      onClose?.();
    }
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
