import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { CinematicSoundEngine } from './soundEngine.js';

gsap.registerPlugin(ScrollTrigger);

const canvas = document.querySelector('#worldCanvas');
const loading = document.querySelector('#loading');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let smallScreen = window.matchMedia('(max-width: 700px)').matches;
const pointerFine = window.matchMedia('(pointer: fine)').matches;
const chapters = [...document.querySelectorAll('.chapter')];
const chapterNames = ['THE SCREENING ROOM', 'A POINT OF VIEW', 'THE EXHIBITION', 'STUDY 01', 'THE EDIT SUITE', 'THE COLOR LAB', 'THE SOUND STAGE', 'THE WORK', 'THE EDITOR', 'THE NEXT FRAME'];
const route = [
  new THREE.Vector3(0, 2.2, 18),
  new THREE.Vector3(-5, 3.2, -16),
  new THREE.Vector3(4, 2.8, -50),
  new THREE.Vector3(-4, 2.4, -84),
  new THREE.Vector3(0, 3.8, -118),
  new THREE.Vector3(5, 2.5, -152),
  new THREE.Vector3(-5, 3.4, -186),
  new THREE.Vector3(4, 2.4, -220),
  new THREE.Vector3(-4, 3, -254),
  new THREE.Vector3(0, 2.5, -288),
];
const lookRoute = [
  new THREE.Vector3(0, 4.6, 2),
  new THREE.Vector3(-2, 3.4, -27),
  new THREE.Vector3(1, 3.6, -61),
  new THREE.Vector3(0, 3, -95),
  new THREE.Vector3(0, 4, -129),
  new THREE.Vector3(2, 3.6, -163),
  new THREE.Vector3(-1, 4, -197),
  new THREE.Vector3(0, 3, -231),
  new THREE.Vector3(-1, 3.8, -265),
  new THREE.Vector3(0, 3.5, -299),
];

let renderer, scene, camera, clock, lenis, scrollTrigger, chapterProgressEl;
let pointer = new THREE.Vector2();
let pointerTarget = new THREE.Vector2();
let progress = 0;
let activeChapter = -1;
let hovered = null;
let raycaster;
let interactive = [];
let filmRibbon;
let ribbonBase;
let editorReels = [];
let lightMotifs = [];
let lastPointerAt = 0;
let keyLight;
let loadingTimer;
let worldVideoScreen;
let reelImageScreen;
let soundWaveMeshes = [];
let soundEnergy = .42;
const soundEngine = new CinematicSoundEngine();
const THEMES = {
  midnight: {
    label: 'MIDNIGHT',
    colors: ['#080d20', '#11112a', '#0d1530', '#101b36', '#101328', '#17112f', '#0c1832', '#0b1028', '#12112a', '#091126'],
  },
  noir: {
    label: 'NOIR',
    colors: ['#0b0a09', '#15120f', '#1a140e', '#18130f', '#14110e', '#1f160f', '#17120c', '#120f0c', '#18130e', '#0c0a09'],
  },
  emerald: {
    label: 'EMERALD',
    colors: ['#061311', '#0a1d19', '#08211d', '#0b2621', '#091c19', '#0e2923', '#07231e', '#091a17', '#0b201c', '#061412'],
  },
  crimson: {
    label: 'CRIMSON',
    colors: ['#14070c', '#1f0b13', '#260e18', '#2b101b', '#1d0a12', '#30111e', '#240c16', '#1b0910', '#250d17', '#15070c'],
  },
};
const themeKeys = Object.keys(THEMES);
let activeTheme = 'midnight';
const environmentColors = THEMES.midnight.colors.map(color => new THREE.Color(color));
const projectionImages = [
  'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1400&q=85',
  'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1400&q=85',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1400&q=85',
  'https://images.unsplash.com/photo-1472748481096-d16949655b0a?auto=format&fit=crop&w=1400&q=85',
  'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1400&q=85',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1400&q=85',
];

// Shared texture loader with progress tracking
const assetLoader = new THREE.TextureLoader();
assetLoader.setCrossOrigin('anonymous');
const loadStats = { loaded: 0, total: 0 };
const assetLoad = (url, onLoad, onProgress, onError) => {
  loadStats.total++;
  return assetLoader.load(url, (tex) => { loadStats.loaded++; if (onLoad) onLoad(tex); }, onProgress, (err) => { loadStats.loaded++; if (onError) onError(err); });
};

// Ribbon state
let ribbonAtlas;
let ribbonTime = 0;

// Cursor light trail state
let cursorTrail;
let trailPoints = [];
const TRAIL_LENGTH = 30;

// Dust emblem morph state
let dustTargets = null;
let dustMorph = 0;
let dustOriginal = null;
const EMBLEM_CHAPTER = 9;

// Hotspot glow tracking
const hotspotGlows = new Map();

// Light choreography state
let lightChoreoTime = 0;

function material(color, roughness = .55, metalness = .2, extra = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: metalness > .65 ? .32 : 0, clearcoatRoughness: .24, ...extra });
}

function makeArch(width, height, depth, wall, finish) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(width / 2, -height / 2);
  shape.lineTo(width / 2, height * .18);
  shape.quadraticCurveTo(width / 2, height * .47, 0, height / 2);
  shape.quadraticCurveTo(-width / 2, height * .47, -width / 2, height * .18);
  shape.closePath();

  const inner = new THREE.Path();
  const insideWidth = width - wall * 2;
  const insideHeight = height - wall * 1.7;
  inner.moveTo(-insideWidth / 2, -height / 2 + wall);
  inner.lineTo(-insideWidth / 2, height * .16);
  inner.quadraticCurveTo(-insideWidth / 2, height * .4, 0, insideHeight / 2);
  inner.quadraticCurveTo(insideWidth / 2, height * .4, insideWidth / 2, height * .16);
  inner.lineTo(insideWidth / 2, -height / 2 + wall);
  inner.closePath();
  shape.holes.push(inner);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .045, bevelThickness: .045, curveSegments: 18 });
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, finish);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addArchway(z, index) {
  const group = new THREE.Group();
  const scale = index === 0 ? 1.23 : index === 4 ? 1.25 : 1;
  const arch = makeArch(11.8 * scale, 9.2 * scale, .75, .54, material(index % 2 ? 0x353a38 : 0x403b33, .38, .62));
  arch.position.set(0, 3.2, z);
  group.add(arch);

  const inset = makeArch(10.78 * scale, 8.25 * scale, .1, .065, material(index === 3 ? 0x34454a : 0x897251, .25, .72, { emissive: index === 3 ? 0x163a48 : 0x392616, emissiveIntensity: .36 }));
  inset.position.set(0, 3.2, z + .78);
  group.add(inset);

  const topLine = new THREE.Mesh(new THREE.BoxGeometry(10.2 * scale, .035, .04), material(0xd7b277, .25, .78, { emissive: 0x76502a, emissiveIntensity: .5 }));
  topLine.position.set(0, 6.7 * scale, z + 1.05);
  group.add(topLine);

  const sideCaps = new THREE.BoxGeometry(.11, 5.7 * scale, .12);
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(sideCaps, material(0xc1a06d, .28, .75, { emissive: 0x30200f, emissiveIntensity: .35 }));
    cap.position.set(side * 5.14 * scale, 2.25 * scale, z + 1.06);
    group.add(cap);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(.46, .12, .9), material(0x363a36, .3, .65));
    sill.position.set(side * 5.68 * scale, .05, z);
    group.add(sill);
  }

  const rosette = new THREE.TorusGeometry(.16 * scale, .025, 7, 24);
  for (let n = 0; n < 7; n++) {
    const mark = new THREE.Mesh(rosette, material(n % 2 ? 0x687171 : 0xd1a669, .33, .66, { emissive: 0x29231a, emissiveIntensity: .22 }));
    const a = Math.PI + n * Math.PI / 6;
    mark.position.set(Math.cos(a) * 4.35 * scale, 3.2 * scale + Math.sin(a) * 3.45 * scale, z + .94);
    mark.rotation.z = a;
    group.add(mark);
  }

  const marker = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 3.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  marker.name = `chapter-door-${index}`;
  marker.userData.chapter = index;
  marker.position.set(0, 2.55, z + 1.2);
  group.add(marker);
  interactive.push(marker);

  if (index === 0 || index === 4) {
    const innerCurve = new THREE.EllipseCurve(0, 0, 3.1, 1.9, 0, Math.PI * 2, false, 0);
    const archLoop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(innerCurve.getPoints(100)), new THREE.LineBasicMaterial({ color: 0xdab57e, transparent: true, opacity: .7 }));
    archLoop.scale.set(1, 1.25, 1);
    archLoop.position.set(0, 2.7, z + .88);
    group.add(archLoop);
  }
  scene.add(group);
  return group;
}

