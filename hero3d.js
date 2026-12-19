import * as THREE from './vendor/three.module.min.js';

const host = document.getElementById('hero3d');
const fallback = document.querySelector('.plate3d .plate');
let ok = false;
try {
  const test = document.createElement('canvas');
  ok = !!(test.getContext('webgl2') || test.getContext('webgl'));
} catch (e) { ok = false; }

if (host && ok) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = () => host.clientWidth, H = () => host.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W(), H());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  if (fallback) fallback.style.display = 'none';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, W() / H(), 0.1, 50);
  camera.position.set(0, 4.2, 6.2);
  camera.lookAt(0, 0.1, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xffc9a0, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -3; sun.shadow.camera.right = 3;
  sun.shadow.camera.top = 3; sun.shadow.camera.bottom = -3;
  scene.add(sun);

  // table disc to catch the shadow
  const table = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.ShadowMaterial({ opacity: 0.28 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -0.02; table.receiveShadow = true;
  scene.add(table);

  // plate: lathe profile (centre -> rim)
  const prof = [[0,0.0],[1.35,0.0],[1.75,0.1],[2.05,0.32],[2.12,0.34],[2.1,0.28],[1.7,0.04],[1.0,-0.02]]
    .map(p => new THREE.Vector2(p[0], p[1]));
  const plate = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 96),
    new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.22, metalness: 0.05, side: THREE.DoubleSide })
  );
  plate.castShadow = true; plate.receiveShadow = false;
  const group = new THREE.Group();
  group.add(plate);
  scene.add(group);

  const dishes = [
    { c: 0xff4d3a, x: -0.7, z: 0.2, r: 0.78, h: 0.5 },
    { c: 0x7ed321, x: 0.75, z: -0.45, r: 0.6, h: 0.38 },
    { c: 0xffb21e, x: 0.35, z: 0.85, r: 0.5, h: 0.32 }
  ].map(d => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 24),
      new THREE.MeshStandardMaterial({ color: d.c, roughness: 0.55, metalness: 0.0 })
    );
    m.castShadow = true;
    m.position.set(d.x, 0.06, d.z);
    group.add(m);
    return Object.assign(d, { m });
  });

  // how much of each dish is left over time: full -> mostly eaten -> refill
  const keep = [0.15, 1.0, 0.45]; // the demo story: dish 1 eaten, dish 2 left, dish 3 half
  const set = (t) => {
    // t in [0,1]: 0 = before, 1 = after
    dishes.forEach((d, i) => {
      const left = 1 - t * (1 - keep[i]);
      const s = Math.max(0.02, Math.sqrt(left));
      d.m.scale.set(d.r * s, d.h * Math.max(0.05, left), d.r * s);
      d.m.position.y = 0.06 + d.h * Math.max(0.05, left) * 0.45;
    });
  };
  set(0);

  const ease = x => x * x * (3 - 2 * x);
  const clock = new THREE.Clock();
  const frame = () => {
    const t = clock.getElapsedTime();
    group.rotation.y = t * 0.35;
    group.rotation.x = Math.sin(t * 0.5) * 0.06;
    const cyc = (t % 9) / 9; // 9s loop: hold, eat, hold, reset
    const k = cyc < 0.2 ? 0 : cyc < 0.55 ? ease((cyc - 0.2) / 0.35) : cyc < 0.85 ? 1 : 1 - ease((cyc - 0.85) / 0.15);
    set(k);
    renderer.render(scene, camera);
    if (!reduce) requestAnimationFrame(frame);
  };
  if (reduce) { set(0.0); renderer.render(scene, camera); } else requestAnimationFrame(frame);

  addEventListener('resize', () => {
    renderer.setSize(W(), H());
    camera.aspect = W() / H();
    camera.updateProjectionMatrix();
  });
  window.__heroStop = () => { renderer.setAnimationLoop(null); };
}
