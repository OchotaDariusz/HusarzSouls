import { roadX, TOWER_Z } from '../scene/TowerRoad.js';

const EMPTY = [];

/**
 * Cache the static floor and obstacle artwork for one HUD. Reuse its layout
 * for dynamic hazards, actors and markers, which still draw every frame.
 */
export function createMinimapTerrain(minimapCanvas) {
  const terrain = minimapCanvas.ownerDocument.createElement('canvas');
  const minimapCtx = terrain.getContext('2d');
  // The arena mutates its obstacle array in place as rings open or reset.
  const markers = [];
  let layout;

  function unchanged(obstacles) {
    if (markers.length !== obstacles.length) return false;
    for (let i = 0; i < obstacles.length; i++) {
      const a = markers[i], b = obstacles[i];
      if (a.x !== b.x || a.z !== b.z || a.kind !== b.kind || a.radius !== b.radius) return false;
    }
    return true;
  }

  return function terrainFor({
    mapId = 'citadel',
    visualRadius = 34.0,
    baseRadius = 34.0,
    radiusStep = 8.0,
    fullMapRadius = 92,
    wave = 1,
    obstacles = EMPTY,
  }) {
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    if (layout && layout.w === w && layout.h === h && layout.wave === wave && layout.mapId === mapId &&
        layout.visualRadius === visualRadius && layout.fullMapRadius === fullMapRadius &&
        layout.baseRadius === baseRadius && layout.radiusStep === radiusStep && unchanged(obstacles)) {
      return layout;
    }
    if (terrain.width !== w) terrain.width = w;
    if (terrain.height !== h) terrain.height = h;
    minimapCtx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radiusPx = Math.min(cx, cy) - 8;

    // Auto-scale smoothly so both the expanding discovered boundary and outer shrouded frontier remain clear
    const viewRadius = Math.min(fullMapRadius + 6, Math.max(baseRadius * 1.44, visualRadius * 1.2));
    const scale = radiusPx / viewRadius;
    const discoveredPx = Math.min(radiusPx, visualRadius * scale);

    // 1. Deep obsidian outer shroud (high contrast against bright 3D arenas)
    minimapCtx.fillStyle =
      mapId === 'highlands'
        ? 'rgba(8, 15, 13, 0.90)'
        : mapId === 'volcano'
          ? 'rgba(14, 8, 9, 0.92)'
          : 'rgba(8, 8, 12, 0.91)';
    minimapCtx.fillRect(0, 0, w, h);

    // Subtle full-world horizon ring inside the shroud
    const fullHorizonPx = fullMapRadius * scale;
    if (fullHorizonPx <= radiusPx) {
      minimapCtx.strokeStyle = 'rgba(196, 168, 120, 0.22)';
      minimapCtx.lineWidth = 1.2;
      minimapCtx.setLineDash([5, 6]);
      minimapCtx.beginPath();
      minimapCtx.arc(cx, cy, fullHorizonPx, 0, Math.PI * 2);
      minimapCtx.stroke();
      minimapCtx.setLineDash([]);
    }

    // 2. Discovered playable floor disc (tinted per map for instant orientation)
    const floorGrad = minimapCtx.createRadialGradient(cx, cy, 6, cx, cy, Math.max(10, discoveredPx));
    if (mapId === 'volcano') {
      floorGrad.addColorStop(0, 'rgba(66, 28, 32, 0.96)');
      floorGrad.addColorStop(0.68, 'rgba(92, 30, 22, 0.92)');
      floorGrad.addColorStop(1, 'rgba(164, 52, 22, 0.88)');
    } else if (mapId === 'highlands') {
      floorGrad.addColorStop(0, 'rgba(30, 56, 40, 0.96)');
      floorGrad.addColorStop(0.62, 'rgba(26, 52, 34, 0.93)');
      floorGrad.addColorStop(1, 'rgba(18, 38, 24, 0.90)');
    } else {
      floorGrad.addColorStop(0, 'rgba(36, 32, 42, 0.96)');
      floorGrad.addColorStop(0.62, 'rgba(24, 23, 30, 0.94)');
      floorGrad.addColorStop(1, 'rgba(16, 18, 24, 0.92)');
    }
    minimapCtx.fillStyle = floorGrad;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.fill();

    // 3. Astrolabe cardinal crosshairs & concentric range rings
    minimapCtx.strokeStyle = 'rgba(218, 178, 108, 0.14)';
    minimapCtx.lineWidth = 1;
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx - radiusPx, cy);
    minimapCtx.lineTo(cx + radiusPx, cy);
    minimapCtx.moveTo(cx, cy - radiusPx);
    minimapCtx.lineTo(cx, cy + radiusPx);
    minimapCtx.stroke();

    // Diagonal faint bearing hairlines
    const diagSpan = radiusPx * Math.SQRT1_2;
    minimapCtx.strokeStyle = 'rgba(218, 178, 108, 0.07)';
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx - diagSpan, cy - diagSpan);
    minimapCtx.lineTo(cx + diagSpan, cy + diagSpan);
    minimapCtx.moveTo(cx + diagSpan, cy - diagSpan);
    minimapCtx.lineTo(cx - diagSpan, cy + diagSpan);
    minimapCtx.stroke();

    // Inner combat ring reference
    minimapCtx.strokeStyle = 'rgba(220, 184, 118, 0.18)';
    minimapCtx.lineWidth = 1.1;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 15.5 * scale, 0, Math.PI * 2);
    minimapCtx.stroke();

    const maxRings = Math.max(1, wave);
    for (let rIdx = 1; rIdx < maxRings; rIdx++) {
      const wr = (baseRadius + (rIdx - 1) * radiusStep) * scale;
      if (wr >= discoveredPx - 1) break;
      minimapCtx.strokeStyle = 'rgba(208, 162, 88, 0.28)';
      minimapCtx.lineWidth = 1.1;
      minimapCtx.setLineDash([4, 5]);
      minimapCtx.beginPath();
      minimapCtx.arc(cx, cy, wr, 0, Math.PI * 2);
      minimapCtx.stroke();
      minimapCtx.setLineDash([]);
    }

    // 8 radial causeway lines in expanded rings
    if (mapId === 'tower') {
      minimapCtx.strokeStyle = '#e9be78';
      minimapCtx.lineWidth = 2;
      minimapCtx.beginPath();
      minimapCtx.moveTo(cx, cy);
      for (let z = 1; z <= TOWER_Z; z++) minimapCtx.lineTo(cx - roadX(z) * scale, cy - z * scale);
      minimapCtx.stroke();
      minimapCtx.strokeRect(cx - 5, cy - TOWER_Z * scale - 5, 10, 10);
    } else if (visualRadius > baseRadius + 0.5) {
      minimapCtx.strokeStyle = 'rgba(224, 206, 176, 0.18)';
      minimapCtx.lineWidth = 2.6;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const dx = -Math.cos(a);
        const dy = -Math.sin(a);
        minimapCtx.beginPath();
        minimapCtx.moveTo(cx + dx * (baseRadius * scale), cy + dy * (baseRadius * scale));
        minimapCtx.lineTo(cx + dx * discoveredPx, cy + dy * discoveredPx);
        minimapCtx.stroke();
      }
    }

    // 4. Discovered Arena Obstacles (beveled stone pillars, canopy trees, glowing braziers/monoliths)
    for (const obs of obstacles) {
      if (obs.kind === 'bonfire') continue;
      if (Math.hypot(obs.x, obs.z) > visualRadius + 1.0) continue;
      const ox = cx - obs.x * scale;
      const oy = cy - obs.z * scale;
      const r = Math.max(2.6, Math.min(5.8, obs.radius * scale));

      if (obs.kind === 'tree') {
        minimapCtx.fillStyle = 'rgba(18, 42, 24, 0.85)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r * 1.32, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.fillStyle = 'rgba(76, 176, 98, 0.88)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r * 1.05, 0, Math.PI * 2);
        minimapCtx.fill();
      } else if (obs.kind === 'monolith' || obs.kind === 'brazier') {
        const isBrazier = obs.kind === 'brazier';
        minimapCtx.fillStyle = isBrazier ? 'rgba(255, 168, 66, 0.94)' : 'rgba(96, 224, 248, 0.92)';
        minimapCtx.strokeStyle = 'rgba(12, 10, 14, 0.9)';
        minimapCtx.lineWidth = 1.4;
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();
      } else {
        const side = r * 1.85;
        minimapCtx.fillStyle = 'rgba(196, 184, 164, 0.78)';
        minimapCtx.strokeStyle = 'rgba(14, 12, 16, 0.92)';
        minimapCtx.lineWidth = 1.4;
        minimapCtx.fillRect(ox - side * 0.5, oy - side * 0.5, side, side);
        minimapCtx.strokeRect(ox - side * 0.5, oy - side * 0.5, side, side);
      }
    }

    markers.length = obstacles.length;
    for (let i = 0; i < obstacles.length; i++) {
      const { x, z, kind, radius } = obstacles[i];
      const marker = markers[i] ??= {};
      marker.x = x;
      marker.z = z;
      marker.kind = kind;
      marker.radius = radius;
    }
    layout = { terrain, w, h, cx, cy, radiusPx, scale, discoveredPx, visualRadius, fullMapRadius, baseRadius, radiusStep, wave, mapId };
    return layout;
  };
}