function addCatwalk(z, index) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 42), material(0x171c1a, .23, .82, { emissive: 0x101711, emissiveIntensity: .2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -.16, z - 18);
  floor.receiveShadow = true;
  scene.add(floor);

  const runner = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 39), material(index % 2 ? 0x232722 : 0x27241e, .18, .54));
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, -.13, z - 18);
  scene.add(runner);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.16, .58, 39), material(0x68665d, .28, .72));
    rail.position.set(side * 6.0, .2, z - 18);
    scene.add(rail);
    const inlay = new THREE.Mesh(new THREE.BoxGeometry(.035, .045, 38.8), material(0xc9a46f, .23, .74, { emissive: 0x593815, emissiveIntensity: .5 }));
    inlay.position.set(side * 5.85, .52, z - 18);
    scene.add(inlay);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(.68, 7.8, .78), material(0x222826, .4, .64));
    plinth.position.set(side * 5.2, 3.9, z - 19);
    scene.add(plinth);
    for (let j = 0; j < 8; j++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(.84, .045, .88), material(0x8f7957, .3, .63));
      rib.position.set(side * 5.2, .5 + j * .88, z - 19);
      scene.add(rib);
    }
  }

  const portalLight = new THREE.PointLight(index === 3 ? 0x78bdce : 0xe4af6d, index === 2 ? 1.6 : 1.05, 24, 1.8);
  portalLight.position.set(index % 2 ? -3 : 3, 5.2, z - 2);
  scene.add(portalLight);
  lightMotifs.push({ light: portalLight, base: portalLight.intensity, phase: index * .7 });
}

function addCeilingRibs(z, index) {
  const points = [];
  const span = 5.9;
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const x = -span + span * 2 * t;
    const y = 8.1 + Math.sin(t * Math.PI) * 2.15;
    points.push(new THREE.Vector3(x, y, z));
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 56, .065, 8, false);
  const ribMat = material(index === 3 ? 0x708d8a : 0x84735a, .29, .65, { emissive: index === 3 ? 0x14353b : 0x2f2416, emissiveIntensity: .32 });
  for (let row = 0; row < 4; row++) {
    const rib = new THREE.Mesh(tube, ribMat);
    rib.position.z = z - row * 9.5;
    rib.castShadow = true;
    scene.add(rib);
  }
}

function addSpool(x, y, z, scale = 1) {
  const group = new THREE.Group();
  const bronze = material(0x9f8051, .24, .82);
  const dark = material(0x262a27, .34, .7);
  const hub = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(.08, -.34), new THREE.Vector2(.32, -.34), new THREE.Vector2(.4, -.22), new THREE.Vector2(.4, -.16),
    new THREE.Vector2(.65, -.1), new THREE.Vector2(.68, 0), new THREE.Vector2(.65, .1), new THREE.Vector2(.4, .16),
    new THREE.Vector2(.4, .22), new THREE.Vector2(.32, .34), new THREE.Vector2(.08, .34),
  ], 48), bronze);
  group.add(hub);
  const face = new THREE.Mesh(new THREE.TorusGeometry(.57, .026, 8, 48), dark);
  face.position.z = .36;
  group.add(face);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(.19, .036, 8, 36), material(0xd2ad73, .2, .82, { emissive: 0x30200b, emissiveIntensity: .3 }));
  inner.position.z = .37;
  group.add(inner);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(.07, .64, .055), bronze);
    spoke.position.z = .37;
    spoke.rotation.z = i * Math.PI / 3;
    group.add(spoke);
  }
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  group.userData.spin = (Math.random() - .5) * .26;
  scene.add(group);
  editorReels.push(group);
  return group;
}

function addProjector(z) {
  const rig = new THREE.Group();
  const bodyMat = material(0x363d39, .29, .76);
  const darkMetal = material(0x161b19, .24, .8);
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.1, .33, 2.45), darkMetal);
  base.position.y = 1.08;
  rig.add(base);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.42, .72, 1.9), bodyMat);
  deck.position.y = 1.56;
  rig.add(deck);
  const face = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, .18), material(0x222824, .32, .67));
  face.position.set(0, 1.62, 1.02);
  rig.add(face);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(.42, .36, .68, 40), material(0x323a37, .19, .8));
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 1.68, 1.45);
  rig.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(.29, 40), new THREE.MeshBasicMaterial({ color: 0xecd1a0, transparent: true, opacity: .93 }));
  glass.position.set(0, 1.68, 1.82);
  rig.add(glass);
  const surround = new THREE.Mesh(new THREE.TorusGeometry(.32, .065, 10, 40), material(0xc39b60, .25, .8, { emissive: 0x533a1c, emissiveIntensity: .45 }));
  surround.position.copy(glass.position);
  rig.add(surround);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.5, 17, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xe8cfaa, transparent: true, opacity: .045, side: THREE.DoubleSide, depthWrite: false }));
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 1.68, 10.5);
  rig.add(beam);
  const projectorLight = new THREE.PointLight(0xeacb9a, 2.5, 25, 1.5);
  projectorLight.position.set(0, 1.7, 2.2);
  rig.add(projectorLight);

  addSpool(-1.15, 3.55, .02, .87);
  addSpool(1.15, 3.55, .02, .87);
  for (const sx of [-1.15, 1.15]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 1.3, 18), material(0xb38c56, .25, .8));
    axle.position.set(sx, 2.82, 0);
    rig.add(axle);
  }
  for (let i = 0; i < 4; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(.12, .42, .03), darkMetal);
    vent.position.set(-.72 + i * .48, 1.6, 1.12);
    rig.add(vent);
  }
  rig.position.set(0, 0, z);
  rig.rotation.y = -.1;
  scene.add(rig);
}

