// Scene graph integrity checker (PlayCanvas engine compatible)

function makeIssue(severity, code, title, detail, nodeName = null) {
  return {
    severity, // 'error' | 'warning' | 'info'
    code,
    title,
    detail,
    nodeName: nodeName || null,
  };
}

function isFiniteVec3(vec) {
  return (
    vec &&
    Number.isFinite(vec.x) &&
    Number.isFinite(vec.y) &&
    Number.isFinite(vec.z)
  );
}

/**
 * Inspects a loaded Three.js scene graph (GLB/GLTF/OBJ/FBX) BEFORE scaling,
 * grounding, auto-texturing, or auto-rigging runs.
 * Returns a plain JSON-serializable report suitable for UI rendering, logging,
 * and storing in object.userData.integrityReport.
 */
export function verifySceneGraphIntegrity(sceneRoot, options = {}) {
  const {
    fileName = 'Unnamed_Asset',
    fileExt = '',
    fileSize = 0,
    target = 'player',
    animations = [],
    parseError = null,
    phase = 'pre-process',
  } = options;

  const issues = [];
  const malformedMeshes = [];
  const rootBones = [];
  const rootBoneNames = [];
  const orphanedBones = [];
  const boneNames = [];
  const meshNames = [];

  let nodeCount = 0;
  let groupCount = 0;
  let meshCount = 0;
  let validPositionMeshCount = 0;
  let skinnedMeshCount = 0;
  let boneCount = 0;
  let totalVertices = 0;
  let nonFiniteVertexCount = 0;
  let missingUvMeshCount = 0;
  let missingNormalMeshCount = 0;
  let animationCount = Array.isArray(animations) ? animations.length : 0;

  if (parseError || !sceneRoot) {
    const errText =
      typeof parseError === 'string'
        ? parseError
        : parseError?.message || 'Loader returned no root scene node.';
    issues.push(
      makeIssue(
        'error',
        'PARSE_OR_ROOT_MISSING',
        'Scene Graph Root Missing / Failed Parse',
        errText,
        fileName
      )
    );
    return finalizeReport({
      fileName,
      fileExt,
      fileSize,
      target,
      phase,
      nodeCount,
      groupCount,
      meshCount,
      validPositionMeshCount,
      skinnedMeshCount,
      boneCount,
      totalVertices,
      nonFiniteVertexCount,
      missingUvMeshCount,
      missingNormalMeshCount,
      animationCount,
      rootBoneNames,
      orphanedBoneNames: [],
      malformedMeshes,
      issues,
      canProcess: false,
      parseFailed: Boolean(parseError),
    });
  }

  const allSceneNodes = new Set();
  const nodeNameSet = new Set();
  const sceneBones = [];
  const meshes = [];
  const skinnedMeshes = [];

  sceneRoot.traverse((node) => {
    nodeCount += 1;
    allSceneNodes.add(node);
    if (node.name) nodeNameSet.add(node.name);

    // Transform integrity check
    if (
      !isFiniteVec3(node.position) ||
      !isFiniteVec3(node.scale) ||
      !Number.isFinite(node.rotation?.x) ||
      !Number.isFinite(node.rotation?.y) ||
      !Number.isFinite(node.rotation?.z)
    ) {
      issues.push(
        makeIssue(
          'error',
          'NON_FINITE_TRANSFORM',
          'Malformed Node Transform',
          `Node "${node.name || node.type}" contains NaN or Infinity in position, rotation, or scale.`,
          node.name || node.type
        )
      );
    } else if (
      (node.isMesh || node.isBone) &&
      Math.abs(node.scale.x) < 1e-7 &&
      Math.abs(node.scale.y) < 1e-7 &&
      Math.abs(node.scale.z) < 1e-7
    ) {
      issues.push(
        makeIssue(
          'warning',
          'ZERO_SCALE_NODE',
          'Zero-Scale Scene Node',
          `Node "${node.name || node.type}" has scale (0, 0, 0), making it invisible or collapsing bounds.`,
          node.name || node.type
        )
      );
    }

    if (node.isBone) {
      boneCount += 1;
      sceneBones.push(node);
      boneNames.push(node.name || `Bone_${boneCount}`);
      if (!node.parent || !node.parent.isBone) {
        rootBones.push(node);
        rootBoneNames.push(node.name || `RootBone_${rootBones.length}`);
      }
    } else if (node.isMesh) {
      meshCount += 1;
      meshes.push(node);
      meshNames.push(node.name || `Mesh_${meshCount}`);
      if (node.isSkinnedMesh) {
        skinnedMeshCount += 1;
        skinnedMeshes.push(node);
      }
    } else if (node.isGroup || node.isLOD || node.type === 'Object3D' || node.type === 'Scene') {
      groupCount += 1;
    }
  });

  // Check empty scene graph
  if (!sceneRoot.isMesh && (!sceneRoot.children || sceneRoot.children.length === 0)) {
    issues.push(
      makeIssue(
        'error',
        'EMPTY_SCENE_GRAPH',
        'Empty GLB Scene Graph',
        'The imported root scene node has 0 child nodes. Nothing can be rendered or rigged.',
        sceneRoot.name || fileName
      )
    );
  }

  if (meshCount === 0) {
    issues.push(
      makeIssue(
        'error',
        'NO_MESH_NODES',
        'No Mesh Nodes Found',
        boneCount > 0
          ? `Found ${boneCount} Bone node(s) but 0 Mesh nodes (animation-only or empty armature export).`
          : 'Scene graph contains 0 Mesh nodes. Verify geometry was selected during export.',
        fileName
      )
    );
  }

  // Validate each mesh's geometry and skinning buffers
  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    const mesh = meshes[mIdx];
    const mName = mesh.name || `Mesh_${mIdx + 1}`;
    const geo = mesh.geometry;

    if (!geo || !geo.isBufferGeometry) {
      malformedMeshes.push({ name: mName, reason: 'Missing BufferGeometry' });
      issues.push(
        makeIssue(
          'error',
          'MISSING_GEOMETRY',
          'Malformed Mesh Data (No Geometry)',
          `Mesh "${mName}" has no valid BufferGeometry instance.`,
          mName
        )
      );
      continue;
    }

    const pos = geo.attributes?.position;
    if (!pos || !pos.count || pos.count <= 0) {
      malformedMeshes.push({ name: mName, reason: 'Empty or missing position attribute' });
      issues.push(
        makeIssue(
          'error',
          'EMPTY_POSITION_BUFFER',
          'Malformed Mesh Data (Empty Vertices)',
          `Mesh "${mName}" has missing or 0-vertex position attribute.`,
          mName
        )
      );
      continue;
    }

    if ((pos.itemSize || 0) < 3) {
      malformedMeshes.push({
        name: mName,
        reason: `Invalid position itemSize (${pos.itemSize})`,
      });
      issues.push(
        makeIssue(
          'error',
          'INVALID_POSITION_ITEMSIZE',
          'Malformed Mesh Data (Bad Position Stride)',
          `Mesh "${mName}" position attribute has itemSize=${pos.itemSize} (expected 3).`,
          mName
        )
      );
      continue;
    }

    totalVertices += pos.count;

    // Scan vertex coordinates for NaN / Infinity and compute raw span
    let meshNonFinite = 0;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        meshNonFinite += 1;
      } else {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }
    }

    if (meshNonFinite > 0) {
      nonFiniteVertexCount += meshNonFinite;
      malformedMeshes.push({
        name: mName,
        reason: `${meshNonFinite} NaN/Infinity vertex position(s)`,
      });
      issues.push(
        makeIssue(
          'error',
          'NAN_VERTEX_DATA',
          'Malformed Mesh Data (NaN/Infinity Vertices)',
          `Mesh "${mName}" has ${meshNonFinite} non-finite vertex coordinate(s) out of ${pos.count} vertices.`,
          mName
        )
      );
    } else {
      validPositionMeshCount += 1;
    }

    if (pos.count > 1 && Number.isFinite(minX)) {
      const spanX = maxX - minX;
      const spanY = maxY - minY;
      const spanZ = maxZ - minZ;
      if (spanX < 1e-6 && spanY < 1e-6 && spanZ < 1e-6) {
        malformedMeshes.push({
          name: mName,
          reason: 'Degenerate zero-volume bounding box',
        });
        issues.push(
          makeIssue(
            'warning',
            'DEGENERATE_MESH_BOUNDS',
            'Degenerate Mesh Geometry Bounds',
            `Mesh "${mName}" collapses to a single point (0 volume across ${pos.count} vertices).`,
            mName
          )
        );
      }
    }

    // Validate index buffer
    const indexAttr = geo.index;
    if (indexAttr) {
      if (indexAttr.count <= 0) {
        malformedMeshes.push({ name: mName, reason: 'Empty index buffer' });
        issues.push(
          makeIssue(
            'error',
            'EMPTY_INDEX_BUFFER',
            'Malformed Mesh Data (Empty Index Buffer)',
            `Mesh "${mName}" defines an index buffer with 0 indices.`,
            mName
          )
        );
      } else {
        if (indexAttr.count % 3 !== 0) {
          issues.push(
            makeIssue(
              'warning',
              'INVALID_INDEX_TRIANGLE_MOD',
              'Non-Triangle Index Count',
              `Mesh "${mName}" index count (${indexAttr.count}) is not divisible by 3.`,
              mName
            )
          );
        }
        let outOfRangeIdx = 0;
        for (let i = 0; i < indexAttr.count; i++) {
          const idx = indexAttr.getX(i);
          if (!Number.isFinite(idx) || idx < 0 || idx >= pos.count) {
            outOfRangeIdx += 1;
          }
        }
        if (outOfRangeIdx > 0) {
          malformedMeshes.push({
            name: mName,
            reason: `${outOfRangeIdx} out-of-range face indices`,
          });
          issues.push(
            makeIssue(
              'error',
              'OUT_OF_RANGE_INDICES',
              'Malformed Mesh Data (Out-of-Range Indices)',
              `Mesh "${mName}" has ${outOfRangeIdx} triangle index value(s) outside [0, ${pos.count - 1}].`,
              mName
            )
          );
        }
      }
    } else if (pos.count % 3 !== 0) {
      issues.push(
        makeIssue(
          'warning',
          'NON_TRIANGLE_VERTICES',
          'Non-Triangle Vertex Count',
          `Non-indexed mesh "${mName}" vertex count (${pos.count}) is not divisible by 3.`,
          mName
        )
      );
    }

    // Validate attribute length alignment
    const normalAttr = geo.attributes.normal;
    if (!normalAttr) {
      missingNormalMeshCount += 1;
    } else if (normalAttr.count !== pos.count) {
      malformedMeshes.push({
        name: mName,
        reason: `Normal count (${normalAttr.count}) != vertex count (${pos.count})`,
      });
      issues.push(
        makeIssue(
          'error',
          'ATTR_COUNT_MISMATCH_NORMAL',
          'Malformed Mesh Data (Normal Buffer Mismatch)',
          `Mesh "${mName}" normal buffer count (${normalAttr.count}) does not match position count (${pos.count}).`,
          mName
        )
      );
    }

    const uvAttr = geo.attributes.uv;
    if (!uvAttr) {
      missingUvMeshCount += 1;
    } else if (uvAttr.count !== pos.count) {
      malformedMeshes.push({
        name: mName,
        reason: `UV count (${uvAttr.count}) != vertex count (${pos.count})`,
      });
      issues.push(
        makeIssue(
          'error',
          'ATTR_COUNT_MISMATCH_UV',
          'Malformed Mesh Data (UV Buffer Mismatch)',
          `Mesh "${mName}" UV count (${uvAttr.count}) does not match position count (${pos.count}).`,
          mName
        )
      );
    } else if (uvAttr.count >= 3) {
      let uvNonFinite = 0;
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      const uvStep = Math.max(1, Math.floor(uvAttr.count / 2048));
      for (let i = 0; i < uvAttr.count; i += uvStep) {
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        if (!Number.isFinite(u) || !Number.isFinite(v)) {
          uvNonFinite += 1;
        } else {
          if (u < minU) minU = u;
          if (u > maxU) maxU = u;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (uvNonFinite > 0 || (maxU - minU < 1e-4 && maxV - minV < 1e-4)) {
        missingUvMeshCount += 1;
      }
    }

    // SkinnedMesh skeleton & weight validation
    if (mesh.isSkinnedMesh) {
      const skel = mesh.skeleton;
      if (!skel || !Array.isArray(skel.bones) || skel.bones.length === 0) {
        malformedMeshes.push({
          name: mName,
          reason: 'SkinnedMesh has no bound Skeleton or 0 bones',
        });
        issues.push(
          makeIssue(
            'error',
            'UNBOUND_SKINNED_MESH',
            'Malformed SkinnedMesh (Missing Skeleton Binding)',
            `SkinnedMesh "${mName}" has no bound skeleton bones.`,
            mName
          )
        );
      } else {
        if (
          !Array.isArray(skel.boneInverses) ||
          skel.boneInverses.length !== skel.bones.length
        ) {
          issues.push(
            makeIssue(
              'warning',
              'BONE_INVERSES_MISMATCH',
              'SkinnedMesh Inverse Bind Matrix Mismatch',
              `SkinnedMesh "${mName}" has ${skel.bones.length} bones but ${skel.boneInverses?.length || 0} inverse bind matrices.`,
              mName
            )
          );
        }

        for (const b of skel.bones) {
          if (b && !allSceneNodes.has(b) && !orphanedBones.includes(b)) {
            orphanedBones.push(b);
          }
        }

        const skinIndex = geo.attributes.skinIndex;
        const skinWeight = geo.attributes.skinWeight;
        if (!skinIndex || !skinWeight) {
          malformedMeshes.push({
            name: mName,
            reason: 'SkinnedMesh missing skinIndex/skinWeight attributes',
          });
          issues.push(
            makeIssue(
              'error',
              'MISSING_SKIN_ATTRIBUTES',
              'Malformed SkinnedMesh (Missing Skin Weights)',
              `SkinnedMesh "${mName}" lacks skinIndex or skinWeight geometry attributes.`,
              mName
            )
          );
        } else {
          if (skinIndex.count !== pos.count || skinWeight.count !== pos.count) {
            malformedMeshes.push({
              name: mName,
              reason: 'Skin attribute count mismatch with vertex count',
            });
            issues.push(
              makeIssue(
                'error',
                'SKIN_ATTR_COUNT_MISMATCH',
                'Malformed SkinnedMesh (Skin Attribute Mismatch)',
                `SkinnedMesh "${mName}" skinIndex(${skinIndex.count})/skinWeight(${skinWeight.count}) length differs from vertices(${pos.count}).`,
                mName
              )
            );
          } else {
            let badBoneIdxCount = 0;
            let zeroWeightCount = 0;
            const maxBone = skel.bones.length - 1;
            const stride = Math.min(4, skinIndex.itemSize || 4, skinWeight.itemSize || 4);
            for (let v = 0; v < pos.count; v++) {
              let sum = 0;
              for (let k = 0; k < stride; k++) {
                const bIdx =
                  k === 0
                    ? skinIndex.getX(v)
                    : k === 1
                      ? skinIndex.getY(v)
                      : k === 2
                        ? skinIndex.getZ(v)
                        : skinIndex.getW(v);
                const wVal =
                  k === 0
                    ? skinWeight.getX(v)
                    : k === 1
                      ? skinWeight.getY(v)
                      : k === 2
                        ? skinWeight.getZ(v)
                        : skinWeight.getW(v);
                if (!Number.isFinite(wVal) || wVal < 0) {
                  zeroWeightCount += 1;
                  sum = -1;
                  break;
                }
                if (wVal > 0.0001 && (!Number.isFinite(bIdx) || bIdx < 0 || bIdx > maxBone)) {
                  badBoneIdxCount += 1;
                }
                sum += wVal;
              }
              if (sum >= 0 && sum < 0.0001) {
                zeroWeightCount += 1;
              }
            }
            if (badBoneIdxCount > 0) {
              malformedMeshes.push({
                name: mName,
                reason: `${badBoneIdxCount} out-of-range skin bone index ref(s)`,
              });
              issues.push(
                makeIssue(
                  'error',
                  'SKIN_BONE_INDEX_OOB',
                  'Malformed SkinnedMesh (Invalid Bone Index)',
                  `SkinnedMesh "${mName}" references ${badBoneIdxCount} weighted skin index value(s) beyond skeleton bone count (${skel.bones.length}).`,
                  mName
                )
              );
            }
            if (zeroWeightCount > 0) {
              issues.push(
                makeIssue(
                  'warning',
                  'SKIN_ZERO_WEIGHT_VERTICES',
                  'Unweighted Skin Vertices Detected',
                  `SkinnedMesh "${mName}" has ${zeroWeightCount} vertex/vertices with 0 or invalid bone weight sum (may collapse at origin).`,
                  mName
                )
              );
            }
          }
        }
      }
    }
  }

  // Skeletal Root Node integrity checks
  if (orphanedBones.length > 0) {
    issues.push(
      makeIssue(
        'error',
        'ORPHANED_SKELETAL_ROOT',
        'Missing / Detached Skeletal Root Node in Scene Graph',
        `${orphanedBones.length} skeleton bone(s) referenced by SkinnedMesh (${orphanedBones
          .slice(0, 4)
          .map((b) => b.name || 'Bone')
          .join(', ')}) are not parented inside the imported scene graph.`,
        orphanedBones[0]?.name || null
      )
    );
  }

  if (skinnedMeshCount > 0 && rootBones.length === 0) {
    issues.push(
      makeIssue(
        'error',
        'MISSING_SKELETAL_ROOT_FOR_SKIN',
        'Missing Skeletal Root Node',
        `${skinnedMeshCount} SkinnedMesh(es) exist, but 0 root Bone nodes were found in the GLB scene graph hierarchy.`,
        skinnedMeshes[0]?.name || null
      )
    );
  } else if (boneCount > 0 && skinnedMeshCount === 0) {
    issues.push(
      makeIssue(
        'warning',
        'UNBOUND_SKELETAL_HIERARCHY',
        'Skeletal Root Exists Without SkinnedMesh',
        `Found skeletal root node(s) [${rootBoneNames.join(', ')}] (${boneCount} bones), but all ${meshCount} mesh(es) are static instead of SkinnedMesh.`,
        rootBoneNames[0] || null
      )
    );
  } else if (boneCount === 0 && target !== 'world:shape' && meshCount > 0) {
    issues.push(
      makeIssue(
        'warning',
        'MISSING_SKELETAL_ROOT_STATIC',
        'Missing Skeletal Root Node (Static Mesh)',
        `No Bone / Armature root node exists in the GLB scene graph for "${target}". Character animations require running Auto-Generate Skeleton.`,
        fileName
      )
    );
  } else if (rootBones.length > 1) {
    issues.push(
      makeIssue(
        'warning',
        'MULTIPLE_SKELETAL_ROOTS',
        'Multiple Disconnected Skeletal Root Nodes',
        `Detected ${rootBones.length} separate skeletal root bones (${rootBoneNames.slice(0, 4).join(', ')}). A single Pelvis/Root hierarchy is recommended.`,
        rootBoneNames[0] || null
      )
    );
  } else if (rootBones.length === 1 && skinnedMeshCount > 0) {
    issues.push(
      makeIssue(
        'info',
        'SKELETAL_ROOT_VERIFIED',
        'Skeletal Root Node Verified',
        `Root bone "${rootBoneNames[0]}" anchors ${boneCount} bone(s) across ${skinnedMeshCount} SkinnedMesh(es).`,
        rootBoneNames[0]
      )
    );
  }

  // Informational geometry attribute notes
  if (missingNormalMeshCount > 0) {
    issues.push(
      makeIssue(
        'warning',
        'MISSING_VERTEX_NORMALS',
        'Missing Vertex Normals',
        `${missingNormalMeshCount} mesh(es) lack vertex normals; lighting may appear flat until normals are recomputed.`
      )
    );
  }
  if (missingUvMeshCount > 0) {
    issues.push(
      makeIssue(
        'info',
        'MISSING_UV_CHANNELS',
        'Missing UV Coordinates (Auto-Unwrap Ready)',
        `${missingUvMeshCount} mesh(es) lack a UV attribute; box-projected UVs will be synthesized for PBR maps.`
      )
    );
  }

  // Validate animation track target bindings against scene graph node names
  if (animationCount > 0) {
    const unresolvedTracks = new Set();
    let totalTracks = 0;
    for (const clip of animations) {
      for (const track of clip?.tracks || []) {
        totalTracks += 1;
        const targetNodeName = String(track?.name || '').split('.')[0];
        if (targetNodeName && !nodeNameSet.has(targetNodeName)) {
          unresolvedTracks.add(targetNodeName);
        }
      }
    }
    if (unresolvedTracks.size > 0) {
      const sample = Array.from(unresolvedTracks).slice(0, 4).join(', ');
      issues.push(
        makeIssue(
          'warning',
          'UNRESOLVED_ANIM_TRACKS',
          'Animation Track Target Mismatch',
          `${unresolvedTracks.size} animated node name(s) in ${animationCount} clip(s) (${totalTracks} tracks) do not exist in the scene graph: ${sample}.`
        )
      );
    }
  }

  const canProcess = meshCount > 0 && validPositionMeshCount > 0 && !issues.some(i => i.severity === 'error');

  return finalizeReport({
    fileName,
    fileExt,
    fileSize,
    target,
    phase,
    nodeCount,
    groupCount,
    meshCount,
    validPositionMeshCount,
    skinnedMeshCount,
    boneCount,
    totalVertices,
    nonFiniteVertexCount,
    missingUvMeshCount,
    missingNormalMeshCount,
    animationCount,
    rootBoneNames,
    orphanedBoneNames: orphanedBones.map((b) => b.name || 'Bone'),
    malformedMeshes,
    issues,
    canProcess,
    parseFailed: false,
  });
}

