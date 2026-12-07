// The haggle as two physical coins: the buyer's USDG and the seller's Stock Token.
// They close the gap one concession at a time, meet, and trade places in one move,
// which is exactly what settle() does. Plain three.js; the React side owns the DOM.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CHAIN_ID } from "@/lib/chain";

export type HagglePhase = "bidding" | "deal" | "swapped";

export interface HaggleFrame {
  /** Concession steps taken so far by each side, 0..2. */
  buyerStep: number;
  sellerStep: number;
  phase: HagglePhase;
  /** Screen position (px) below each coin, for the price tags. */
  usdg: { x: number; y: number };
  stock: { x: number; y: number };
}

export interface CoinSpec {
  ticker: string;
  /** Printed under the logo. */
  name: string;
  logo: string | null;
}

const R = 1.2;
const T = 0.3;
const LOOP = 12;
const INK = "#0b0c10";
/** Global Dollar brand colours, matching its token logo. */
const USDG_DARK = "#313f14";
const USDG_LIME = "#c8e36d";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
const easeOutBack = (v: number) => 1 + 2.4 * Math.pow(v - 1, 3) + 1.4 * Math.pow(v - 1, 2);
const span = (t: number, from: number, length: number) => clamp01((t - from) / length);

/** SVG logos often lack width/height, which makes canvas drawing unreliable: add them. */
async function loadLogo(src: string): Promise<HTMLImageElement> {
  let url = src;
  if (src.endsWith(".svg")) {
    const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), "image/svg+xml");
    const svg = doc.documentElement;
    const box = svg.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
    const ratio = box && box[2] && box[3] ? box[2] / box[3] : 1;
    svg.setAttribute("width", String(Math.round(512 * Math.min(1, ratio))));
    svg.setAttribute("height", String(Math.round(512 / Math.max(1, ratio))));
    url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  }
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function arcText(ctx: CanvasRenderingContext2D, text: string, radius: number, centre: number, flip: boolean) {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width + 9);
  const total = widths.reduce((a, b) => a + b, 0) / radius;
  let angle = centre + (flip ? total / 2 : -total / 2);
  chars.forEach((c, i) => {
    const half = widths[i]! / radius / 2;
    angle += flip ? -half : half;
    ctx.save();
    ctx.translate(512 + Math.cos(angle) * radius, 512 + Math.sin(angle) * radius);
    ctx.rotate(angle + (flip ? -Math.PI / 2 : Math.PI / 2));
    ctx.fillText(c, 0, 0);
    ctx.restore();
    angle += flip ? -half : half;
  });
}

interface FaceOptions {
  base: string;
  ink: string;
  top: string;
  bottom: string;
  centre: (ctx: CanvasRenderingContext2D) => void;
}