function makeRibbon() {
  const curvePoints = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    curvePoints.push(new THREE.Vector3(-5 + t * 10, 6 + Math.sin(t * Math.PI * 3.6) * 1.15, -47 - t * 34));
  }
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const divisions = 520;
  const width = .72;
  const positions = new Float32Array((divisions + 1) * 2 * 3);
  const uv = new Float32Array((divisions + 1) * 2 * 2);
  const index = [];
  for (let i = 0; i <= divisions; i++) {
    const t = i / divisions;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    for (let edge = 0; edge < 2; edge++) {
      const k = i * 2 + edge;
      const p = center.clone().addScaledVector(side, (edge ? .5 : -.5) * width);
      positions.set([p.x, p.y, p.z], k * 3);
      uv.set([t * 24, edge], k * 2);
    }
    if (i < divisions) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x999081, roughness: .34, metalness: .4, side: THREE.DoubleSide, emissive: 0x24190e, emissiveIntensity: .34, map: ribbonAtlas || makeFilmTexture() });
  filmRibbon = new THREE.Mesh(geo, ribbonMat);
  scene.add(filmRibbon);
  ribbonBase = positions.slice();
  loadRibbonAtlas();
}

function loadRibbonAtlas() {
  const images = [
    'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=500&q=75',
    'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=500&q=75',
    'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=500&q=75',
    'https://images.unsplash.com/photo-1472748481096-d16949655b0a?auto=format&fit=crop&w=500&q=75',
    'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=500&q=75',
    'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=500&q=75',
  ];
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14120e';
  ctx.fillRect(0, 0, c.width, c.height);
  let loaded = 0;
  images.forEach((src, i) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => {
      loaded++;
      const frameW = c.width / images.length;
      ctx.save();
      ctx.globalAlpha = .92;
      ctx.drawImage(img, i * frameW, 0, frameW, c.height);
      ctx.restore();
      if (loaded === images.length) applyRibbonAtlas(c);
    };
    img.onerror = () => {
      loaded++;
      if (loaded === images.length) applyRibbonAtlas(c);
    };
  });
  setTimeout(() => { if (!ribbonAtlas) applyRibbonAtlas(c); }, 1500);
}

function applyRibbonAtlas(canvas) {
  ribbonAtlas = new THREE.CanvasTexture(canvas);
  ribbonAtlas.colorSpace = THREE.SRGBColorSpace;
  ribbonAtlas.wrapS = ribbonAtlas.wrapT = THREE.RepeatWrapping;
  ribbonAtlas.anisotropy = 4;
  if (filmRibbon) filmRibbon.material.map = ribbonAtlas;
}

function addProjectionScreens() {
  const placements = [
    { x: -4.2, y: 3.5, z: -25, width: 4.8, height: 2.85, image: 0, turn: .09 },
    { x: 4.3, y: 3.6, z: -31, width: 4.6, height: 2.75, image: 1, turn: -.12 },
    { x: 0, y: 3.7, z: -61, width: 8.8, height: 4.95, image: 2, turn: 0 },
    { x: -4.3, y: 3.4, z: -99, width: 4.8, height: 2.8, image: 3, turn: .1 },
    { x: 4.3, y: 3.4, z: -105, width: 4.8, height: 2.8, image: 0, turn: -.1 },
  ];

  placements.forEach(({ x, y, z, width, height, image, turn }) => {
    assetLoad(projectionImages[image], texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
      const screen = new THREE.Group();
      screen.position.set(x, y, z);
      screen.rotation.y = turn;
      const casing = new THREE.Mesh(new THREE.BoxGeometry(width + .28, height + .28, .16), material(0x302c25, .24, .8));
      casing.castShadow = true;
      casing.receiveShadow = true;
      screen.add(casing);
      const imagePlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
      imagePlane.position.z = .09;
      screen.add(imagePlane);
      const glow = new THREE.PointLight(image === 1 ? 0x6eafc2 : 0xf0bd7d, .85, 10, 2);
      glow.position.set(0, 0, 1.1);
      screen.add(glow);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(width + .42, .045, .07), material(0xb49061, .26, .72, { emissive: 0x553615, emissiveIntensity: .55 }));
      trim.position.set(0, height / 2 + .22, .08);
      screen.add(trim);
      scene.add(screen);
      if (image === 2) {
        reelImageScreen = screen;
        reelImageScreen.visible = !worldVideoScreen?.visible;
      }
    }, undefined, () => {
      document.body.classList.add('image-assets-degraded');
    });
  });
}

function mountVideoProjection(video) {
  if (!scene || !video || worldVideoScreen) return;
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  worldVideoScreen = new THREE.Group();
  worldVideoScreen.position.set(0, 3.7, -61);
  const casing = new THREE.Mesh(new THREE.BoxGeometry(9.08, 5.23, .18), material(0x302c25, .24, .8));
  casing.castShadow = true;
  worldVideoScreen.add(casing);
  const projection = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 4.95), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  projection.position.z = .1;
  worldVideoScreen.add(projection);
  worldVideoScreen.visible = !video.paused;
  if (reelImageScreen) reelImageScreen.visible = video.paused;
  scene.add(worldVideoScreen);
}

function toggleVideoProjection(playing) {
  if (worldVideoScreen) worldVideoScreen.visible = playing;
  if (reelImageScreen) reelImageScreen.visible = !playing;
}

