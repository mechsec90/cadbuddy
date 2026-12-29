/**
 * viewer3d.js - Three.js 3D workspace.
 *
 * Camera: OrbitControls (mouse + touch) with a perspective and an
 * orthographic camera that share position and target. Fit calculations use
 * the real world bounding box of the visible solids, the camera field of
 * view and the viewport aspect ratio, so new objects always frame correctly.
 *
 * Scene: monochrome shaded solids with edge lines, ground grid, RGB world
 * axes, soft three-point lighting. TransformControls provides move / rotate /
 * scale gizmos and is detached while OrbitControls is dragging.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { solidBounds, solidCenter, SOLID_SPECS, DEFAULT_SOLID_COLOR } from '../core/solids3d.js';

const VIEW_THEME = {
  dark: { gridMajor: 0x454545, gridMinor: 0x232323, edge: 0xffffff, edgeOpacity: 0.34, select: 0xffffff, selectEmissive: 0.32 },
  light: { gridMajor: 0x8a8a8a, gridMinor: 0xcfcfcf, edge: 0x111111, edgeOpacity: 0.42, select: 0x000000, selectEmissive: 0.18 },
};

const FOV = 40;
const NEAR = 1;
const FAR = 40000;
const MIN_DIM = { default: 0.5 };

/** Standard camera directions (unit vectors from target toward camera). */
const VIEW_DIRS = {
  iso: [1, 0.75, 1],
  top: [0, 1, 0.0001],
  bottom: [0, -1, 0.0001],
  front: [0, 0, 1],
  back: [0, 0, -1],
  right: [1, 0, 0],
  left: [-1, 0, 0],
};