function faceTexture(options: FaceOptions): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = options.base;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.strokeStyle = options.ink;
  ctx.lineWidth = 12;
  for (const r of [488, 372]) {
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = options.ink;
  ctx.font = '62px "TjMono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  arcText(ctx, options.top, 430, -Math.PI / 2, false);
  arcText(ctx, options.bottom, 430, Math.PI / 2, true);
  // Side ticks fill the two gaps in the ring, like a struck coin.
  for (const side of [0, Math.PI]) {
    for (let k = -3; k <= 3; k += 1) {
      const a = side + k * 0.055;
      ctx.beginPath();
      ctx.moveTo(512 + Math.cos(a) * 402, 512 + Math.sin(a) * 402);
      ctx.lineTo(512 + Math.cos(a) * 458, 512 + Math.sin(a) * 458);
      ctx.stroke();
    }
  }
  options.centre(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** next/font hashes family names, so read the real one from the page. */
function displayFamily() {
  return getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
}

async function usdgFace() {
  const image = await loadLogo("/tokens/usdg.png").catch(() => null);
  return faceTexture({
    base: USDG_DARK,
    ink: USDG_LIME,
    top: "BUYER PAYS",
    bottom: CHAIN_ID === 46630 ? "TEST USDG" : "USDG",
    centre: (ctx) => {
      if (image) {
        // The file has opaque corners: keep only the round mark.
        ctx.save();
        ctx.beginPath();
        ctx.arc(512, 462, 213, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(image, 512 - 215, 462 - 215, 430, 430);
        ctx.restore();
      }
      ctx.font = `800 82px ${displayFamily()}`;
      ctx.fillText("USDG", 512, 748);
    },
  });
}

async function stockFace(spec: CoinSpec) {
  const source = spec.ticker === "SPCX" ? "/tokens/spcx-wordmark.svg" : spec.logo;
  const image = source ? await loadLogo(source).catch(() => null) : null;
  return faceTexture({
    base: "#ffffff",
    ink: INK,
    top: `${spec.ticker} STOCK TOKEN`,
    bottom: "SELLER DELIVERS",
    centre: (ctx) => {
      if (image) {
        const ratio = (image.naturalWidth || 1) / (image.naturalHeight || 1);
        const size = ratio > 1.8 ? 470 : 340;
        const w = ratio >= 1 ? size : size * ratio;
        const h = ratio >= 1 ? size / ratio : size;
        if (spec.ticker === "SPCX") {
          // The full wordmark is the recognisable SpaceX logo and there is room for it here.
          ctx.drawImage(image, 512 - 300, 470 - 38, 600, 75);
        } else {
          ctx.drawImage(image, 512 - w / 2, 470 - h / 2, w, h);
        }
        ctx.font = `800 82px ${displayFamily()}`;
        ctx.fillText(spec.name.toUpperCase(), 512, 748);
      } else {
        ctx.font = `800 190px ${displayFamily()}`;
        ctx.fillText(spec.ticker, 512, 530);
      }
    },
  });
}

function makeCoin(metal: number) {
  const group = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: metal, metalness: 1, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const h = T / 2;
  const profile: Array<[number, number]> = [
    [0, -h + 0.045], [R * 0.84, -h + 0.045], [R * 0.84, -h + 0.045], [R * 0.875, -h], [R * 0.875, -h],
    [R - 0.05, -h], [R, -h + 0.05], [R, -h + 0.05], [R, h - 0.05], [R, h - 0.05], [R - 0.05, h],
    [R * 0.875, h], [R * 0.875, h], [R * 0.84, h - 0.045], [R * 0.84, h - 0.045], [0, h - 0.045],
  ];
  const rim = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 128), body);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = true;
  group.add(rim);

  const reeds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, 0.022, T * 0.62), body, 150);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 150; i += 1) {
    const a = (i / 150) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    dummy.rotation.set(0, 0, a - Math.PI / 2);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
  }
  group.add(reeds);

  const face = new THREE.MeshPhysicalMaterial({ metalness: 0.12, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.12, bumpScale: 2.2, envMapIntensity: 0.3, color: 0xb4b4b4, toneMapped: false });
  const disc = new THREE.CircleGeometry(R * 0.838, 128);
  for (const dir of [1, -1]) {
    const mesh = new THREE.Mesh(disc, face);
    mesh.position.z = dir * (h - 0.042);
    if (dir < 0) mesh.rotation.y = Math.PI;
    group.add(mesh);
  }

  const setFace = (texture: THREE.CanvasTexture) => {
    face.map?.dispose();
    face.map = texture;
    face.bumpMap = texture;
    face.needsUpdate = true;
  };
  return { group, setFace };
}