function addWorldScreen(imageIndex, x, y, z, width, height, mood = 0) {
  const mount = texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), smallScreen ? 4 : 8);
    const frame = new THREE.Group();
    frame.position.set(x, y, z);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(width + .34, height + .34, .24), material(mood ? 0x252243 : 0x1d2947, .23, .84));
    shell.castShadow = true;
    frame.add(shell);
    const projection = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    projection.position.z = .13;
    frame.add(projection);
    const hotspot = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hotspot.position.z = .15;
    hotspot.userData.project = imageIndex % 3;
    frame.add(hotspot);
    interactive.push(hotspot);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(width + .42, .045, .09), material(mood ? 0xc9b5e5 : 0xd9bc88, .2, .8, { emissive: mood ? 0x3a2858 : 0x3d2e17, emissiveIntensity: .28 }));
    crown.position.set(0, height / 2 + .22, .08);
    frame.add(crown);
    const hoverRing = new THREE.Mesh(new THREE.RingGeometry(width * .52, width * .58, 32), new THREE.MeshBasicMaterial({ color: 0xd9bc88, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    hoverRing.position.z = .16;
    hoverRing.rotation.x = -Math.PI / 2;
    frame.add(hoverRing);
    hotspotGlows.set(hotspot, { ring: hoverRing, frame, projection, baseY: frame.position.y, targetGlow: 0, targetMove: 0 });
    scene.add(frame);
  };
  assetLoad(projectionImages[imageIndex % projectionImages.length], mount, undefined, () => {
    document.body.classList.add('projection-offline');
    mount(createFallbackProjection(imageIndex));
  });
}

function createFallbackProjection(index) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const context = canvas.getContext('2d');
  const palettes = [
    ['#101a3b', '#5b5384', '#d3b47f'], ['#101a35', '#394d72', '#8e80b8'],
    ['#151330', '#4d4676', '#c1a477'], ['#10192d', '#465c7a', '#d5b77f'],
    ['#0f1835', '#585078', '#c6a77a'], ['#11182e', '#68537e', '#d7bd8b'],
  ];
  const [sky, horizon, light] = palettes[index % palettes.length];
  const skyFill = context.createLinearGradient(0, 0, 0, 540);
  skyFill.addColorStop(0, '#080d20');
  skyFill.addColorStop(.54, sky);
  skyFill.addColorStop(1, horizon);
  context.fillStyle = skyFill;
  context.fillRect(0, 0, 960, 540);
  const bloom = context.createRadialGradient(640 - (index % 3) * 110, 250, 15, 640 - (index % 3) * 110, 250, 330);
  bloom.addColorStop(0, `${light}a8`);
  bloom.addColorStop(.34, `${horizon}72`);
  bloom.addColorStop(1, `${sky}00`);
  context.fillStyle = bloom;
  context.fillRect(0, 0, 960, 540);
  for (let star = 0; star < 48; star++) {
    const x = (star * 167 + index * 71) % 960;
    const y = (star * 83 + index * 29) % 230;
    context.globalAlpha = .14 + (star % 5) * .045;
    context.fillStyle = '#e8e3d8';
    context.fillRect(x, y, star % 9 === 0 ? 2 : 1, star % 9 === 0 ? 2 : 1);
  }
  context.globalAlpha = 1;
  const orbX = 640 - (index % 3) * 110;
  const orb = context.createRadialGradient(orbX - 18, 235 - 18, 8, orbX, 245, 102);
  orb.addColorStop(0, '#fff0cf');
  orb.addColorStop(.16, light);
  orb.addColorStop(1, `${light}00`);
  context.fillStyle = orb;
  context.beginPath();
  context.arc(orbX, 245, 102, 0, Math.PI * 2);
  context.fill();
  const ridge = (y, amp, color, phase) => {
    context.beginPath();
    context.moveTo(0, 540);
    context.lineTo(0, y);
    for (let x = 0; x <= 960; x += 80) context.lineTo(x, y + Math.sin(x * .012 + phase) * amp + Math.cos(x * .021 + phase) * amp * .35);
    context.lineTo(960, 540);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  };
  ridge(338, 34, '#171a37', index * .7);
  ridge(382, 25, '#10182e', index * .42 + 1.4);
  const water = context.createLinearGradient(0, 390, 0, 540);
  water.addColorStop(0, '#222a4b');
  water.addColorStop(1, '#080d20');
  context.fillStyle = water;
  context.fillRect(0, 392, 960, 148);
  for (let line = 0; line < 34; line++) {
    const y = 404 + line * 4;
    const width = (24 + (line % 7) * 19) * (1 - line / 45);
    context.globalAlpha = .08 + (line % 4) * .025;
    context.fillStyle = line % 2 ? light : '#cdd5ee';
    context.fillRect(orbX - width / 2 + Math.sin(line * 1.8 + index) * 24, y, width, 1);
  }
  context.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addPortal(centerZ, scale = 1, color = 0xc6abdf) {
  const portal = new THREE.Mesh(new THREE.TorusGeometry(6.8 * scale, .12, 12, 120), material(color, .19, .86, { emissive: color, emissiveIntensity: .12 }));
  portal.position.set(0, 5.4, centerZ - 10);
  portal.castShadow = true;
  scene.add(portal);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(5.6 * scale, .025, 6, 120), new THREE.MeshBasicMaterial({ color: 0xd9bc88, transparent: true, opacity: .7 }));
  inner.position.copy(portal.position);
  scene.add(inner);
}

function buildCinematicWorlds() {
  const gold = material(0xb49a6d, .22, .88, { emissive: 0x241a0d, emissiveIntensity: .18 });
  const chrome = material(0x909bb9, .2, .9);
  const moods = [0x080d20, 0x11112a, 0x0d1530, 0x101b36, 0x101328, 0x17112f, 0x0c1832, 0x0b1028, 0x12112a, 0x091126];

  route.forEach((point, index) => {
    const z = -index * 34;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 38), material(index === 5 ? 0x17122d : 0x111a32, .24, .76));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -.25, z - 10);
    floor.receiveShadow = true;
    scene.add(floor);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(32, 38), material(moods[index], .48, .35));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 12, z - 10);
    scene.add(ceiling);
    const roomLight = new THREE.PointLight(index === 5 || index === 8 ? 0x9c7bce : 0x8298d3, smallScreen ? 1.2 : 1.8, 34, 1.6);
    roomLight.position.set(index % 2 ? 5 : -5, 9, z - 9);
    scene.add(roomLight);

    if (index === 0) {
      addWorldScreen( 0, 0, 6.4, z - 14, 18, 10.125, 0);
      addPortal(z, 1.32, 0x9a88c3);
      for (let row = 0; row < (smallScreen ? 2 : 4); row++) {
        for (let seat = -4; seat <= 4; seat++) {
          const chair = new THREE.Mesh(new THREE.BoxGeometry(1.35, .9, .8), material(row % 2 ? 0x29284b : 0x292544, .34, .46));
          chair.position.set(seat * 1.65, .34 + row * .08, z + 4 + row * 2.15);
          chair.castShadow = true;
          scene.add(chair);
          const back = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.25, .32), material(0x35325d, .38, .3));
          back.position.set(seat * 1.65, 1.28 + row * .08, z + 4.35 + row * 2.15);
          scene.add(back);
        }
      }
    } else if (index === 1) {
      addPortal(z, 1.05, 0x9b79d0);
      const floating = new THREE.Mesh(new THREE.TorusKnotGeometry(4.6, .075, 170, 10, 2, 5), chrome);
      floating.position.set(1, 5, z - 13);
      floating.rotation.set(.5, .2, .15);
      scene.add(floating);
      addWorldScreen( 1, -8.4, 4.3, z - 12, 7.2, 4.05, 1);
    } else if (index === 2) {
      addWorldScreen( 0, 0, 5.3, z - 14, 16, 9, 0);
      addWorldScreen( 1, -11, 3.8, z - 10, 6.1, 3.43, 1);
      addWorldScreen( 2, 11, 3.8, z - 10, 6.1, 3.43, 0);
      for (let side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(.26, 10, .35), gold);
        pylon.position.set(side * 15, 5, z - 9);
        scene.add(pylon);
      }
    } else if (index === 3) {
      addWorldScreen( 2, 0, 5.2, z - 12, 17, 9.56, 1);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(8.9, .08, 8, 96), chrome);
      halo.position.set(0, 5.2, z - 11.6);
      scene.add(halo);
    } else if (index === 4) {
      for (let lane = 0; lane < 5; lane++) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(22, .11, .18), material(lane % 2 ? 0x777fa2 : 0xd0b477, .2, .8, { emissive: lane % 2 ? 0x27264a : 0x34260f, emissiveIntensity: .45 }));
        track.position.set(0, 2.4 + lane * .62, z - 13 - lane * .16);
        scene.add(track);
        for (let clip = 0; clip < 6; clip++) {
          const block = new THREE.Mesh(new THREE.BoxGeometry(1.7 + ((clip + lane) % 3) * .45, .36, .42), material((clip + lane) % 2 ? 0x38476e : 0x594e79, .35, .5));
          block.position.set(-9 + clip * 3.5 + (lane % 2), 2.4 + lane * .62, z - 12.7 - lane * .16);
          scene.add(block);
        }
      }
      addSpool(-7, 6.3, z - 10, .78);
      addSpool(7, 6.3, z - 10, .78);
      const playhead = new THREE.Mesh(new THREE.BoxGeometry(.06, 5, .06), gold);
      playhead.position.set(-3, 4, z - 13);
      scene.add(playhead);
    } else if (index === 5) {
      const palette = [0x7385c0, 0x9678c7, 0xd4bc90];
      palette.forEach((color, sphereIndex) => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(2.3, 48, 32), material(color, .16, .72, { metalness: .48, emissive: color, emissiveIntensity: .08 }));
        orb.position.set((sphereIndex - 1) * 5.2, 4.5, z - 12);
        orb.castShadow = true;
        scene.add(orb);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, .045, 8, 72), gold);
        ring.position.copy(orb.position);
        ring.rotation.x = Math.PI / 2.8;
        scene.add(ring);
      });
      addWorldScreen( 3, 0, 9.3, z - 18, 11, 6.19, 1);
    } else if (index === 6) {
      for (let wave = 0; wave < 7; wave++) {
        const path = [];
        for (let step = 0; step <= 90; step++) {
          const t = step / 90;
          path.push(new THREE.Vector3(-13 + t * 26, 4.5 + Math.sin(t * Math.PI * 5 + wave * .38) * (1.2 + wave * .1), z - 11 - wave * .85));
        }
        const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 120, .025 + wave * .004, 6, false), material(wave % 2 ? 0x9b84c5 : 0x91a9d5, .22, .8, { emissive: wave % 2 ? 0x312247 : 0x202d51, emissiveIntensity: .35 }));
        line.userData.waveIndex = wave;
        soundWaveMeshes.push(line);
        scene.add(line);
      }
    } else if (index === 7) {
      for (let archIndex = 0; archIndex < 5; archIndex++) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(11 - archIndex * .7, .11, 10, 100), archIndex % 2 ? chrome : gold);
        arch.position.set(0, 5, z - 4 - archIndex * 5);
        scene.add(arch);
      }
      addWorldScreen( 4, 0, 4.7, z - 18, 14, 7.875, 0);
    } else if (index === 8) {
      const monolith = new THREE.Mesh(new THREE.BoxGeometry(5, 10, 2), material(0x302a53, .19, .82, { emissive: 0x241d45, emissiveIntensity: .34 }));
      monolith.position.set(-4, 5, z - 12);
      monolith.rotation.y = .16;
      monolith.castShadow = true;
      scene.add(monolith);
      addPortal(z, .8, 0xc7afd9);
      addSpool(4.8, 3, z - 12, 1.12);
    } else {
      addPortal(z, 1.25, 0xd5bd8d);
      addWorldScreen( 5, 0, 5.6, z - 15, 16, 9, 0);
    }
  });
}

function makeFilmTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#242622';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#b28c59';
  ctx.fillRect(0, 0, c.width, 3);
  ctx.fillRect(0, c.height - 3, c.width, 3);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = '#b6a780';
    ctx.fillRect(8 + i * 32, 9, 16, 8);
    ctx.fillRect(8 + i * 32, c.height - 17, 16, 8);
    ctx.fillStyle = i % 4 === 0 ? '#8b775a' : '#333d3a';
    ctx.fillRect(5 + i * 32, 27, 28, 73);
    ctx.strokeStyle = '#d1b279';
    ctx.lineWidth = 1;
    ctx.strokeRect(5 + i * 32, 27, 28, 73);
    ctx.fillStyle = i % 5 === 0 ? '#d79e5c' : '#75909a';
    ctx.globalAlpha = .22;
    ctx.fillRect(8 + i * 32, 30, 22, 67);
    ctx.globalAlpha = 1;
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function addDust() {
  const count = smallScreen ? 250 : 1050;
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - .5) * 30;
    pos[i * 3 + 1] = Math.random() * 14;
    pos[i * 3 + 2] = 24 - Math.random() * 330;
    phase[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xd4c5a2, size: smallScreen ? .028 : .042, transparent: true, opacity: .53, depthWrite: false, sizeAttenuation: true }));
  dust.userData.phase = phase;
  scene.add(dust);
  return dust;
}

function addCursorTrail() {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(TRAIL_LENGTH * 3);
  const colors = new Float32Array(TRAIL_LENGTH * 3);
  for (let i = 0; i < TRAIL_LENGTH; i++) {
    positions[i * 3] = 0;
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = 0;
    const r = i / TRAIL_LENGTH;
    colors[i * 3] = 217 / 255;
    colors[i * 3 + 1] = 188 / 255;
    colors[i * 3 + 2] = 136 / 255;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({ size: smallScreen ? .014 : .02, sizeAttenuation: true, transparent: true, opacity: .75, depthWrite: false, vertexColors: true });
  cursorTrail = new THREE.Points(geometry, material);
  scene.add(cursorTrail);
}

function createScene() {
  scene = new THREE.Scene();
  const reflectionProbe = new THREE.PMREMGenerator(renderer);
  scene.environment = reflectionProbe.fromScene(new RoomEnvironment(), .04).texture;
  reflectionProbe.dispose();
  scene.background = new THREE.Color(0x080d20);
  scene.fog = new THREE.FogExp2(0x080d20, .0032);
  camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, .1, 420);
  camera.position.copy(route[0]);
  camera.lookAt(lookRoute[0]);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xc7d4f5, 0x17122b, 1.6));
  keyLight = new THREE.DirectionalLight(0xe5d2ad, 2.1);
  keyLight.position.set(-9, 13, 18);
  keyLight.castShadow = !smallScreen;
  keyLight.shadow.mapSize.set(smallScreen ? 512 : 1536, smallScreen ? 512 : 1536);
  keyLight.shadow.camera.near = .5;
  keyLight.shadow.camera.far = 360;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0x8795d2, .92);
  fill.position.set(12, 7, -118);
  scene.add(fill);

  buildCinematicWorlds();
  makeRibbon();
  const corridor = new THREE.Mesh(new THREE.PlaneGeometry(36, 335), material(0x090f23, .2, .84, { emissive: 0x10152c, emissiveIntensity: .22 }));
  corridor.rotation.x = -Math.PI / 2;
  corridor.position.set(0, -.3, -140);
  corridor.receiveShadow = true;
  scene.add(corridor);

  return addDust();
}

let dustField;
function initWorld() {
  if (!canvas) return;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !smallScreen, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, smallScreen ? 1.25 : 1.65));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !smallScreen;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    dustField = createScene();
    addCursorTrail();
    const unlockSound = (e) => {
      if (e?.target?.closest?.('#soundToggle')) return;
      soundEngine.unlockAndPlay();
    };
    addEventListener('pointerdown', unlockSound, { once: true, passive: true });
    addEventListener('keydown', unlockSound, { once: true, passive: true });
    addEventListener('click', unlockSound, { once: true, passive: true });
    raycaster = new THREE.Raycaster();
    raycaster.params.Mesh.threshold = .15;
    setupScroll();
    addInteractions();
    addEventListener('resize', resizeWorld, { passive: true });
    gsap.ticker.add(renderWorld);
    document.body.classList.add('world-ready');
  } catch (error) {
    console.warn('The 3D room could not be created.', error);
    document.querySelector('#fallback')?.removeAttribute('hidden');
  }
}