function easeInOutCubic(k) {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

function easeOutBack(k) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function clampTo(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function createViewer3D(container, { onSelect, onTransform, getTheme, getQuality } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    const fallback = document.createElement('div');
    fallback.className = 'viewer-fallback';
    fallback.textContent =
      'The 3D view could not start (WebGL is not available in this browser). You can still add solids and export STL - edit dimensions in the inspector.';
    container.appendChild(fallback);
    return null;
  }

  const reducedMotion =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const quality = () => (getQuality ? getQuality() : 'balanced');
  function applyPixelRatio() {
    const cap = quality() === 'high' ? 2 : quality() === 'low' ? 1 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  }
  applyPixelRatio();

  renderer.domElement.className = 'viewer-canvas';
  renderer.domElement.setAttribute('aria-label', '3D model view');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  /* Cameras ---------------------------------------------------------- */
  const persp = new THREE.PerspectiveCamera(FOV, 1, NEAR, FAR);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, FAR);
  let camera = persp;
  let projection = 'persp';
  let orthoHeight = 200; // world units visible vertically at ortho zoom 1

  persp.position.set(160, 130, 190);
  ortho.position.copy(persp.position);

  const controls = new OrbitControls(persp, renderer.domElement);
  controls.target.set(0, 25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 5;
  controls.maxDistance = 12000;
  controls.minPolarAngle = 0;
  controls.maxPolarAngle = Math.PI;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.85;
  controls.screenSpacePanning = true;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.update();

  /* Lighting --------------------------------------------------------- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 1.0));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(180, 320, 220);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xdfe3e8, 0.75);
  fillLight.position.set(-240, 140, -180);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
  rimLight.position.set(0, 90, -280);
  scene.add(rimLight);

  /* World axes (X red, Y green, Z blue), 85 mm long ------------------- */
  const axes = new THREE.Group();
  const addAxis = (dir, color) => {
    axes.add(new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0.02, 0), 85, color, 13, 6.5));
  };
  addAxis(new THREE.Vector3(1, 0, 0), 0xef4444);
  addAxis(new THREE.Vector3(0, 1, 0), 0x22c55e);
  addAxis(new THREE.Vector3(0, 0, 1), 0x3b82f6);
  scene.add(axes);

  /* Ground grid: 600 mm x 600 mm, one cell = 10 mm -------------------- */
  let grid = null;
  function themeKey() {
    return getTheme && getTheme() === 'light' ? 'light' : 'dark';
  }
  function buildGrid() {
    if (grid) {
      scene.remove(grid);
      grid.geometry.dispose();
      grid.material.dispose();
    }
    const t = VIEW_THEME[themeKey()];
    grid = new THREE.GridHelper(600, 60, t.gridMajor, t.gridMinor);
    grid.material.transparent = true;
    grid.material.opacity = 0.7;
    grid.visible = options.grid;
    scene.add(grid);
  }

  const options = { grid: true, axes: true, wireframe: false, edges: true };

  /* Entries ---------------------------------------------------------- */
  const entries = new Map(); // id -> entry
  let lastSolids = [];
  let selectedId = null;
  let running = false;
  let tween = null;
  let userAdjusted = false;
  let dirty = true;

  function makeGeometry(solid) {
    const d = solid.dims;
    if (solid.type === 'box') return new THREE.BoxGeometry(d.width, d.height, d.depth);
    if (solid.type === 'cylinder') return new THREE.CylinderGeometry(d.radius, d.radius, d.height, 48);
    if (solid.type === 'cone') return new THREE.ConeGeometry(d.radius, d.height, 48);
    if (solid.type === 'torus') return new THREE.TorusGeometry(d.majorRadius, d.tubeRadius, 24, 60).rotateX(-Math.PI / 2);
    if (solid.type === 'plane') return new THREE.BoxGeometry(d.width, d.thickness, d.depth);
    if (solid.type === 'tube') {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, d.outerRadius, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, d.innerRadius, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      return new THREE.ExtrudeGeometry(shape, { depth: d.height, bevelEnabled: false, curveSegments: 48 }).rotateX(
        -Math.PI / 2
      );
    }
    return new THREE.SphereGeometry(d.radius, 40, 28);
  }

  function sigOf(solid) {
    return JSON.stringify([solid.type, solid.dims, solid.position, solid.rotation, solid.color, solid.hidden]);
  }

  function applyTransform(entry, solid) {
    const c = solidCenter(solid);
    entry.group.position.set(c.x, c.y, c.z);
    entry.group.rotation.order = 'XYZ';
    entry.group.rotation.set(
      THREE.MathUtils.degToRad(solid.rotation.x),
      THREE.MathUtils.degToRad(solid.rotation.y),
      THREE.MathUtils.degToRad(solid.rotation.z),
      'XYZ'
    );
    entry.group.visible = !solid.hidden;
  }

  function createEntry(solid) {
    const geom = makeGeometry(solid);
    const color = new THREE.Color(solid.color || DEFAULT_SOLID_COLOR);
    const material = new THREE.MeshStandardMaterial({ color, metalness: 0.22, roughness: 0.42 });
    const mesh = new THREE.Mesh(geom, material);
    mesh.userData.solidId = solid.id;
    const edgesGeom = new THREE.EdgesGeometry(geom, 28);
    const edgesMat = new THREE.LineBasicMaterial({ transparent: true });
    const edges = new THREE.LineSegments(edgesGeom, edgesMat);
    const group = new THREE.Group();
    group.add(mesh);
    group.add(edges);
    scene.add(group);
    const entry = {
      group,
      mesh,
      edges,
      geom,
      edgesGeom,
      material,
      edgesMat,
      sig: sigOf(solid),
      appear: reducedMotion ? null : performance.now(),
    };
    if (!reducedMotion) group.scale.setScalar(0.001);
    applyEntryOptions(entry);
    return entry;
  }

  function applyEntryOptions(entry) {
    const t = VIEW_THEME[themeKey()];
    entry.material.wireframe = options.wireframe;
    entry.edges.visible = options.edges && !options.wireframe;
    if (!entry.material.wireframe) {
      entry.material.emissive.setHex(0x000000);
      entry.material.emissiveIntensity = 0;
    }
    entry.edgesMat.color.setHex(t.edge);
    entry.edgesMat.opacity = t.edgeOpacity;
  }

  function disposeEntry(entry) {
    scene.remove(entry.group);
    entry.geom.dispose();
    entry.material.dispose();
    entry.edgesGeom.dispose();
    entry.edgesMat.dispose();
  }

  function applySelectionLook() {
    const t = VIEW_THEME[themeKey()];
    for (const [id, e] of entries) {
      const sel = id === selectedId;
      e.material.emissive.setHex(sel && !e.material.wireframe ? t.select : 0x000000);
      e.material.emissiveIntensity = sel && !e.material.wireframe ? t.selectEmissive : 0;
      e.edgesMat.color.setHex(sel ? t.select : t.edge);
      e.edgesMat.opacity = sel ? 0.95 : t.edgeOpacity;
      e.edgesMat.linewidth = sel ? 2 : 1;
    }
    syncGizmo();
  }

  /* Transform gizmo --------------------------------------------------- */
  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(0.8);
  gizmo.setSpace('world');
  gizmo.enabled = false;
  scene.add(gizmo.getHelper());
  let gizmoMode = 'off';

  gizmo.addEventListener('dragging-changed', (e) => {
    controls.enabled = !e.value;
    if (e.value) tween = null;
    dirty = true;
  });

  gizmo.addEventListener('objectChange', () => {
    if (gizmoMode === 'off') return;
    const id = selectedId;
    const entry = id ? entries.get(id) : null;
    const solid = lastSolids.find((s) => s.id === id);
    if (!entry || !solid || !onTransform) return;
    const patch = gizmoPatch(solid, entry.group, gizmoMode);
    if (!patch) return;
    // Reset the group so the visual matches the solid model exactly until sync.
    entry.group.scale.set(1, 1, 1);
    onTransform(id, patch);
  });

  function syncGizmo() {
    if (gizmo.dragging) return;
    const entry = selectedId ? entries.get(selectedId) : null;
    const solid = lastSolids.find((s) => s.id === selectedId);
    const usable = gizmoMode !== 'off' && entry && solid && !solid.hidden;
    gizmo.enabled = !!usable;
    gizmo.getHelper().visible = !!usable;
    if (usable) {
      gizmo.setMode(gizmoMode);
      gizmo.setSpace(gizmoMode === 'scale' ? 'local' : 'world');
      if (gizmo.object !== entry.group) gizmo.attach(entry.group);
    } else if (gizmo.object) {
      gizmo.detach();
    }
  }

  /** Convert the gizmo-transformed group back into a solid patch. */
  function gizmoPatch(solid, group, mode) {
    const patch = { position: {}, rotation: {} };
    const baseOffset = solidCenter(solid).y - (solid.position.y || 0);
    if (mode === 'translate') {
      patch.position.x = round3(group.position.x);
      patch.position.y = round3(group.position.y - baseOffset);
      patch.position.z = round3(group.position.z);
      return patch;
    }
    if (mode === 'rotate') {
      const rad = 180 / Math.PI;
      patch.rotation.x = round3(group.rotation.x * rad);
      patch.rotation.y = round3(group.rotation.y * rad);
      patch.rotation.z = round3(group.rotation.z * rad);
      return patch;
    }
    // Scale: convert into real dimension changes so the model stays accurate.
    const spec = SOLID_SPECS[solid.type];
    const { x: sx, y: sy, z: sz } = group.scale;
    const avg = (sx + sy + sz) / 3;
    const d = { ...solid.dims };
    if (solid.type === 'box') {
      d.width *= sx;
      d.height *= sy;
      d.depth *= sz;
    } else if (solid.type === 'cylinder' || solid.type === 'cone') {
      d.radius *= avg;
      d.height *= sy;
    } else if (solid.type === 'sphere') {
      d.radius *= avg;
    } else if (solid.type === 'torus') {
      d.majorRadius *= avg;
      d.tubeRadius *= avg;
    } else if (solid.type === 'plane') {
      d.width *= sx;
      d.depth *= sz;
      d.thickness *= sy;
    } else if (solid.type === 'tube') {
      d.outerRadius *= avg;
      d.innerRadius *= avg;
      d.height *= sy;
    }
    for (const dim of spec.dims) {
      const min = Math.max(MIN_DIM.default, dim.min || 0);
      if (!Number.isFinite(d[dim.key])) return null;
      d[dim.key] = Math.max(min, round3(d[dim.key]));
    }
    // Keep cross rules valid (tube inside boss, torus tube thinner than ring).
    if (solid.type === 'torus' && d.tubeRadius >= d.majorRadius) d.tubeRadius = round3(d.majorRadius * 0.95);
    if (solid.type === 'tube' && d.innerRadius >= d.outerRadius) d.innerRadius = round3(d.outerRadius * 0.6);
    patch.dims = d;
    patch.position.x = round3(group.position.x);
    patch.position.z = round3(group.position.z);
    return patch;
  }

  /* Sync -------------------------------------------------------------- */
  function sync(solids, selId = null) {
    lastSolids = Array.isArray(solids) ? solids : [];
    selectedId = selId;
    if (gizmo.object && !gizmo.dragging) gizmo.detach();
    const ids = new Set(lastSolids.map((s) => s.id));
    for (const [id, e] of [...entries]) {
      if (!ids.has(id)) {
        disposeEntry(e);
        entries.delete(id);
      }
    }
    for (const s of lastSolids) {
      let e = entries.get(s.id);
      const sig = sigOf(s);
      if (!e) {
        e = createEntry(s);
        entries.set(s.id, e);
      } else if (e.sig !== sig) {
        const geom = makeGeometry(s);
        const edgesGeom = new THREE.EdgesGeometry(geom, 28);
        e.mesh.geometry = geom;
        e.edges.geometry = edgesGeom;
        e.geom.dispose();
        e.edgesGeom.dispose();
        e.geom = geom;
        e.edgesGeom = edgesGeom;
        e.material.color.set(s.color || DEFAULT_SOLID_COLOR);
        e.sig = sig;
        applyEntryOptions(e);
      }
      applyTransform(e, s);
    }
    applySelectionLook();
    dirty = true;
  }

  /* Bounds + framing --------------------------------------------------- */
  function visibleSolids() {
    return lastSolids.filter((s) => !s.hidden);
  }

  function focusOf(solids, fallbackRadius = 110) {
    const list = (solids || []).filter((s) => !s.hidden);
    if (list.length === 0) {
      return { center: new THREE.Vector3(0, 25, 0), radius: fallbackRadius, empty: true };
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const s of list) {
      const b = solidBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      minZ = Math.min(minZ, b.minZ);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
      maxZ = Math.max(maxZ, b.maxZ);
    }
    const center = new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    const radius = Math.max(25, 0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
    return { center, radius, empty: false };
  }

  function viewAspect() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    return w / h;
  }

  /** Distance from the target so a sphere of `radius` fits inside the view. */
  function fitDistance(radius) {
    const aspect = viewAspect();
    const vFov = THREE.MathUtils.degToRad(FOV);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.1, aspect));
    const fov = Math.min(vFov, hFov);
    return (radius / Math.sin(fov / 2)) * 1.08;
  }

  function updateOrthoFrustum() {
    const aspect = viewAspect();
    const halfH = Math.max(0.01, orthoHeight / 2);
    const halfW = halfH * aspect;
    ortho.left = -halfW;
    ortho.right = halfW;
    ortho.top = halfH;
    ortho.bottom = -halfH;
    ortho.updateProjectionMatrix();
  }

  function flyTo(toPos, toTarget, { dur = 460, toHeight = orthoHeight } = {}) {
    if (reducedMotion || dur <= 0) {
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      if (camera === ortho) {
        orthoHeight = toHeight;
        ortho.zoom = 1;
        updateOrthoFrustum();
      }
      tween = null;
      controls.update();
      dirty = true;
      return;
    }
    tween = {
      t0: performance.now(),
      dur,
      fromPos: camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: controls.target.clone(),
      toTarget: toTarget.clone(),
      fromHeight: orthoHeight,
      toHeight,
    };
    dirty = true;
  }

  /**
   * Frame the given solids.
   * @param {object} opts { direction?: 'iso'|'top'|..., keepDirection?: boolean, animate?: boolean }
   */
  function frame(solids, { direction = null, keepDirection = false, animate = true } = {}) {
    const { center, radius, empty } = focusOf(solids);
    let dir;
    if (keepDirection) {
      dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-6) dir.set(...VIEW_DIRS.iso);
    } else {
      dir = new THREE.Vector3(...VIEW_DIRS[direction || 'iso']);
    }
    dir.normalize();
    const fitH = radius * 2.15;
    if (camera === ortho) {
      const dist = Math.max(radius * 4, fitDistance(radius) * 0.6, empty ? 180 : 120);
      flyTo(center.clone().addScaledVector(dir, dist), center, { dur: animate ? 420 : 0, toHeight: fitH });
    } else {
      const dist = Math.max(fitDistance(radius), radius * 1.4);
      flyTo(center.clone().addScaledVector(dir, dist), center, { dur: animate ? 420 : 0 });
    }
  }

  function setView(name) {
    if (name === 'fit') {
      frame(visibleSolids(), { keepDirection: true });
      return;
    }
    if (name === 'fit-selected') {
      const sel = lastSolids.filter((s) => s.id === selectedId && !s.hidden);
      frame(sel.length ? sel : visibleSolids(), { keepDirection: true });
      return;
    }
    if (name === 'reset' || name === 'iso') {
      userAdjusted = false;
      frame(visibleSolids(), { direction: 'iso' });
      return;
    }
    if (!VIEW_DIRS[name]) return;
    userAdjusted = true;
    frame(visibleSolids(), { direction: name });
  }

  /** Frame all solids again if any visible solid is not fully inside the view. */
  function ensureVisible() {
    const solids = visibleSolids();
    if (solids.length === 0) return false;
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    const corner = new THREE.Vector3();
    for (const s of solids) {
      const b = solidBounds(s);
      for (const x of [b.minX, b.maxX]) for (const y of [b.minY, b.maxY]) for (const z of [b.minZ, b.maxZ]) {
        corner.set(x, y, z);
        if (!frustum.containsPoint(corner)) {
          frame(solids, { keepDirection: true });
          return true;
        }
      }
    }
    return false;
  }

  /** Frame all solids automatically until the user moves the camera. */
  function fitIfUntouched() {
    if (!userAdjusted) {
      if (visibleSolids().length > 0) frame(visibleSolids(), { direction: 'iso', animate: false });
      else frame([], { direction: 'iso', animate: false });
    }
  }

  /* Projection -------------------------------------------------------- */
  function setProjection(mode) {
    const next = mode === 'ortho' ? 'ortho' : 'persp';
    if (next === projection) return;
    const dir = camera.position.clone().sub(controls.target);
    const dist = Math.max(dir.length(), 10);
    const cam = next === 'ortho' ? ortho : persp;
    cam.position.copy(camera.position);
    cam.up.copy(camera.up);
    cam.lookAt(controls.target);
    cam.aspect = viewAspect();
    camera = cam;
    projection = next;
    controls.object = cam;
    if (next === 'ortho') {
      orthoHeight = 2 * dist * Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
      ortho.zoom = 1;
      updateOrthoFrustum();
    }
    cam.updateProjectionMatrix();
    controls.update();
    gizmo.camera = cam;
    dirty = true;
  }

  /* Options ----------------------------------------------------------- */
  function setOptions(patch = {}) {
    if (patch.grid !== undefined) {
      options.grid = !!patch.grid;
      if (grid) grid.visible = options.grid;
    }
    if (patch.axes !== undefined) {
      options.axes = !!patch.axes;
      axes.visible = options.axes;
    }
    if (patch.wireframe !== undefined) options.wireframe = !!patch.wireframe;
    if (patch.edges !== undefined) options.edges = !!patch.edges;
    if (patch.gizmo !== undefined) {
      gizmoMode = ['translate', 'rotate', 'scale'].includes(patch.gizmo) ? patch.gizmo : 'off';
    }
    for (const e of entries.values()) applyEntryOptions(e);
    applySelectionLook();
    dirty = true;
  }

  function getOptions() {
    return { ...options, gizmo: gizmoMode, projection };
  }

  /* Render loop ------------------------------------------------------- */
  const lastCamMat = new THREE.Matrix4();
  const lastProjMat = new THREE.Matrix4();
  let camInit = false;

  function loop() {
    const now = performance.now();
    let animating = false;
    for (const e of entries.values()) {
      if (e.appear != null) {
        const k = Math.min(1, (now - e.appear) / 300);
        if (k >= 1) {
          e.group.scale.setScalar(1);
          e.appear = null;
          dirty = true;
        } else {
          e.group.scale.setScalar(Math.max(0.001, easeOutBack(k)));
          animating = true;
        }
      }
    }
    if (tween) {
      const k = Math.min(1, (now - tween.t0) / tween.dur);
      const e = easeInOutCubic(k);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
      if (camera === ortho) {
        orthoHeight = tween.fromHeight + (tween.toHeight - tween.fromHeight) * e;
        updateOrthoFrustum();
      }
      if (k >= 1) tween = null;
      else animating = true;
      dirty = true;
    }
    controls.update();
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    const camChanged = !camInit || !lastCamMat.equals(camera.matrixWorld);
    const projChanged = !camInit || !lastProjMat.equals(camera.projectionMatrix);
    if (animating || dirty || camChanged || projChanged || gizmo.dragging) {
      renderer.render(scene, camera);
      lastCamMat.copy(camera.matrixWorld);
      lastProjMat.copy(camera.projectionMatrix);
      camInit = true;
      dirty = false;
    }
    return animating;
  }

  controls.addEventListener('start', () => {
    tween = null;
    userAdjusted = true;
  });
  controls.addEventListener('change', () => {
    dirty = true;
  });

  /* Selection by click / tap (no drag) -------------------------------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downInfo = null;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downInfo = { x: e.clientX, y: e.clientY, button: e.button };
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    const d = downInfo;
    downInfo = null;
    if (!d || d.button !== 0 || e.button !== 0 || gizmo.dragging) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const meshes = [...entries.values()].filter((en) => en.group.visible).map((en) => en.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    onSelect(hits.length > 0 ? hits[0].object.userData.solidId : null);
  });

  /* Resize ------------------------------------------------------------ */
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w < 2 || h < 2) return;
    applyPixelRatio();
    renderer.setSize(w, h, false);
    const aspect = w / h;
    persp.aspect = aspect;
    persp.updateProjectionMatrix();
    if (projection === 'ortho') updateOrthoFrustum();
    ortho.updateProjectionMatrix();
    dirty = true;
  }

  const ro = new ResizeObserver(() => resize());
  ro.observe(container);

  function start() {
    if (running) return;
    running = true;
    resize();
    renderer.setAnimationLoop(loop);
  }

  function stop() {
    if (!running) return;
    running = false;
    renderer.setAnimationLoop(null);
  }

  function setTheme() {
    buildGrid();
    for (const e of entries.values()) applyEntryOptions(e);
    applySelectionLook();
    dirty = true;
  }

  function dispose() {
    stop();
    ro.disconnect();
    gizmo.detach();
    gizmo.dispose();
    for (const e of entries.values()) disposeEntry(e);
    entries.clear();
    renderer.dispose();
  }

  buildGrid();

  return {
    start,
    stop,
    resize,
    sync,
    setTheme,
    setView,
    fitAll: () => setView('fit'),
    fitSelected: () => setView('fit-selected'),
    resetView: () => setView('reset'),
    ensureVisible,
    fitIfUntouched,
    setProjection,
    setOptions,
    getOptions,
    dispose,
    /** Read-only camera snapshot for diagnostics. */
    debugState() {
      const dist = camera.position.distanceTo(controls.target);
      return {
        projection,
        camera: camera.position.toArray().map(round3),
        target: controls.target.toArray().map(round3),
        distance: round3(dist),
        aspect: round3(viewAspect()),
        orthoHeight: round3(orthoHeight),
        solids: lastSolids.length,
        visibleEntries: [...entries.values()].filter((e) => e.group.visible).length,
        selectedId,
        options: getOptions(),
        canvas: [renderer.domElement.width, renderer.domElement.height],
      };
    },
  };
}