export function createCoinScene(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: { reducedMotion: boolean; onFrame: (frame: HaggleFrame) => void },
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.035);
  scene.environment = environment.texture;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);

  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(-3.5, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 9;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(sun);
  const rose = new THREE.PointLight(0xf0384f, 22, 14);
  rose.position.set(4.5, 0.5, 2.5);
  const blue = new THREE.PointLight(0x1c4bff, 26, 14);
  blue.position.set(-4.5, -0.5, 2.5);
  scene.add(rose, blue);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.62;
  floor.receiveShadow = true;
  scene.add(floor);

  const stage = new THREE.Group();
  scene.add(stage);
  const usdg = makeCoin(0x7f9a2c);
  const stock = makeCoin(0xdfe2ea);
  stage.add(usdg.group, stock.group);

  let disposed = false;
  let ready = false;
  let current = "";
  let flipAt = -10;
  let pending: THREE.CanvasTexture | null = null;

  const setCoin = async (spec: CoinSpec) => {
    if (spec.ticker === current) return;
    const first = current === "";
    current = spec.ticker;
    await Promise.all([document.fonts.load(`800 100px ${displayFamily()}`), document.fonts.load('60px "TjMono"')]).catch(() => undefined);
    const texture = await stockFace(spec);
    if (disposed || current !== spec.ticker) return texture.dispose();
    if (first) {
      const cash = await usdgFace();
      if (disposed) return cash.dispose();
      usdg.setFace(cash);
      stock.setFace(texture);
      ready = true;
    } else if (options.reducedMotion) {
      stock.setFace(texture);
    } else {
      pending = texture;
      flipAt = clock;
    }
    if (options.reducedMotion) draw(0);
  };

  let width = 1;
  let height = 1;
  const resize = () => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Pull back on narrow screens so both coins always fit with room to swap.
    camera.position.set(0, 1.25, Math.max(8.5, 16.2 / camera.aspect));
    camera.lookAt(0, -0.12, 0);
    camera.updateProjectionMatrix();
    if (options.reducedMotion && ready) draw(0);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  const pointer = { x: 0, y: 0 };
  let drag: number | null = null;
  let yaw = 0;
  let spin = 0;
  const move = (event: PointerEvent) => {
    const box = host.getBoundingClientRect();
    pointer.x = ((event.clientX - box.left) / box.width) * 2 - 1;
    pointer.y = ((event.clientY - box.top) / box.height) * 2 - 1;
    if (drag !== null) {
      spin = (event.clientX - drag) * 0.006;
      yaw += spin;
      drag = event.clientX;
    }
  };
  const down = (event: PointerEvent) => {
    drag = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  };
  const up = () => {
    drag = null;
  };
  const leave = () => {
    pointer.x = pointer.y = 0;
  };
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);

  const projected = new THREE.Vector3();
  const screen = (object: THREE.Object3D) => {
    object.getWorldPosition(projected);
    projected.y -= R * 1.2;
    projected.project(camera);
    return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
  };

  let clock = 0;
  function draw(t: number) {
    // Concessions: buyer, seller, buyer, seller, then the meeting.
    const b = easeOutBack(span(t, 1.1, 0.7)) + easeOutBack(span(t, 3.5, 0.7));
    const s = easeOutBack(span(t, 2.3, 0.7)) + easeOutBack(span(t, 4.7, 0.7));
    const meet = easeInOut(span(t, 6, 0.6));
    const swap = easeInOut(span(t, 7.4, 1.4));
    const reset = easeInOut(span(t, 10.6, 1.3));

    const start = 2.75;
    const touch = R * 1.04;
    const turn = (swap + reset) * Math.PI;
    const radius = (steps: number) => (1 - meet) * (start - steps * 0.4) + meet * touch + (start - touch) * reset;
    const radiusL = radius(b);
    const radiusR = radius(s);
    const facing = 1 - meet * (1 - reset);
    const arc = Math.sin(turn);
    const idle = options.reducedMotion ? 0 : Math.sin(clock * 1.5);

    usdg.group.position.set(-Math.cos(turn) * radiusL, idle * 0.07 + Math.abs(arc) * 0.35, arc * 1.7);
    stock.group.position.set(Math.cos(turn) * radiusR, -idle * 0.07 - Math.abs(arc) * 0.05, -arc * 1.7);

    const nod = (from: number) => Math.sin(span(t, from, 0.7) * Math.PI) * 0.2;
    const flip = span(clock, flipAt, 0.9);
    if (pending && flip >= 0.5) {
      stock.setFace(pending);
      pending = null;
    }
    const flipTurn = flip < 1 ? easeInOut(flip) * Math.PI * 2 : 0;
    // The faces repeat on both sides, so a full turn during the swap reads as a toss.
    usdg.group.rotation.set(-0.06 - nod(1.1) - nod(3.5), 0.42 * facing + 0.12 + (swap + reset) * Math.PI * 2, 0.05 * idle);
    stock.group.rotation.set(-0.06 - nod(2.3) - nod(4.7), -0.42 * facing - 0.12 - (swap + reset) * Math.PI * 2 + flipTurn, -0.05 * idle);

    stage.rotation.y += (yaw + pointer.x * 0.16 - stage.rotation.y) * 0.08;
    stage.rotation.x += (pointer.y * 0.07 - stage.rotation.x) * 0.08;

    renderer.render(scene, camera);
    options.onFrame({
      buyerStep: t >= 10.6 ? 0 : t >= 3.5 ? 2 : t >= 1.1 ? 1 : 0,
      sellerStep: t >= 10.6 ? 0 : t >= 4.7 ? 2 : t >= 2.3 ? 1 : 0,
      phase: t >= 8.8 && t < 10.6 ? "swapped" : t >= 6.4 && t < 8.8 ? "deal" : "bidding",
      usdg: screen(usdg.group),
      stock: screen(stock.group),
    });
  }

  let visible = true;
  const visibility = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
  });
  visibility.observe(host);

  let last = performance.now();
  let loopTime = 0;
  const tick = (now: number) => {
    const delta = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!ready || !visible) return;
    clock += delta;
    loopTime = (loopTime + delta) % LOOP;
    if (drag === null) {
      yaw += spin;
      spin *= 0.92;
      yaw *= 0.975;
    }
    draw(loopTime);
  };
  resize();
  if (!options.reducedMotion) renderer.setAnimationLoop(tick);

  return {
    setCoin,
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      visibility.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshPhysicalMaterial;
        material.map?.dispose();
        material.dispose();
      });
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