function setupScroll() {
  lenis = new Lenis({ duration: reducedMotion ? .35 : 1.18, smoothWheel: true, smoothTouch: false, wheelMultiplier: .85, touchMultiplier: 1.1, lerp: reducedMotion ? .18 : .085 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(time => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  scrollTrigger = ScrollTrigger.create({
    trigger: '#journey',
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: self => { if (activeChapter < 0) progress = self.progress; },
  });
  chapters.forEach((chapter, index) => {
    ScrollTrigger.create({
      trigger: chapter,
      start: 'top top+=2',
      end: 'bottom top+=2',
      onEnter: () => setActiveChapter(index),
      onEnterBack: () => setActiveChapter(index),
      onUpdate: self => {
        progress = (index + self.progress) / Math.max(1, chapters.length - 1);
        soundEngine.setScrollProgress(progress);
      },
    });
    if (!reducedMotion) {
      const copy = chapter.querySelectorAll('.eyebrow,h1,h2,.body-copy,.hero__lede,.text-link,.feature-film,.project-tile,.service-list article,.case-study__image,.edit-timeline,.grade-comparison');
      if (copy.length) gsap.fromTo(copy, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .85, stagger: .055, ease: 'power2.out', scrollTrigger: { trigger: chapter, start: 'top 68%', toggleActions: 'play none none reverse' } });
    }
  });
}

function setActiveChapter(index) {
  if (activeChapter === index) return;
  activeChapter = index;
  soundEngine.setChapter(index);
  document.querySelectorAll('.scene-nav a').forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  });
  const readout = document.querySelector('#sceneReadout');
  if (readout) readout.textContent = `WORLD ${String(index + 1).padStart(2, '0')} — ${chapterNames[index]}`;
  if (!chapterProgressEl) {
    const hud = document.querySelector('.world-hud');
    if (hud) {
      chapterProgressEl = document.createElement('i');
      chapterProgressEl.className = 'chapter-progress';
      hud.appendChild(chapterProgressEl);
    }
  }
  if (chapterProgressEl) chapterProgressEl.style.width = `${Math.round(((index + 1) / chapters.length) * 100)}%`;
}

function addInteractions() {
  addEventListener('pointermove', event => {
    pointerTarget.x = (event.clientX / innerWidth) * 2 - 1;
    pointerTarget.y = -(event.clientY / innerHeight) * 2 + 1;
    lastPointerAt = performance.now();
    soundEngine.setPointerX(pointerTarget.x);
    const cursorLabel = document.querySelector('#cursorLabel');
    if (pointerFine && cursorLabel) cursorLabel.style.transform = `translate(${event.clientX + 14}px, ${event.clientY + 14}px)`;
    if (pointerFine) updateHover(event);
  }, { passive: true });
  addEventListener('click', event => {
    if (!renderer) return;
    if (event.target.closest('a, button, input, label, dialog')) return;
    if (document.querySelector('dialog[open]')) return;
    pointer.x = (event.clientX / innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(interactive, false)[0];
    if (hit) {
      soundEngine.playUiClick();
      if (hit.object.userData.project !== undefined) {
        openProject(hit.object.userData.project);
      } else {
        const chapter = hit.object.userData.chapter;
        chapters[Math.min(chapter, chapters.length - 1)]?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    }
  });
}

function updateHover(event) {
  if (!camera || !raycaster) return;
  raycaster.setFromCamera(pointerTarget, camera);
  const hit = raycaster.intersectObjects(interactive, false)[0];
  const next = hit?.object || null;
  if (hovered === next) return;
  hovered = next;
  if (hovered) soundEngine.playUiHover();
  document.body.classList.toggle('on-hotspot', Boolean(hovered));
  document.body.classList.toggle('has-hover', Boolean(hovered));
  const cursorLabel = document.querySelector('#cursorLabel');
  if (cursorLabel) cursorLabel.textContent = hovered ? 'OPEN STUDY' : 'EXPLORE';
  hotspotGlows.forEach((data) => { data.targetGlow = 0; data.targetMove = 0; });
  if (hovered && hotspotGlows.has(hovered)) {
    const data = hotspotGlows.get(hovered);
    data.targetGlow = .5;
    data.targetMove = .05;
  }
}

function routePoint(points, t) {
  const scaled = THREE.MathUtils.clamp(t, 0, 1) * (points.length - 1);
  const start = Math.min(Math.floor(scaled), points.length - 2);
  const blend = scaled - start;
  const p0 = points[Math.max(0, start - 1)];
  const p1 = points[start];
  const p2 = points[start + 1];
  const p3 = points[Math.min(points.length - 1, start + 2)];
  const t2 = blend * blend;
  const t3 = t2 * blend;
  return new THREE.Vector3(
    .5 * ((2 * p1.x) + (-p0.x + p2.x) * blend + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    .5 * ((2 * p1.y) + (-p0.y + p2.y) * blend + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    .5 * ((2 * p1.z) + (-p0.z + p2.z) * blend + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  );
}

function renderWorld() {
  if (!renderer || !scene) return;
  if (document.hidden) return;
  const elapsed = clock.getElapsedTime();
  const target = routePoint(route, progress);
  const look = routePoint(lookRoute, progress);
  const drift = reducedMotion ? 0 : .12;
  pointer.lerp(pointerTarget, reducedMotion ? .2 : .055);
  camera.position.set(target.x + pointer.x * drift, target.y - pointer.y * drift * .55, target.z);
  camera.lookAt(look.x + pointer.x * .55, look.y - pointer.y * .28, look.z);
  camera.rotation.z += reducedMotion ? 0 : pointer.x * -.002;

  const palettePosition = THREE.MathUtils.clamp(progress, 0, 1) * (environmentColors.length - 1);
  const paletteIndex = Math.min(Math.floor(palettePosition), environmentColors.length - 2);
  const paletteBlend = THREE.MathUtils.smoothstep(palettePosition - paletteIndex, 0, 1);
  scene.background.copy(environmentColors[paletteIndex]).lerp(environmentColors[paletteIndex + 1], paletteBlend);
  if (scene.fog) scene.fog.color.copy(scene.background);

  if (!reducedMotion) {
    for (const reel of editorReels) reel.rotation.z += reel.userData.spin * .003;
    lightMotifs.forEach(({ light, base, phase }) => { light.intensity = base + Math.sin(elapsed * .85 + phase) * .16; });
    soundWaveMeshes.forEach(wave => {
      wave.rotation.y = Math.sin(elapsed * (.3 + soundEnergy) + wave.userData.waveIndex) * .045 * soundEnergy;
      wave.scale.y = 1 + Math.sin(elapsed * (1 + soundEnergy) + wave.userData.waveIndex * .7) * .045 * soundEnergy;
    });

    const activeFreqData = soundEngine.getFrequencyData();
    if (activeFreqData) {
      const bass = activeFreqData[0] / 255;
      const mid = activeFreqData[Math.floor(activeFreqData.length * .4)] / 255;
      const treble = activeFreqData[Math.floor(activeFreqData.length * .8)] / 255;
      const drive = (bass * .6 + mid * .3 + treble * .1);
      soundWaveMeshes.forEach((wave, i) => {
        const band = activeFreqData[Math.floor(activeFreqData.length * ((i + 1) / soundWaveMeshes.length))] / 255;
        wave.scale.y = 1 + band * .6 + drive * .3;
        wave.rotation.y = Math.sin(elapsed * (.3 + soundEnergy) + wave.userData.waveIndex) * .045 * soundEnergy + band * .02;
      });
    }

    if (filmRibbon) {
      ribbonTime += .004;
      if (ribbonAtlas) ribbonAtlas.offset.x = -ribbonTime * .3;
      filmRibbon.position.y = Math.sin(elapsed * .4) * .03;
      filmRibbon.rotation.z = Math.sin(elapsed * .25) * .0015;
    }

    if (dustField) {
      const points = dustField.geometry.attributes.position;
      const phases = dustField.userData.phase;
      if (activeChapter === EMBLEM_CHAPTER) {
        buildEmblemTargets();
        if (!dustOriginal) {
          dustOriginal = new Float32Array(points.count * 3);
          for (let i = 0; i < points.count * 3; i++) dustOriginal[i] = points.array[i];
        }
        dustMorph = Math.min(dustMorph + .0018, 1);
        for (let i = 0; i < points.count; i++) {
          points.setX(i, THREE.MathUtils.lerp(dustOriginal[i * 3], dustTargets[i].x, dustMorph));
          points.setY(i, THREE.MathUtils.lerp(dustOriginal[i * 3 + 1], dustTargets[i].y, dustMorph));
          points.setZ(i, THREE.MathUtils.lerp(dustOriginal[i * 3 + 2], dustTargets[i].z, dustMorph));
          points.setX(i, points.getX(i) + Math.cos(elapsed * .2 + i) * .00025);
          points.setY(i, points.getY(i) + Math.sin(elapsed * .32 + i) * .00025);
        }
        points.needsUpdate = true;
      } else if (dustMorph > 0) {
        dustMorph = Math.max(dustMorph - .0018, 0);
        if (dustOriginal) {
          for (let i = 0; i < points.count; i++) {
            points.setX(i, THREE.MathUtils.lerp(dustOriginal[i * 3], dustTargets[i].x, dustMorph));
            points.setY(i, THREE.MathUtils.lerp(dustOriginal[i * 3 + 1], dustTargets[i].y, dustMorph));
            points.setZ(i, THREE.MathUtils.lerp(dustOriginal[i * 3 + 2], dustTargets[i].z, dustMorph));
            points.setX(i, points.getX(i) + Math.cos(elapsed * .2 + i) * .00025);
            points.setY(i, points.getY(i) + Math.sin(elapsed * .32 + i) * .00025);
          }
        }
        points.needsUpdate = true;
      } else {
        for (let i = 0; i < points.count; i++) {
          points.setY(i, points.getY(i) + Math.sin(elapsed * .32 + phases[i]) * .0008);
          points.setX(i, points.getX(i) + Math.cos(elapsed * .2 + phases[i]) * .0005);
        }
        points.needsUpdate = true;
      }
    }

    if (cursorTrail && pointerFine) {
      const worldPointer = new THREE.Vector3(pointer.x, pointer.y, 0).unproject(camera);
      trailPoints.unshift(worldPointer);
      if (trailPoints.length > TRAIL_LENGTH) trailPoints.pop();
      const positions = cursorTrail.geometry.attributes.position;
      const last = trailPoints[trailPoints.length - 1];
      for (let i = 0; i < TRAIL_LENGTH; i++) {
        const p = trailPoints[i] || last;
        positions.setXYZ(i, p.x, p.y, p.z - 1.5 + i * .12);
      }
      positions.needsUpdate = true;
    }

    lightChoreoTime += .005;
    keyLight.position.x = -9 + Math.sin(lightChoreoTime * .3) * 2;
    keyLight.position.z = 18 + Math.cos(lightChoreoTime * .2) * 2;
    keyLight.intensity = 2.1 + Math.sin(lightChoreoTime * .5) * .18;

    hotspotGlows.forEach((data) => {
      const glow = data.ring.material.opacity;
      data.ring.material.opacity = THREE.MathUtils.lerp(glow, data.targetGlow || 0, .12);
      data.frame.position.y = THREE.MathUtils.lerp(data.frame.position.y, data.baseY + (data.targetMove || 0), .1);
    });
  }
  renderer.render(scene, camera);

  const info = renderer.info.render;
  const memory = renderer.info.memory;
  document.body.dataset.geometry = memory.geometries;
  document.body.dataset.textures = memory.textures;
  document.body.dataset.drawcalls = info.calls;
}

function buildEmblemTargets() {
  if (dustTargets) return;
  const count = smallScreen ? 250 : 1050;
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 200, 100);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 74px Playfair Display, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EL', 100, 52);
  const imageData = ctx.getImageData(0, 0, 200, 100);
  const data = imageData.data;
  const pixels = [];
  for (let y = 0; y < 100; y += 2) {
    for (let x = 0; x < 200; x += 2) {
      const idx = (y * 200 + x) * 4;
      if (data[idx] > 128) pixels.push(new THREE.Vector3((x / 200 - .5) * 24, 5 + (.5 - y / 100) * 12, -300));
    }
  }
  if (pixels.length === 0) {
    for (let i = 0; i < count; i++) pixels.push(new THREE.Vector3((Math.random() - .5) * 24, (Math.random() - .5) * 12, 0));
  }
  dustTargets = [];
  for (let i = 0; i < count; i++) dustTargets.push(pixels[Math.floor(Math.random() * pixels.length)].clone());
}

function resizeWorld() {
  if (!renderer || !camera) return;
  const nextSmallScreen = matchMedia('(max-width: 700px)').matches;
  if (nextSmallScreen !== smallScreen) {
    smallScreen = nextSmallScreen;
    renderer.shadowMap.enabled = !smallScreen;
    if (keyLight) keyLight.castShadow = !smallScreen;
    if (dustField) {
      const count = smallScreen ? 250 : 1050;
      const positions = new Float32Array(count * 3);
      const phases = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - .5) * 30;
        positions[i * 3 + 1] = Math.random() * 14;
        positions[i * 3 + 2] = 24 - Math.random() * 330;
        phases[i] = Math.random() * Math.PI * 2;
      }
      dustField.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      dustField.userData.phase = phases;
      dustField.material.size = smallScreen ? .028 : .042;
    }
    dustOriginal = null;
    dustTargets = null;
    dustMorph = 0;
  }
  camera.aspect = innerWidth / innerHeight;
  camera.fov = smallScreen ? 52 : 45;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.25 : 1.65));
  renderer.setSize(innerWidth, innerHeight, false);
  ScrollTrigger.refresh();
}