function finalizeReport(data) {
  const errors = data.issues.filter((i) => i.severity === 'error');
  const warnings = data.issues.filter((i) => i.severity === 'warning');
  const infos = data.issues.filter((i) => i.severity === 'info');

  let status = 'ok';
  if (errors.length > 0 || !data.canProcess) {
    status = 'error';
  } else if (warnings.length > 0) {
    status = 'warning';
  }

  const summary =
    status === 'error'
      ? `FAILED (${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'})`
      : status === 'warning'
        ? `PASSED WITH WARNINGS (${warnings.length} warning${warnings.length === 1 ? '' : 's'})`
        : `VERIFIED CLEAN (${data.nodeCount} nodes · ${data.meshCount} meshes · ${data.boneCount} bones)`;

  return {
    ...data,
    timestamp: new Date().toISOString(),
    status,
    summary,
    errorCount: errors.length,
    warningCount: warnings.length,
    infoCount: infos.length,
  };
}

export function formatIntegrityReportLogLines(report) {
  if (!report) {
    return [{ text: '🛡 Integrity Report: No model or import scan recorded yet.', kind: 'info' }];
  }

  const lines = [];
  const headerKind =
    report.status === 'error' ? 'damage' : report.status === 'warning' ? 'special' : 'heal';
  const rootLabel =
    report.rootBoneNames?.length > 0 ? report.rootBoneNames.join(', ') : 'NONE';

  lines.push({
    text: `🛡 Integrity Report [${report.fileName}] — ${report.summary} | Nodes: ${report.nodeCount}, Meshes: ${report.meshCount}, Verts: ${report.totalVertices.toLocaleString()}, Bones: ${report.boneCount}, Root(s): ${rootLabel}`,
    kind: headerKind,
  });

  for (const issue of report.issues) {
    if (issue.severity === 'error') {
      lines.push({
        text: `✖ [ERROR:${issue.code}] ${issue.title}: ${issue.detail}`,
        kind: 'damage',
      });
    } else if (issue.severity === 'warning') {
      lines.push({
        text: `⚠ [WARN:${issue.code}] ${issue.title}: ${issue.detail}`,
        kind: 'special',
      });
    } else {
      lines.push({
        text: `ℹ [${issue.code}] ${issue.title}: ${issue.detail}`,
        kind: 'info',
      });
    }
  }

  return lines;
}