/**
 * A showcase of one or several Stock Token coins: a single coin that turns slowly,
 * or a carousel when there are many. Drag to spin it.
 */
export function createCoinGallery(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: { reducedMotion: boolean },
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.035);
  scene.environment = environment.texture;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-3, 5, 6);
  scene.add(sun);
  const rose = new THREE.PointLight(0xf0384f, 18, 18);
  rose.position.set(5, 0, 3);
  const blue = new THREE.PointLight(0x1c4bff, 22, 18);
  blue.position.set(-5, -1, 3);
  scene.add(rose, blue);
  const stage = new THREE.Group();
  scene.add(stage);

  let coins: ReturnType<typeof makeCoin>[] = [];
  let signature = "";
  let disposed = false;
  let radius = 0;
  let flipAt = -10;
  let clock = 0;
  let width = 1;
  let height = 1;

  const release = (group: THREE.Group) => {
    group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshPhysicalMaterial;
      material.map?.dispose();
      material.dispose();
    });
  };

  const frame = () => {
    const many = coins.length > 1;
    const aspect = width / height;
    const reach = many ? radius + R : R * 1.25;
    // Fit both the height of a coin and, for a carousel, its full width.
    const distance = Math.max((R * 1.35) / Math.tan((14 * Math.PI) / 180), reach / (Math.tan((14 * Math.PI) / 180) * aspect));
    camera.position.set(0, many ? distance * 0.16 : 0.5, distance + (many ? radius : 0));
    camera.lookAt(0, 0, 0);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  };

  const setCoins = async (specs: CoinSpec[]) => {
    const next = specs.map((s) => s.ticker).join(",");
    if (next === signature) return;
    const swapping = coins.length === 1 && specs.length === 1;
    signature = next;
    await Promise.all([document.fonts.load(`800 100px ${displayFamily()}`), document.fonts.load('60px "TjMono"')]).catch(() => undefined);
    const faces = await Promise.all(specs.map((s) => (s.ticker === "USDG" ? usdgFace() : stockFace(s))));
    if (disposed || signature !== next) return faces.forEach((f) => f.dispose());
    if (swapping) {
      coins[0]!.setFace(faces[0]!);
      flipAt = clock;
    } else {
      coins.forEach((c) => {
        stage.remove(c.group);
        release(c.group);
      });
      coins = specs.map((spec, i) => {
        const coin = makeCoin(spec.ticker === "USDG" ? 0x7f9a2c : 0xdfe2ea);
        coin.setFace(faces[i]!);
        stage.add(coin.group);
        return coin;
      });
      radius = specs.length > 1 ? Math.max(R * 1.4, (specs.length * R * 2.15) / (Math.PI * 2)) : 0;
    }
    frame();
    draw();
  };

  let drag: number | null = null;
  let spin = 0;
  let angle = 0;
  const down = (event: PointerEvent) => {
    drag = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (drag === null) return;
    spin = (event.clientX - drag) * 0.006;
    angle += spin;
    drag = event.clientX;
    if (options.reducedMotion) draw();
  };
  const up = () => {
    drag = null;
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  function draw() {
    if (coins.length === 1) {
      const coin = coins[0]!.group;
      const flip = clamp01((clock - flipAt) / 0.8);
      const sway = options.reducedMotion ? 0.45 : Math.sin(clock * 0.7) * 0.55;
      coin.position.set(0, options.reducedMotion ? 0 : Math.sin(clock * 1.4) * 0.08, 0);
      coin.rotation.set(-0.08, sway + angle + (flip < 1 ? easeInOut(flip) * Math.PI * 2 : 0), 0.04);
    } else {
      coins.forEach((c, i) => {
        const a = (i / coins.length) * Math.PI * 2 + angle + (options.reducedMotion ? 0 : clock * 0.22);
        c.group.position.set(Math.sin(a) * radius, Math.sin(a * 2 + clock) * 0.12, Math.cos(a) * radius - radius);
        // Coins turn with the wheel but never fully edge-on at the front.
        c.group.rotation.set(0, Math.sin(a) * 0.75, 0);
      });
    }
    renderer.render(scene, camera);
  }

  const resize = () => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    frame();
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  let visible = true;
  const visibility = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
  });
  visibility.observe(host);
  let last = performance.now();
  if (!options.reducedMotion) {
    renderer.setAnimationLoop((now: number) => {
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible) return;
      clock += delta;
      if (drag === null) {
        angle += spin;
        spin *= 0.93;
        if (coins.length === 1) angle *= 0.96;
      }
      draw();
    });
  }

  return {
    setCoins,
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      visibility.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      release(stage);
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