function setupNavigation() {
  document.querySelectorAll('.scene-nav a,.topbar a,.text-link').forEach(link => {
    link.addEventListener('click', event => {
      soundEngine.playUiClick();
      const hash = link.getAttribute('href');
      const target = hash && document.querySelector(hash);
      if (!target) return;
      if (!lenis) return;
      event.preventDefault();
      lenis.scrollTo(target, { duration: reducedMotion ? 0 : 1.3, offset: 0 });
    });
  });
}

const projectStudies = [
  { title: 'THE QUIET BETWEEN', description: 'An illustrative landscape study in patient pacing, open compositions, and cool tonal contrast.', image: projectionImages[0] },
  { title: 'BLUE HOUR', description: 'An illustrative nature study exploring atmosphere, movement, and the changing color of light.', image: projectionImages[1] },
  { title: 'AFTER THE LIGHT', description: 'An illustrative travel study using warm highlights and editorial rhythm to hold a moment.', image: projectionImages[2] },
];

function openProject(index) {
  const project = projectStudies[index];
  const dialog = document.querySelector('#projectDialog');
  if (!project || !dialog) return;
  const image = document.querySelector('#projectDetailImage');
  if (image) {
    image.src = project.image;
    image.alt = `${project.title}, illustrative concept image`;
  }
  const title = document.querySelector('#projectDetailTitle');
  const description = document.querySelector('#projectDetailDescription');
  if (title) title.textContent = project.title;
  if (description) description.textContent = project.description;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function setupReel() {
  const dialog = document.querySelector('#filmDialog');
  const video = document.querySelector('#showreel');
  const close = dialog?.querySelector('.film-dialog__close');
  const projectDialog = document.querySelector('#projectDialog');
  const projectClose = projectDialog?.querySelector('.film-dialog__close');
  const open = () => {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    video?.play().catch(() => {});
  };
  document.querySelectorAll('#reelTrigger,[data-open-reel],.feature-film').forEach(trigger => trigger.addEventListener('click', open));
  document.querySelectorAll('[data-project]').forEach(card => card.addEventListener('click', () => openProject(Number(card.dataset.project))));
  const closeShowreel = () => {
    video?.pause();
    video.currentTime = 0;
    toggleVideoProjection(false);
  };
  const beginClose = (dlg, fn) => {
    if (!reducedMotion) dlg.classList.add('dialog-closing');
    setTimeout(() => { fn(); dlg.classList.remove('dialog-closing'); }, reducedMotion ? 0 : 300);
  };
  close?.addEventListener('click', () => {
    closeShowreel();
    beginClose(dialog, () => { dialog?.close?.(); dialog?.removeAttribute('open'); });
  });
  dialog?.addEventListener('click', event => {
    if (event.target === dialog) close?.click();
  });
  dialog?.addEventListener('close', closeShowreel);
  video?.addEventListener('loadeddata', () => mountVideoProjection(video));
  video?.addEventListener('play', () => toggleVideoProjection(true));
  video?.addEventListener('pause', () => toggleVideoProjection(false));
  video?.addEventListener('ended', () => {
    video?.pause();
    video.currentTime = 0;
    toggleVideoProjection(false);
  });
  projectClose?.addEventListener('click', () => {
    beginClose(projectDialog, () => { projectDialog?.close?.(); projectDialog?.removeAttribute('open'); });
  });
  projectDialog?.addEventListener('click', event => {
    if (event.target === projectDialog) projectClose?.click();
  });
}

function setupExperienceControls() {
  const timeline = document.querySelector('#timelineRange');
  const playhead = document.querySelector('#timelinePlayhead');
  const timecode = document.querySelector('#timelineTime');
  const updateTimeline = () => {
    const value = Number(timeline.value);
    if (playhead) playhead.style.left = `${6 + value * .91}%`;
    if (timecode) {
      const frames = Math.round(value / 100 * 40 * 24);
      const seconds = Math.floor(frames / 24);
      timecode.textContent = `00:${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}:${String(frames % 24).padStart(2, '0')}`;
    }
  };
  timeline?.addEventListener('input', () => {
    updateTimeline();
    soundEngine.playEditTick();
  });
  updateTimeline();

  const gradeRange = document.querySelector('#gradeRange');
  const gradeComparison = document.querySelector('#gradeComparison');
  gradeRange?.addEventListener('input', () => {
    gradeComparison?.style.setProperty('--grade-split', `${gradeRange.value}%`);
    soundEngine.playColorShimmer(Number(gradeRange.value) / 100);
  });

  const soundRange = document.querySelector('#soundRange');
  const soundValue = document.querySelector('#soundValue');
  soundRange?.addEventListener('input', () => {
    soundEnergy = Number(soundRange.value) / 100;
    if (soundValue) soundValue.textContent = `${soundRange.value}%`;
    soundEngine.setSoundEnergy(soundEnergy);
  });
}

function setupTilePreviews(){
  if (pointerFine && !reducedMotion) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.src = 'https://media.w3.org/2010/05/sintel/trailer.mp4';
    video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none;background:#080d20';
    let current = null;
    const enter = tile => {
      if (current === tile) return;
      leave();
      const img = tile.querySelector('img');
      if (!img) return;
      tile.style.overflow = 'hidden';
      video.style.display = 'block';
      tile.appendChild(video);
      video.play().catch(() => { if (current === tile) leave(); });
      img.style.display = 'none';
      current = tile;
    };
    const leave = () => {
      if (!current) return;
      const img = current.querySelector('img');
      if (img) img.style.display = '';
      video.pause();
      video.currentTime = 0;
      video.style.display = 'none';
      if (video.parentNode) video.parentNode.removeChild(video);
      current = null;
    };
    document.querySelectorAll('.project-tile').forEach(tile => {
      tile.addEventListener('mouseenter', () => {
        soundEngine.playUiHover();
        enter(tile);
      });
      tile.addEventListener('mouseleave', leave);
    });
    video.addEventListener('error', leave);
    video.addEventListener('abort', leave);
  }
}

function setupTimelinePlay(){
  const btn = document.querySelector('#timelinePlay');
  const timeline = document.querySelector('#timelineRange');
  if (!btn || !timeline) return;
  let timelineRaf = null;
  const stop = () => {
    if (timelineRaf) { cancelAnimationFrame(timelineRaf); timelineRaf = null; }
    btn.textContent = '▶';
  };
  btn.addEventListener('click', () => {
    if (timelineRaf) {
      soundEngine.playTransportClick(false);
      stop();
      return;
    }
    soundEngine.playTransportClick(true);
    if (reducedMotion) { timeline.value = '100'; timeline.dispatchEvent(new Event('input')); return; }
    btn.textContent = '⏸';
    const start = performance.now();
    const from = Number(timeline.value);
    const tick = () => {
      if (!timelineRaf) return;
      const value = Math.min(100, from + (performance.now() - start) / 1000 * 30);
      timeline.value = String(value);
      timeline.dispatchEvent(new Event('input'));
      if (value >= 100) { stop(); return; }
      timelineRaf = requestAnimationFrame(tick);
    };
    timelineRaf = requestAnimationFrame(tick);
  });
}

function setupLoading() {
  const line = document.querySelector('#loadingLine');
  if (!line) return;
  let done = false;
  let ticks = 0;
  loadingTimer = setInterval(() => {
    ticks++;
    let pct;
    if (loadStats.total > 0) {
      pct = Math.min(100, (loadStats.loaded / loadStats.total) * 100);
    } else {
      pct = Math.min(88, ticks * 6);
    }
    line.style.width = `${pct}%`;
    const ready = loadStats.total > 0 ? loadStats.loaded >= loadStats.total : ticks >= 20;
    if (!done && (ready || ticks >= 60)) {
      done = true;
      clearInterval(loadingTimer);
      finishLoading();
    }
  }, reducedMotion ? 10 : 50);
}

function finishLoading() {
  clearInterval(loadingTimer);
  const line = document.querySelector('#loadingLine');
  if (line) line.style.width = '100%';
  setTimeout(() => loading?.classList.add('is-done'), reducedMotion ? 0 : 220);
}

function applyTheme(key) {
  const next = THEMES[key] ? key : 'midnight';
  activeTheme = next;
  if (next === 'midnight') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', next);
  THEMES[next].colors.forEach((hex, i) => {
    if (environmentColors[i]) environmentColors[i].set(hex);
  });
  const label = document.querySelector('#themeToggle span');
  if (label) label.textContent = THEMES[next].label;
  try { localStorage.setItem('edit-lobby-theme', next); } catch {}
}

function setupThemeToggle() {
  let saved = 'midnight';
  try { saved = localStorage.getItem('edit-lobby-theme') || 'midnight'; } catch {}
  applyTheme(saved);
  document.querySelector('#themeToggle')?.addEventListener('click', () => {
    soundEngine.playUiClick();
    const idx = themeKeys.indexOf(activeTheme);
    applyTheme(themeKeys[(idx + 1) % themeKeys.length]);
  });
}

setupThemeToggle();
setupLoading();
setupNavigation();
setupReel();
setupExperienceControls();
setupTilePreviews();
setupTimelinePlay();
initWorld();
