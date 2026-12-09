"use client";

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshDiscardMaterial } from "@pmndrs/vanilla/materials/MeshDiscardMaterial.js";
import { MeshTransmissionMaterial } from "@pmndrs/vanilla/materials/MeshTransmissionMaterial.js";
import * as CANNON from "cannon-es";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { TickerCard } from "./store";
import { STOCK_TOKENS } from "@/lib/chain";
import { TAOJIA_LOCKUP_VIEWBOX, TAOJIA_WORDMARK_PATHS } from "./TaojiaWordmark";
import {
  buildFooterSphereStockMaterials,
  fitLogoBox,
  loadTokenLogo,
  type FooterSphereStockSet,
} from "./footerSphereLogos";
import { buildCrystalTokenSet, type CrystalTokenSet } from "./crystalTokenLogos";

gsap.registerPlugin(ScrollTrigger);

const ASSET = {
  hdr: "/landing/hdri/photo_studio_01_1k.hdr",
  sphereMap: "/landing/hdri/sphere5.png",
  pattern: "/landing/textures/paternWhiteBlackBack.jpg",
  white: "/landing/textures/whiteTexture.jpg",
  font: "/landing/fonts/Druk_Regular.json",
  scene: "/landing/models/Scene14.glb",
  half: "/landing/models/half4.glb",
  seg: "/landing/models/segRoman.glb",
  footerSphere: "/landing/models/Sphere_footer_baked.glb",
  dragonHero: "/landing/models/dragon_hero.glb",
  draco: "/landing/draco/",
};

/** Toggle hero centerpiece between `"dragon"` and `"jellyfish"` for instant one-line rollback. */
const HERO_MODEL: "dragon" | "jellyfish" = "dragon";

const TEXT = "TAOJIA";

/** The scroll story, keyed by the word meshes in the scene model (prefix match). */
const STORY_WORDS: Array<[string, string]> = [
  ["TOO", "SET PRICE"],
  ["DELIGHT", "AI HAGGLES"],
  ["INSPIRE", "SEAL LIMIT"],
  ["AND", "YOU SIGN"],
];

/** Approximate download sizes, used because compressed responses carry no length. */
const WEIGHT: Record<string, number> = {
  [ASSET.hdr]: 1_600_000,
  [ASSET.font]: 60_000,
  [ASSET.scene]: 8_380_000,
  [ASSET.half]: 120_000,
  [ASSET.seg]: 120_000,
  [ASSET.sphereMap]: 600_000,
  [ASSET.pattern]: 300_000,
  [ASSET.white]: 100_000,
  ...(HERO_MODEL === "dragon" ? { [ASSET.dragonHero]: 1_940_000 } : {}),
};

export interface LabsSceneCallbacks {
  onProgress?: (percentage: number) => void;
  onReady?: () => void;
  onSceneStartingPosition?: () => void;
  onFinishProgress?: () => void;
  onScrollProgress?: (progress: number) => void;
  onCursor?: (text: string, blend?: "none" | "difference") => void;
  onLockScroll?: (locked: boolean) => void;
}

interface Shard {
  mesh: THREE.Object3D;
  body: CANNON.Body;
  attractor: THREE.Vector3;
  restQuaternion: THREE.Quaternion;
  scatter: THREE.Vector3;
}

interface FooterBall {
  mesh: THREE.Object3D;
  body: CANNON.Body;
}

interface ColorState {
  jelColor: string;
  jelColor2: string;
}

/** MeshTransmissionMaterial exposes some knobs as plain runtime props. */
type TransmissionMaterial = MeshTransmissionMaterial & {
  reflectivity: number;
  anisotropy: number;
  anisotropicBlur: number;
  chromaticAberration: number;
  temporalDistortion: number;
  distortion: number;
  time: number;
  buffer: THREE.Texture | null;
};

/**
 * Faithful vanilla Three.js port of the Noomo Labs home scene.
 *
 * Mirrors the original Nuxt `homeScene` component: background dome, Druk text,
 * MeshTransmissionMaterial jelly, the physics glass-shard sphere that gates the
 * experience, the scroll-driven GLB clips and the footer sphere cluster.
 */
export class LabsScene {
  private host: HTMLElement;
  private cb: LabsSceneCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private world = new CANNON.World();
  private shards: Shard[] = [];
  private footerBalls: FooterBall[] = [];
  private footerCollider: CANNON.Body | null = null;
  private scatterPoints: THREE.Vector3[] = [];
  private pointerBody: CANNON.Body | null = null;
  private pointerMesh: THREE.Mesh | null = null;
  private pointerShape: CANNON.Sphere | null = null;
  private holdSphere: CANNON.Body | null = null;

  private colors: ColorState = { jelColor: "#e392fe", jelColor2: "#d357fe" };

  private bgSphere: THREE.Mesh | null = null;
  private backdropGlyph: THREE.Mesh | null = null;
  private backdropGlyphMat: THREE.MeshBasicMaterial | null = null;
  private textMesh: THREE.Mesh | null = null;

  private gltfScene: THREE.Group | null = null;
  private jellyInnerMesh: THREE.Mesh | null = null;
  private jellyOuterMesh: THREE.Mesh | null = null;
  private jellyMaterial: TransmissionMaterial | null = null;
  private jellyOuterMaterial: THREE.MeshPhysicalMaterial | null = null;
  private jellyScale: gsap.core.Timeline | null = null;
  private dragonRig: THREE.Group | null = null;
  private dragonMixer: THREE.AnimationMixer | null = null;
  private dragonAction: THREE.AnimationAction | null = null;
  private dragonFlightUpdate: ((p: number) => void) | null = null;

  private works: THREE.Object3D[] = [];
  private worksMeshes: THREE.Mesh[] = [];
  private worksMaterials: TransmissionMaterial[] = [];
  private decalMeshes: THREE.Mesh[] = [];
  private decalCanvases: (HTMLCanvasElement | null)[] = [];
  private decalTweens: gsap.core.Tween[] = [];
  private tickerCards: TickerCard[] = [];
  private fontsReadyForCards = false;
  private carouselLogos = new Map<string, HTMLImageElement>();
  private carouselLogosRequested = false;
  private hoveredWork: THREE.Object3D | null = null;
  private words: THREE.Object3D[] = [];
  private corridorGroup: THREE.Group | null = null;
  private corridorMeshes: THREE.Mesh[] = [];
  private corridorMaterials: TransmissionMaterial[] = [];
  private vortexGroup: THREE.Group | null = null;
  private sporePoints: THREE.Points | null = null;
  private sporeMat: THREE.PointsMaterial | null = null;
  private sporeUpdate: ((p: number) => void) | null = null;
  private gyroGroup: THREE.Group | null = null;
  private gyroUpdate: ((p: number) => void) | null = null;
  private extraDisposables: Array<{ dispose(): void }> = [];
  private footerLogo: THREE.Object3D | null = null;
  private footerLogoAnchor = new THREE.Vector3();
  private prevPointerWorld = new THREE.Vector3();
  private hasPrevPointerWorld = false;
  private footerBadge: THREE.Mesh | null = null;
  private footerStockSet: FooterSphereStockSet | null = null;
  private crystalTokenSet: CrystalTokenSet | null = null;
  private footerEnterFn: (() => void) | null = null;
  private footerLeaveFn: (() => void) | null = null;
  private lastScrollProgress = 0;

  private mixer: THREE.AnimationMixer | null = null;
  private clipActions: THREE.AnimationAction[] = [];
  private jellyAction: THREE.AnimationAction | null = null;

  private discard!: THREE.ShaderMaterial;
  private dracoLoader: DRACOLoader | null = null;
  private shardMaterial!: TransmissionMaterial;
  private worksMaterial!: TransmissionMaterial;
  private rtJelly!: THREE.WebGLRenderTarget;
  private rtJellyBack!: THREE.WebGLRenderTarget;
  private rtShard!: THREE.WebGLRenderTarget;
  private rtWorks!: THREE.WebGLRenderTarget;

  // camera rig
  private cameraPos = new THREE.Vector3(0, 0, 300);
  private anchorPos = new THREE.Vector3(0, 1.26, 20);
  private targetPos = new THREE.Vector3(0, 0, 0);
  private cameraAnchorNode: THREE.Object3D | null = null;
  private cameraTargetNode: THREE.Object3D | null = null;
  private swayX = 0;
  private swayY = 0;
  private swayXTo: ((v: number) => void) | null = null;
  private swayYTo: ((v: number) => void) | null = null;

  // state mirrors the original component flags
  private introStarted = false;
  private cameraArrived = false;
  private finished = false;
  private worksMode = false;
  private footerReady = false;
  private footerScrolled = false;
  private pointerOnBall = false;
  private attractStrength = 20;
  private holdActive = false;
  private destroyed = false;

  private contexts: gsap.Context[] = [];

  constructor(host: HTMLElement, callbacks: LabsSceneCallbacks = {}) {
    this.host = host;
    this.cb = callbacks;
    (this.world.solver as CANNON.GSSolver).iterations = 5;
    this.world.allowSleep = true;
  }

  async mount(): Promise<void> {
    this.renderer = new THREE.WebGLRenderer({
      powerPreference: "high-performance",
      antialias: true,
      stencil: false,
      depth: true,
      alpha: true,
    });
    const dpr = window.devicePixelRatio > 1 ? 1.5 : 1;
    this.renderer.setPixelRatio(window.devicePixelRatio === 1 && window.innerWidth > 2560 ? 0.5 : dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.setFocalLength(50);
    this.camera.position.copy(this.cameraPos);
    this.scene.add(this.camera);
    this.createBackdropGlyph();

    this.swayXTo = gsap.quickTo(this, "swayX", { duration: 0.4, ease: "power1.out" }) as unknown as (v: number) => void;
    this.swayYTo = gsap.quickTo(this, "swayY", { duration: 0.4, ease: "power1.out" }) as unknown as (v: number) => void;

    this.discard = new MeshDiscardMaterial() as unknown as THREE.ShaderMaterial;
    this.createRenderTargets();
    this.buildMaterials();

    window.addEventListener("click", this.onClick);
    window.addEventListener("resize", this.onResize, false);
    window.addEventListener("mousemove", this.onMouseMove, false);

    gsap.ticker.fps(60);
    gsap.ticker.add(this.tick);

    await this.loadAssets();
  }

  private createRenderTargets() {
    const make = (size: number) =>
      new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        colorSpace: THREE.SRGBColorSpace,
        type: THREE.HalfFloatType,
      });
    this.rtJelly = make(256);
    this.rtJellyBack = make(256);
    this.rtShard = make(1024);
    this.rtWorks = make(1024);
  }

  private buildMaterials() {
    this.jellyMaterial = new MeshTransmissionMaterial({ samples: 4 }) as unknown as TransmissionMaterial;
    this.jellyMaterial.anisotropy = 0.5;
    if (HERO_MODEL === "dragon") {
      // Rich translucent liquid-glass core: vivid linear jelColor + high-clarity IOR 1.72 refraction,
      // keeping DoubleSide so the dragon's single-sheet wing membranes render whole from both sides.
      this.jellyMaterial.anisotropicBlur = 0.09;
      this.jellyMaterial.chromaticAberration = 0.06;
      this.jellyMaterial.reflectivity = 0.08;
      this.jellyMaterial.ior = 1.72;
      this.jellyMaterial.roughness = 0;
      this.jellyMaterial.side = THREE.DoubleSide;
      this.jellyMaterial.color = new THREE.Color(this.colors.jelColor);
    } else {
      this.jellyMaterial.reflectivity = 0.04;
      this.jellyMaterial.color = new THREE.Color(this.colors.jelColor).convertLinearToSRGB();
    }
    this.jellyMaterial.buffer = this.rtJelly.texture;

    this.shardMaterial = new MeshTransmissionMaterial({
      roughness: 0.001,
      chromaticAberration: 0,
      samples: 4,
    }) as unknown as TransmissionMaterial;
    this.shardMaterial.reflectivity = 0.25;
    this.shardMaterial.chromaticAberration = 0.01;
    this.shardMaterial.anisotropy = 0.16;
    this.shardMaterial.anisotropicBlur = 0;
    this.shardMaterial.attenuationDistance = 2;
    this.shardMaterial.thickness = 1.3;
    this.shardMaterial.buffer = this.rtShard.texture;

    this.worksMaterial = this.createWorksMaterial();
  }

  /** Each work's glass gets its own material instance, mirroring `I.clone()`. */
  private createWorksMaterial() {
    const material = new MeshTransmissionMaterial({
      roughness: 0.5,
      chromaticAberration: 0,
      samples: 4,
    }) as unknown as TransmissionMaterial;
    material.reflectivity = 0.01;
    material.chromaticAberration = 0.02;
    material.anisotropy = 0.16;
    material.anisotropicBlur = 15;
    material.attenuationDistance = 2;
    material.side = THREE.DoubleSide;
    material.temporalDistortion = 0.3;
    material.thickness = 0.08;
    material.buffer = this.rtWorks.texture;
    // Gentle always-on refraction so the glass reads as glass before hover too
    // (the original only raised distortion on hover, which read as "flat").
    material.uniforms.distortion.value = 6;
    return material;
  }

  /** GLTFLoader wired to the shared Draco decoder. */
  private createGltfLoader() {
    const loader = new GLTFLoader();
    if (this.dracoLoader) loader.setDRACOLoader(this.dracoLoader);
    return loader;
  }

  private async loadAssets() {
    // The footer sphere GLB is Draco-compressed, mirroring the original's
    // `DRACOLoader().setDecoderPath("/models/")` setup.
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(ASSET.draco);
    const gltfLoader = this.createGltfLoader();
    const textureLoader = new THREE.TextureLoader();

    // Everything downloads at once; the percentage follows the bytes that arrived,
    // so the bar keeps moving while the large scene file is still on its way.
    const loaded = new Map<string, number>();
    const total = Object.values(WEIGHT).reduce((sum, size) => sum + size, 0);
    let shown = 0;
    const report = () => {
      let done = 0;
      for (const bytes of loaded.values()) done += bytes;
      const value = Math.min(97, Math.floor((done / total) * 97));
      if (value > shown) {
        shown = value;
        this.emitProgress(value);
      }
    };
    const fetchAsset = <T>(
      url: string,
      loader: { loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<T> },
    ): Promise<T> =>
      loader
        .loadAsync(url, (event) => {
          loaded.set(url, Math.min(event.loaded, WEIGHT[url] ?? 0));
          report();
        })
        .then((asset) => {
          loaded.set(url, WEIGHT[url] ?? 0);
          report();
          return asset;
        });

    const [hdr, font, main, half, seg, sphereMap, pattern, white, dragonHero, crystalTokens] = await Promise.all([
      fetchAsset(ASSET.hdr, new RGBELoader()),
      fetchAsset(ASSET.font, new FontLoader()),
      fetchAsset(ASSET.scene, gltfLoader),
      fetchAsset(ASSET.half, gltfLoader),
      fetchAsset(ASSET.seg, gltfLoader),
      fetchAsset(ASSET.sphereMap, textureLoader),
      fetchAsset(ASSET.pattern, textureLoader),
      fetchAsset(ASSET.white, textureLoader),
      HERO_MODEL === "dragon" ? fetchAsset(ASSET.dragonHero, gltfLoader) : Promise.resolve<GLTF | null>(null),
      buildCrystalTokenSet(STOCK_TOKENS.map((token) => token.ticker)),
    ]);
    if (this.destroyed) {
      crystalTokens.dispose();
      return;
    }
    this.crystalTokenSet = crystalTokens;
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.environment = hdr;
    this.createText(font);
    await this.loadMainScene(gltfLoader, main, font, dragonHero);
    if (this.destroyed) return;
    await this.loadShardSetup(half, seg);
    if (this.destroyed) return;
    this.createBackgroundSphere(sphereMap, pattern, white);
    // Warm up GPU shaders cleanly before signalling 100% READY so clicking START
    // plays the cloudy portal orb (z = 200, bgSphere = 0.3 -> 1) zoom-in with zero stall.
    this.cameraPos.set(0, 0, 200);
    this.camera.position.copy(this.cameraPos);
    this.updateCamera();
    if (this.bgSphere) this.bgSphere.scale.set(0.3, 0.3, 0.3);
    if (this.corridorGroup) this.corridorGroup.visible = true;
    if (this.gyroGroup) this.gyroGroup.visible = true;
    if (this.footerLogo) this.footerLogo.visible = true;
    this.renderer.compile(this.scene, this.camera);
    if (this.corridorGroup) this.corridorGroup.visible = false;
    if (this.gyroGroup) this.gyroGroup.visible = false;
    if (this.footerLogo) this.footerLogo.visible = false;
    if (this.jellyInnerMesh) this.renderJellyPass();
    this.renderShardPass();
    this.renderer.render(this.scene, this.camera);
    this.emitProgress(100);
    this.cb.onReady?.();
  }

  private createText(font: Font) {
    const material = new THREE.MeshBasicMaterial({
      color: 0,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    const shapes = font.generateShapes(TEXT, 3.2);
    const geometry = new THREE.ShapeGeometry(shapes);
    geometry.computeBoundingBox();
    const width = geometry.boundingBox!.max.x - geometry.boundingBox!.min.x;
    geometry.translate(-0.5 * width, 0, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(-0.1, -1.5, -5);
    this.scene.add(mesh);
    this.textMesh = mesh;

    const ctx = gsap.context(() => {
      gsap.to(mesh.position, {
        y: 0,
        x: -15,
        ease: "power2.inOut",
        scrollTrigger: {
          trigger: "body",
          start: "top top",
          end: "top+=900 top",
          scrub: true,
          onLeave: () => {
            mesh.visible = false;
          },
          onEnterBack: () => {
            mesh.visible = true;
          },
        },
      });
    });
    this.contexts.push(ctx);
  }

  private async loadMainScene(loader: GLTFLoader, gltf: GLTF, font: Font, dragonHero: GLTF | null) {
    const root = gltf.scene;
    this.gltfScene = root;

    const cameraAnchor = root.children[7];
    const cameraTarget = root.children[0];
    this.cameraAnchorNode = cameraAnchor;
    this.cameraTargetNode = cameraTarget;
    this.anchorPos.copy(cameraAnchor.position);
    this.targetPos.copy(cameraTarget.position);
    this.cameraPos.set(0, 0, 200);

    const jellyAnchor = root.children[4];
    const jelly = jellyAnchor.children[0];

    if (HERO_MODEL === "dragon" && dragonHero) {
      // Hide stock jellyfish (kept intact in Scene14.glb for instant HERO_MODEL rollback)
      // and mount the animated flying dragon inside Jellyfish_Empty.
      jelly.visible = false;
      this.setupDragonHero(jellyAnchor, dragonHero);
    } else {
      jelly.scale.set(3.4, 3.4, 3.4);
      this.jellyScale = gsap.timeline({ paused: true });
      this.jellyScale.fromTo(
        jelly.scale,
        { x: 3.4, y: 3.4, z: 3.4 },
        { x: 6.185419082641602, y: 6.185419082641602, z: 6.185419082641602, ease: "none" },
      );
      const inner = jelly.children[0] as THREE.Mesh;
      inner.material = this.jellyMaterial!;
      this.jellyInnerMesh = inner;
      const outer = jelly.children[1] as THREE.Mesh;
      const outerMaterial = outer.material as THREE.MeshPhysicalMaterial;
      outerMaterial.color = new THREE.Color(this.colors.jelColor2).convertLinearToSRGB();
      this.jellyOuterMaterial = outerMaterial;
    }

    this.scene.add(root);

    if (gltf.animations.length) {
      this.mixer = new THREE.AnimationMixer(root);
      for (let i = 0; i < gltf.animations.length; i++) {
        if (i === 2) continue;
        const action = this.mixer.clipAction(gltf.animations[i]);
        this.clipActions.push(action);
        action.reset().play();
        action.paused = true;
      }
      if (HERO_MODEL === "jellyfish") {
        this.jellyAction = this.mixer.clipAction(gltf.animations[2]);
        this.jellyAction.reset().play();
        this.jellyAction.paused = false;
      } else {
        this.jellyAction = null;
      }
    }

    const worksGroup = root.children[1];
    const baseWorksY = worksGroup.position.y;
    const stepLocalY = 40_000;
    const extraSpanWorld = Math.max(0, (Math.max(worksGroup.children.length, STOCK_TOKENS.length) - 4 + 1.2) * (stepLocalY * 0.0001));

    const scrollCtx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: "body",
        start: "top top",
        end: "top+=12300 bottom",
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;
          this.lastScrollProgress = p;
          // Unified progress choreography:
          // 0.000..0.335 -> 360 orbit across SET PRICE / AI HAGGLES / SEAL LIMIT / YOU SIGN (t: 0 -> 10.0)
          // 0.335..0.535 -> post-YOU SIGN product story while crystal vortex opens & spores bloom (t: 10.0 -> 12.5)
          // 0.535..0.700 -> ascent & crystal prism corridor (t: 12.5 -> 16.5)
          // 0.700..0.900 -> descend all 11 Stock Token rings around the full-sized jellyfish (t: 16.5 -> 18.3)
          // 0.900..1.000 -> exit rings, gyroscope & ascend to 3D logo + stock spheres (t: 18.3 -> 25.0)
          let time: number;
          if (p < 0.335) {
            time = (p / 0.335) * 10.0;
          } else if (p < 0.535) {
            time = 10.0 + ((p - 0.335) / 0.2) * 2.5;
          } else if (p < 0.7) {
            time = 12.5 + ((p - 0.535) / 0.165) * 4.0;
          } else if (p < 0.9) {
            time = 16.5 + ((p - 0.7) / 0.2) * 1.8;
          } else {
            time = 18.3 + ((p - 0.9) / 0.1) * 6.7;
          }

          if (extraSpanWorld > 0) {
            const worksAlpha = p <= 0.7 ? 0 : p >= 0.9 ? 1 : (p - 0.7) / 0.2;
            worksGroup.position.y = baseWorksY - worksAlpha * extraSpanWorld;
          }

          if (this.vortexGroup) {
            this.vortexGroup.visible = this.worksMode && p < 0.545;
            const openT = p <= 0.335 ? 0 : Math.min(1, (p - 0.335) / 0.21);
            const easeOpen = openT * openT;
            this.vortexGroup.rotation.y = p * Math.PI * 1.4 + easeOpen * Math.PI * 1.05;
            this.vortexGroup.scale.setScalar(1 + easeOpen * 0.78);
            this.vortexGroup.position.y = openT * 2.3;
          }
          if (this.corridorGroup) {
            this.corridorGroup.visible = this.worksMode && p >= 0.48 && p <= 0.72;
          }
          if (this.cameraArrived) {
            const showWorks = !this.worksMode || p <= 0.935;
            if (this.works[0] && this.works[0].visible !== showWorks) {
              for (const work of this.works) work.visible = showWorks;
            }
          }
          this.dragonFlightUpdate?.(p);
          this.sporeUpdate?.(p);
          this.gyroUpdate?.(p);

          if (this.backdropGlyph && this.backdropGlyphMat) {
            const visible = this.worksMode && p < 0.935;
            this.backdropGlyph.visible = visible;
            if (visible) {
              const fadeOut = p <= 0.88 ? 1 : THREE.MathUtils.clamp((0.935 - p) / 0.055, 0, 1);
              this.backdropGlyphMat.opacity = 0.055 * fadeOut;
            }
          }
          if (this.footerReady) {
            if (p >= 0.935 && !this.footerScrolled) this.footerEnterFn?.();
            else if (p < 0.935 && this.footerScrolled) this.footerLeaveFn?.();
          }

          for (const action of this.clipActions) action.time = time;
          this.mixer?.update(0);
          this.cb.onScrollProgress?.(p);
        },
      });
    });
    this.contexts.push(scrollCtx);

    // colour choreography across the first four screens
    const colorProxy = { t: 0 };
    const colorCtx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.fromTo(
        colorProxy,
        { t: 0 },
        {
          t: 1,
          scrollTrigger: {
            trigger: "body",
            start: "top top",
            end: "top+=1000 top",
            scrub: true,
            onUpdate: (self) => this.setScrollColors(
              this.colors.jelColor,
              "#baf6fc",
              this.colors.jelColor2,
              "#0061ff",
              self.progress,
            ),
          },
        },
      )
        .fromTo(
          colorProxy,
          { t: 0 },
          {
            t: 1,
            scrollTrigger: {
              trigger: "body",
              start: "top+=2000 top",
              end: "top+=3000 top",
              scrub: true,
              onUpdate: (self) => this.setScrollColors(
                "#baf6fc",
                "#fffc41",
                "#0061ff",
                "#fffc41",
                self.progress,
              ),
            },
          },
        )
        .fromTo(
          colorProxy,
          { t: 0 },
          {
            t: 1,
            scrollTrigger: {
              trigger: "body",
              start: "top+=3000 top",
              end: "top+=3900 top",
              scrub: true,
              onUpdate: (self) => this.setScrollColors(
                "#fffc41",
                "#78f0ff",
                "#fffc41",
                "#4f8dff",
                self.progress,
              ),
            },
          },
        )
        .fromTo(
          colorProxy,
          { t: 0 },
          {
            t: 1,
            scrollTrigger: {
              trigger: "body",
              start: "top+=4200 top",
              end: "top+=5800 top",
              scrub: true,
              onUpdate: (self) => this.setScrollColors(
                "#78f0ff",
                this.colors.jelColor,
                "#4f8dff",
                this.colors.jelColor2,
                self.progress,
              ),
            },
          },
        );
    });
    this.contexts.push(colorCtx);

    // Scene14.glb ships 4 glass work rings; expand to every Stock Token while keeping
    // Noomo's exact 4.0-unit spacing and elevator-scrolling the group inside scrollCtx (62%..88%).
    const templateWork = worksGroup.children[0];
    const targetWorks = Math.max(worksGroup.children.length, STOCK_TOKENS.length);
    while (templateWork && worksGroup.children.length < targetWorks) {
      const clone = templateWork.clone(true);
      const decalMesh = clone.children[1] as THREE.Mesh | undefined;
      if (decalMesh?.material instanceof THREE.Material) {
        decalMesh.material = decalMesh.material.clone();
      }
      worksGroup.add(clone);
    }

    const baseLocalY = -20_645;

    worksGroup.children.forEach((work, index) => {
      work.position.set(291.04, baseLocalY + index * stepLocalY, -10_180);
      this.works.push(work);
      setTimeout(() => {
        work.visible = false;
      }, 500);
      const glass = work.children[0] as THREE.Mesh;
      const material = this.createWorksMaterial();
      glass.material = material;
      this.worksMeshes.push(glass);
      this.worksMaterials.push(material);
      const decal = work.children[1] as THREE.Mesh;
      const decalMaterial = decal.material as THREE.MeshBasicMaterial;
      decalMaterial.transparent = true;
      // Mirror Noomo's DoubleSide decal so the back wall refracts softly through the frosted cylinder.
      decalMaterial.side = THREE.DoubleSide;
      this.decalMeshes.push(decal);
      // The original scrolled the artwork's UVs on a 120 s loop. Live market
      // cards must stay readable, so the decal is repainted instead.
    });
    this.paintTickers();
    void document.fonts.ready.then(() => {
      this.fontsReadyForCards = true;
      this.paintTickers();
    });

    for (const word of root.children[5].children) {
      this.retitle(word as THREE.Mesh, font);
      this.words.push(word);
      word.visible = false;
      (word as THREE.Mesh).material = new THREE.MeshBasicMaterial({
        wireframe: false,
        color: 0,
        side: THREE.DoubleSide,
      });
    }

    this.footerLogo = root.children[8];
    this.footerLogoAnchor.set(
      this.footerLogo.position.x - 0.3,
      this.footerLogo.position.y,
      this.footerLogo.position.z - 1,
    );
    const footerMesh = this.footerLogo as THREE.Mesh;
    if (footerMesh.geometry) {
      const replacement = this.buildFooterLogoGeometry(footerMesh.geometry);
      footerMesh.geometry.dispose();
      footerMesh.geometry = replacement;
    }
    footerMesh.material = new THREE.MeshStandardMaterial({
      color: 0xc0c0c0,
      roughness: 0.1,
      metalness: 1,
    });
    this.footerLogo.visible = false;

    root.children[6].scale.set(
      root.children[6].scale.x * 1.2,
      root.children[6].scale.y * 1.2,
      root.children[6].scale.z * 1.2,
    );

    this.buildCorridorScene(font);
    this.buildVortexScene();
    this.buildSporeFieldScene();
    this.buildGyroscopeScene(font);
  }

  /**
   * Pure 3D scroll-driven interlude (during upward ascent): frosted hexagonal crystal monoliths
   * flanking giant Druk 3D words (`OFF-BOOK AI` / `ZERO LEAK`) along the camera's ascent before
   * entering the 11 Stock Token glass rings.
   */
  private buildCorridorScene(font: Font) {
    const group = new THREE.Group();
    group.visible = false;
    this.corridorGroup = group;
    this.scene.add(group);

    // 1. Giant Druk 3D words centered behind the ascending jellyfish between bottom-text-4 and rings.
    const specs: Array<{ text: string; y: number; z: number; size: number; fromX: number; toX: number; s: number; e: number }> = [
      { text: "OFF-BOOK AI", y: 5.4, z: -3.2, size: 2.0, fromX: -1.4, toX: 1.5, s: 5800, e: 6950 },
      { text: "ZERO LEAK", y: 12.6, z: -3.6, size: 2.1, fromX: 1.4, toX: -1.4, s: 6700, e: 7850 },
    ];
    const wordMaterial = new THREE.MeshBasicMaterial({
      color: 0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });

    const ctx = gsap.context(() => {
      for (const spec of specs) {
        const shapes = font.generateShapes(spec.text, spec.size);
        const geo = new THREE.ShapeGeometry(shapes);
        geo.computeBoundingBox();
        const box = geo.boundingBox!;
        const cx = (box.max.x + box.min.x) * 0.5;
        const cy = (box.max.y + box.min.y) * 0.5;
        geo.translate(-cx, -cy, 0);

        const mat = wordMaterial.clone();
        const wordMesh = new THREE.Mesh(geo, mat);
        wordMesh.position.set(spec.fromX, spec.y, spec.z);
        group.add(wordMesh);

        gsap.to(wordMesh.position, {
          x: spec.toX,
          y: spec.y + 0.9,
          ease: "none",
          scrollTrigger: { trigger: "body", start: `top+=${spec.s} top`, end: `top+=${spec.e} top`, scrub: true },
        });
        gsap.to(mat, {
          opacity: 1,
          ease: "power1.out",
          scrollTrigger: { trigger: "body", start: `top+=${spec.s} top`, end: `top+=${spec.s + 420} top`, scrub: true },
        });
        gsap.fromTo(
          mat,
          { opacity: 1 },
          {
            opacity: 0,
            immediateRender: false,
            ease: "power1.in",
            scrollTrigger: { trigger: "body", start: `top+=${spec.e - 420} top`, end: `top+=${spec.e} top`, scrub: true },
          },
        );
      }

      // 2. Frosted crystal glass monoliths flanking both edges of the camera corridor.
      const prismSpecs = [
        { pos: [-4.2, 6.4, 0.8], size: [0.58, 0.78, 5.2], rot: [0.18, 0.4, -0.22], spin: 1.15 },
        { pos: [4.1, 7.4, -0.4], size: [0.72, 0.54, 5.6], rot: [-0.15, -0.5, 0.24], spin: -1.2 },
        { pos: [-4.5, 10.6, -1.2], size: [0.76, 0.56, 6.2], rot: [0.24, 0.9, 0.16], spin: -0.95 },
        { pos: [4.3, 11.8, 1.1], size: [0.55, 0.75, 5.6], rot: [-0.22, 0.3, -0.22], spin: 1.05 },
        { pos: [-4.2, 15.2, 0.2], size: [0.68, 0.54, 5.4], rot: [0.14, -0.7, -0.18], spin: 1.15 },
        { pos: [4.2, 16.2, -1.0], size: [0.74, 0.6, 5.8], rot: [-0.2, 0.8, 0.18], spin: -1.1 },
      ] as const;

      for (const spec of prismSpecs) {
        const geo = new THREE.CylinderGeometry(spec.size[0], spec.size[1], spec.size[2], 6);
        const mat = this.createSceneGlassMaterial(0.22, 0.5, 7);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
        mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
        group.add(mesh);
        this.corridorMeshes.push(mesh);
        this.corridorMaterials.push(mat);

        gsap.to(mesh.rotation, {
          y: spec.rot[1] + spec.spin,
          z: spec.rot[2] * -0.5,
          ease: "none",
          scrollTrigger: { trigger: "body", start: "top+=5750 top", end: "top+=8150 top", scrub: true },
        });
        gsap.to(mesh.position, {
          x: spec.pos[0] * 1.14,
          y: spec.pos[1] - 0.6,
          ease: "none",
          scrollTrigger: { trigger: "body", start: "top+=5750 top", end: "top+=8150 top", scrub: true },
        });
      }
    });
    this.contexts.push(ctx);
  }

  /** Shared crystal transmission material for auxiliary scroll-driven 3D scenes. */
  private createSceneGlassMaterial(
    roughness: number,
    thickness: number,
    distortion: number,
    anisotropicBlur = 6,
    temporalDistortion = 0.25,
  ) {
    const mat = new MeshTransmissionMaterial({
      roughness,
      chromaticAberration: 0.04,
      samples: 4,
    }) as unknown as TransmissionMaterial;
    mat.reflectivity = 0.08;
    mat.anisotropy = 0.25;
    mat.anisotropicBlur = anisotropicBlur;
    mat.attenuationDistance = 2.4;
    mat.thickness = thickness;
    mat.temporalDistortion = temporalDistortion;
    mat.buffer = this.rtWorks.texture;
    mat.uniforms.distortion.value = distortion;
    return mat;
  }

  /** Helper returning a centered 2D Druk word geometry. */
  private createWordShapeGeometry(font: Font, label: string, size: number) {
    const geo = new THREE.ShapeGeometry(font.generateShapes(label, size));
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    geo.translate(-(box.max.x + box.min.x) * 0.5, -(box.max.y + box.min.y) * 0.5, 0);
    return geo;
  }

  /**
   * 15%..38% scroll scene: 14 crystal octahedral facets spiraling at radius 8.5..11.5 around
   * the jellyfish, each holding one 3D stock token logo inside.
   */
  private buildVortexScene() {
    const group = new THREE.Group();
    group.visible = false;
    this.vortexGroup = group;
    this.scene.add(group);

    const shardGeo = new THREE.OctahedronGeometry(0.55, 0);
    const total = 14;
    const ctx = gsap.context(() => {
      for (let i = 0; i < total; i++) {
        const angle = (i / total) * Math.PI * 2;
        const radius = 8.4 + (i % 3) * 1.4;
        const y = -3.2 + (i % 5) * 1.6;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const slot = new THREE.Group();
        slot.position.set(x, y, z);
        group.add(slot);

        const mat = this.createSceneGlassMaterial(0.09, 0.36, 3.0, 1.8, 0.12);
        const sx = 0.8 + (i % 3) * 0.35;
        const sy = 1.5 + (i % 2) * 0.7;
        const sz = 0.7 + (i % 3) * 0.25;
        const mesh = new THREE.Mesh(shardGeo, mat);
        mesh.scale.set(sx, sy, sz);
        mesh.rotation.set(angle * 0.6, angle, (i % 2 === 0 ? 1 : -1) * 0.45);
        slot.add(mesh);
        this.corridorMeshes.push(mesh);
        this.corridorMaterials.push(mat);

        const ticker = STOCK_TOKENS[i % STOCK_TOKENS.length]!.ticker.toUpperCase();
        const template = this.crystalTokenSet?.templates.get(ticker);
        if (template) {
          const yaw = Math.atan2(x, z);
          // Inscribed sphere radius of the scaled octahedron so corners never poke outside any facet.
          const rInscribed = 0.55 / Math.hypot(1 / sx, 1 / sy, 1 / sz);
          const safeScale = (rInscribed * 0.86) / 0.72;
          const emblem = template.clone();
          emblem.scale.setScalar(safeScale);
          emblem.rotation.set(0, yaw - 0.45, 0);
          slot.add(emblem);
          gsap.to(emblem.rotation, {
            y: yaw + 0.45,
            duration: 5 + (i % 4) * 0.8,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
          });
        }

        gsap.to(mesh.rotation, {
          x: mesh.rotation.x + Math.PI * 0.65,
          z: mesh.rotation.z - Math.PI * 0.5,
          duration: 10 + (i % 4) * 2,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
      }
    });
    this.contexts.push(ctx);
  }

  /**
   * 31%..50% post-YOU SIGN ambient bioluminescent bokeh dust rising gently as the crystal
   * vortex opens around the jellyfish before the upward ascent begins.
   */
  private buildSporeFieldScene() {
    const sprite = document.createElement("canvas");
    sprite.width = 64;
    sprite.height = 64;
    const ctx = sprite.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.28, "rgba(210, 240, 255, 0.72)");
      grad.addColorStop(0.65, "rgba(180, 215, 255, 0.16)");
      grad.addColorStop(1, "rgba(180, 215, 255, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(sprite);
    tex.colorSpace = THREE.SRGBColorSpace;

    const count = 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const radius = 2.1 + ((i * 37) % 100) / 100 * 5.8;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -3.4 + ((i * 53) % 100) / 100 * 8.2;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.24,
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xe6f6ff,
    });
    const points = new THREE.Points(geo, mat);
    points.visible = false;
    this.scene.add(points);
    this.sporePoints = points;
    this.sporeMat = mat;
    this.extraDisposables.push(geo, mat, tex);

    this.sporeUpdate = (p: number) => {
      const visible = this.worksMode && p >= 0.335 && p <= 0.55;
      points.visible = visible;
      if (!visible) return;
      const t = THREE.MathUtils.clamp((p - 0.335) / 0.215, 0, 1);
      const fade = THREE.MathUtils.clamp(t / 0.22, 0, 1) * THREE.MathUtils.clamp((1 - t) / 0.22, 0, 1);
      mat.opacity = fade * 0.65;
      points.position.y = (t - 0.5) * 1.8;
    };
  }

  /**
   * 88.0%..97.6% climax between the 11th ring (ANT) and the 3D chrome sphere finale:
   * two cross-tilted crystal rings (BID & ASK) rotate into alignment and merge around MATCHED.
   */
  private buildGyroscopeScene(font: Font) {
    const group = new THREE.Group();
    group.position.set(0, 41.2, -0.6);
    group.visible = false;
    this.gyroGroup = group;
    this.scene.add(group);

    const outerRingMat = this.createSceneGlassMaterial(0.18, 0.42, 8);
    const innerRingMat = this.createSceneGlassMaterial(0.18, 0.42, 8);
    outerRingMat.transparent = true;
    innerRingMat.transparent = true;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.16, 14, 64), outerRingMat);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.14, 14, 64), innerRingMat);
    group.add(outerRing, innerRing);
    this.corridorMeshes.push(outerRing, innerRing);
    this.corridorMaterials.push(outerRingMat, innerRingMat);

    const labelMatBase = new THREE.MeshBasicMaterial({
      color: 0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const bidMat = labelMatBase.clone();
    const askMat = labelMatBase.clone();
    const matchMat = labelMatBase.clone();

    const bidWord = new THREE.Mesh(this.createWordShapeGeometry(font, "BID", 1.15), bidMat);
    bidWord.position.set(-4.9, 1.3, 0);
    const askWord = new THREE.Mesh(this.createWordShapeGeometry(font, "ASK", 1.15), askMat);
    askWord.position.set(4.9, -1.3, 0);
    const matchWord = new THREE.Mesh(this.createWordShapeGeometry(font, "MATCHED", 1.65), matchMat);
    matchWord.position.set(0, 0, -0.6);
    group.add(bidWord, askWord, matchWord);

    this.gyroUpdate = (p: number) => {
      const visible = this.worksMode && p >= 0.885 && p <= 0.978;
      group.visible = visible;
      if (!visible) return;

      // 0..1 convergence across 0.892..0.928, then soft glass fade + expansion off-frame across 0.932..0.976.
      const conv = THREE.MathUtils.clamp((p - 0.892) / 0.036, 0, 1);
      const easeConv = conv * conv * (3 - 2 * conv);
      const exitT = THREE.MathUtils.clamp((p - 0.932) / 0.044, 0, 1);
      const easeExit = exitT * exitT * (3 - 2 * exitT);

      const tilt = (1 - easeConv) * 0.72;
      outerRing.rotation.set(0.32 + tilt, (1 - easeConv) * -0.55, (1 - easeConv) * 0.42 + p * 2.2);
      innerRing.rotation.set(0.32 - tilt, (1 - easeConv) * 0.55, (1 - easeConv) * -0.42 - p * 2.2);

      group.scale.setScalar(1 + easeExit * 2.1);
      group.position.set(0, 41.2 - easeExit * 4.5, -0.6);

      bidWord.position.set(-4.8 + easeConv * 2.4, 1.2 - easeConv * 1.2, 0.2);
      askWord.position.set(4.8 - easeConv * 2.4, -1.2 + easeConv * 1.2, 0.2);

      const enterFade = THREE.MathUtils.clamp((p - 0.885) / 0.015, 0, 1);
      const ringAlpha = enterFade * (1 - easeExit);
      outerRingMat.opacity = ringAlpha;
      innerRingMat.opacity = ringAlpha;
      outerRingMat.roughness = 0.18 + easeExit * 0.45;
      innerRingMat.roughness = 0.18 + easeExit * 0.45;

      const textExitFade = Math.max(0, 1 - exitT * 2.4);
      const bidAskOpacity = enterFade * Math.max(0, 1 - easeConv * 1.45) * textExitFade;
      bidMat.opacity = bidAskOpacity;
      askMat.opacity = bidAskOpacity;
      matchMat.opacity = THREE.MathUtils.clamp((easeConv - 0.35) / 0.65, 0, 1) * textExitFade;
    };
  }

  /** Extrudes the shared `taojia` SVG paths into a beveled 3D mesh fitted to the footer slot. */
  private buildFooterLogoGeometry(original: THREE.BufferGeometry): THREE.BufferGeometry {
    original.computeBoundingBox();
    const origBox = original.boundingBox!;
    const origSize = origBox.getSize(new THREE.Vector3());
    const origCentre = origBox.getCenter(new THREE.Vector3());

    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${TAOJIA_LOCKUP_VIEWBOX}">${TAOJIA_WORDMARK_PATHS.map(
      (g) =>
        `<path fill="#000" fill-rule="${g.fillRule ?? "nonzero"}"${g.transform ? ` transform="${g.transform}"` : ""} d="${g.d}"/>`,
    ).join("")}</svg>`;
    const parsed = new SVGLoader().parse(svgMarkup);
    const shapes = parsed.paths.flatMap((path) => path.toShapes());
    const extruded = shapes.map(
      (shape) =>
        new THREE.ExtrudeGeometry(shape, {
          depth: 18,
          bevelEnabled: true,
          bevelThickness: 2.2,
          bevelSize: 1.4,
          bevelSegments: 2,
        }),
    );
    const logoGeo = mergeGeometries(extruded, false) ?? new THREE.BoxGeometry(1, 1, 1);
    for (const geo of extruded) geo.dispose();

    logoGeo.computeBoundingBox();
    const drawnSize = logoGeo.boundingBox!.getSize(new THREE.Vector3());
    const drawnCentre = logoGeo.boundingBox!.getCenter(new THREE.Vector3());
    const scale = Math.min(origSize.x / Math.max(1e-4, drawnSize.x), origSize.y / Math.max(1e-4, drawnSize.y));
    logoGeo.translate(-drawnCentre.x, -drawnCentre.y, -drawnCentre.z);
    logoGeo.scale(scale, scale, origSize.z / Math.max(1e-4, drawnSize.z));
    // Rigid 180-deg Z rotation flips SVG Y-down -> Y-up and counters Node 461's
    // 180-deg Y rotation so `taojia` reads upright left-to-right with outward normals.
    logoGeo.rotateZ(Math.PI);
    logoGeo.translate(origCentre.x, origCentre.y, origCentre.z);
    return logoGeo;
  }

  /**
   * The model ships its own scroll words. Swap each for ours, drawn in the same
   * face and fitted into the original box so the camera choreography still frames it.
   */
  private retitle(mesh: THREE.Mesh, font: Font) {
    const entry = STORY_WORDS.find(([prefix]) => mesh.name.toUpperCase().startsWith(prefix));
    if (!entry || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    const original = mesh.geometry.boundingBox!;
    const size = original.getSize(new THREE.Vector3());
    const centre = original.getCenter(new THREE.Vector3());
    const geometry = new THREE.ShapeGeometry(font.generateShapes(entry[1], 100));
    geometry.computeBoundingBox();
    const drawn = geometry.boundingBox!.getSize(new THREE.Vector3());
    const middle = geometry.boundingBox!.getCenter(new THREE.Vector3());
    // Portrait screens see a narrow slice of the stage, so the words shrink to stay whole.
    const narrow = window.innerWidth < window.innerHeight ? 0.62 : 1;
    const scale = Math.min(size.y / drawn.y, (size.x * 1.1) / drawn.x) * narrow;
    geometry.translate(-middle.x, -middle.y, 0);
    geometry.scale(scale, scale, 1);
    geometry.translate(centre.x, centre.y, centre.z);
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  }

  private setupDragonHero(jellyAnchor: THREE.Object3D, dragonHero: GLTF) {
    const dragonRig = new THREE.Group();
    dragonRig.rotation.order = "YXZ";
    dragonRig.position.set(0, 0.12, 0);
    dragonRig.scale.setScalar(0.78);
    const dragonRoot = dragonHero.scene;
    jellyAnchor.add(dragonRig);
    this.dragonRig = dragonRig;

    // Outer jelly coat: rich saturated jelColor2 + dark plum creases/spots (`outerMap`) +
    // cool violet-blue ridge emissive glow (never white washout), plus full neck/belly normal relief.
    const outerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.colors.jelColor2),
      emissive: new THREE.Color("#2b6cff"),
      emissiveIntensity: 0.18,
      roughness: 0.32,
      metalness: 0.04,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.jellyOuterMaterial = outerMat as unknown as THREE.MeshPhysicalMaterial;
    this.extraDisposables.push(outerMat);

    let dragonSkinned: THREE.SkinnedMesh | null = null;
    dragonRoot.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) {
        child.frustumCulled = false;
        dragonSkinned = child;
        const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
        if (origMat instanceof THREE.MeshStandardMaterial) {
          const maps = buildJellyDragonMaps(origMat.map, origMat.aoMap);
          if (maps) {
            outerMat.map = maps.outerMap;
            outerMat.emissiveMap = maps.emissiveMap;
            this.extraDisposables.push(maps.outerMap, maps.emissiveMap);
          }
          if (origMat.normalMap) {
            if (this.jellyMaterial) {
              this.jellyMaterial.normalMap = origMat.normalMap;
              this.jellyMaterial.normalScale.set(0.18, 0.18);
            }
            outerMat.normalMap = origMat.normalMap;
            outerMat.normalScale.set(0.58, 0.58);
            this.extraDisposables.push(origMat.normalMap);
          }
          if (origMat.aoMap) {
            outerMat.aoMap = origMat.aoMap;
            outerMat.aoMapIntensity = 0.65;
            this.extraDisposables.push(origMat.aoMap);
          }
          if (this.jellyMaterial) this.jellyMaterial.needsUpdate = true;
          outerMat.needsUpdate = true;
          origMat.map?.dispose();
          origMat.roughnessMap?.dispose();
          origMat.metalnessMap?.dispose();
          origMat.dispose();
        }
        child.material = this.jellyMaterial!;
        this.jellyInnerMesh = child;
        this.extraDisposables.push(child.geometry);
      }
    });

    if (dragonSkinned) {
      const inner = dragonSkinned as THREE.SkinnedMesh;
      const outer = new THREE.SkinnedMesh(inner.geometry, outerMat);
      outer.name = "Dragon_skin_out";
      outer.frustumCulled = false;
      outer.renderOrder = 1;
      outer.bind(inner.skeleton, inner.bindMatrix);
      inner.parent?.add(outer);
      this.jellyOuterMesh = outer;
    }

    if (dragonHero.animations.length > 0) {
      this.dragonMixer = new THREE.AnimationMixer(dragonRoot);
      const action = this.dragonMixer.clipAction(dragonHero.animations[0]);
      action.timeScale = 0.88;
      action.play();
      this.dragonAction = action;
      this.dragonMixer.update(0.25);
    }

    // Center dragonRoot on the animated pelvis/spine mass in unparented space before attaching
    // to dragonRig so jellyAnchor's 1.3x scale never skews the vertical hero framing.
    dragonRoot.updateMatrixWorld(true);
    const pelvisBone =
      dragonRoot.getObjectByName("pelvis5_5") ??
      dragonRoot.getObjectByName("spine_0510_10") ??
      dragonRoot.getObjectByName("pelvis.5_5");
    if (pelvisBone) {
      const p = new THREE.Vector3();
      pelvisBone.getWorldPosition(p);
      dragonRoot.position.set(-p.x, -p.y - 0.06, -p.z + 0.48);
    } else {
      dragonRoot.position.set(0, -3.12, 0.48);
    }
    dragonRig.add(dragonRoot);

    const dragonScaleState = { hold: 0 };
    let dragonBaseScale = 1.68;
    const applyDragonScale = () => {
      const s = THREE.MathUtils.lerp(0.78, dragonBaseScale, dragonScaleState.hold);
      dragonRig.scale.setScalar(s);
    };
    this.jellyScale = gsap.timeline({ paused: true });
    this.jellyScale.to(dragonScaleState, {
      hold: 1,
      ease: "none",
      onUpdate: applyDragonScale,
    });
    applyDragonScale();

    const smooth = (x: number) => {
      const c = THREE.MathUtils.clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };
    this.dragonFlightUpdate = (p: number) => {
      dragonRig.visible = p < 0.965;
      if (!dragonRig.visible) return;
      let yOff = 0.12;
      let pitch = -0.26;
      let yaw = 0.46;
      let roll = -0.14;
      let wingSpeed = 0.88;
      dragonBaseScale = 1.68;

      if (p < 0.335) {
        // Monumental centered hero hover with a slight 3/4 diagonal banking tilt across SET PRICE -> YOU SIGN.
        const t = p / 0.335;
        yOff = 0.12;
        pitch = -0.26 - 0.06 * smooth(t);
        yaw = 0.46 * Math.cos(t * Math.PI * 2);
        roll = -0.14 * Math.cos(t * Math.PI * 2) + Math.sin(t * Math.PI * 2) * 0.08;
        wingSpeed = 0.88;
      } else if (p < 0.535) {
        // Post-YOU SIGN: pitch nose upward for takeoff as the crystal vortex opens.
        const t = (p - 0.335) / 0.2;
        const s = smooth(t);
        yOff = THREE.MathUtils.lerp(0.12, 0.55, s);
        pitch = THREE.MathUtils.lerp(-0.32, -0.82, s);
        yaw = THREE.MathUtils.lerp(0.46, 0, s);
        roll = THREE.MathUtils.lerp(-0.14, 0, s);
        wingSpeed = THREE.MathUtils.lerp(0.88, 1.08, s);
        dragonBaseScale = THREE.MathUtils.lerp(1.68, 1.5, s);
      } else if (p < 0.7) {
        // Ascent corridor -> smooth C1 glide into Ring 1 center (zero roll/yaw snap at p=0.7).
        const t = (p - 0.535) / 0.165;
        const s = smooth(t);
        yOff = THREE.MathUtils.lerp(0.55, 0.9, s);
        pitch = THREE.MathUtils.lerp(-0.82, -1.14, s);
        yaw = Math.sin(t * Math.PI) * 0.26;
        roll = -Math.sin(t * Math.PI) * 0.11;
        wingSpeed = THREE.MathUtils.lerp(1.08, 1.24, s);
        dragonBaseScale = THREE.MathUtils.lerp(1.5, 1.24, s);
      } else if (p < 0.9) {
        // Rising nose-up smoothly through all 11 Stock Token Rings with continuous bank & weave.
        const t = (p - 0.7) / 0.2;
        const s = smooth(t);
        yOff = THREE.MathUtils.lerp(0.9, 0.35, s);
        pitch = -1.14 - Math.sin(t * Math.PI) * 0.08;
        yaw = -Math.sin(t * Math.PI * 2) * 0.32;
        roll = Math.sin(t * Math.PI * 2) * 0.12;
        wingSpeed = 1.26;
        dragonBaseScale = 1.24;
      } else {
        // Clear MATCHED and soar smoothly out the top above the footer spheres.
        const t = (p - 0.9) / 0.1;
        const s = smooth(t);
        yOff = THREE.MathUtils.lerp(0.35, 2.0, s);
        pitch = THREE.MathUtils.lerp(-1.14, -0.84, s);
        yaw = THREE.MathUtils.lerp(0, 0.2, s);
        roll = THREE.MathUtils.lerp(0, 0.08, s);
        wingSpeed = THREE.MathUtils.lerp(1.26, 0.95, s);
        dragonBaseScale = THREE.MathUtils.lerp(1.24, 1.35, s);
      }

      dragonRig.position.set(0, yOff, 0);
      dragonRig.rotation.set(pitch, yaw, roll);
      applyDragonScale();
      if (this.dragonAction) this.dragonAction.timeScale = wingSpeed;
    };
    this.dragonFlightUpdate(0);
  }

  private setScrollColors(fromA: string, toA: string, fromB: string, toB: string, progress: number) {
    if (!this.jellyMaterial || !this.jellyOuterMaterial) return;
    const aLin = new THREE.Color(fromA).lerp(new THREE.Color(toA), progress);
    const bLin = new THREE.Color(fromB).lerp(new THREE.Color(toB), progress);
    this.jellyMaterial.color = HERO_MODEL === "dragon" ? aLin : aLin.convertLinearToSRGB();
    this.jellyOuterMaterial.color = HERO_MODEL === "dragon" ? bLin : bLin.convertLinearToSRGB();
  }

  private async loadShardSetup(half: GLTF, seg: GLTF) {
    this.world.gravity.set(0, 2, 0);
    half.scene.scale.set(3, 3, 3);
    half.scene.position.set(0, 0, 0);
    half.scene.visible = false;
    const halfClone = half.scene.clone();
    this.scene.add(half.scene);

    const geometry = (halfClone.children[0] as THREE.Mesh).geometry;
    geometry.computeVertexNormals();
    const position = geometry.attributes.position.array as ArrayLike<number>;
    const index = geometry.index ? (geometry.index.array as ArrayLike<number>) : undefined;

    const q = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const normal = new THREE.Vector3();

    const count = index ? index.length : position.length / 3;
    let shardIndex = 0;
    for (let i = 0; i < count; i += 3) {
      for (let v = 0; v < 3; v++) {
        const offset = index ? index[i + v] * 3 : (i + v) * 3;
        if (v === 0) q.fromArray(position, offset);
        if (v === 1) p1.fromArray(position, offset);
        if (v === 2) p2.fromArray(position, offset);
      }
      normal.crossVectors(p1.clone().sub(q), p2.clone().sub(q)).normalize();
      const center = new THREE.Vector3().addVectors(q, p1).add(p2).divideScalar(1);
      const edgeA = q.distanceTo(p1);
      const edgeB = p1.distanceTo(p2);
      const edgeC = p2.distanceTo(q);
      const maxEdge = Math.max(edgeA, edgeB, edgeC) * 0.5;
      const minEdge = Math.min(edgeA, edgeB, edgeC) * 0.5;

      const shard = seg.scene.clone();
      (shard.children[0] as THREE.Mesh).material = this.shardMaterial;
      shard.scale.set(2.2, 2.2, 2.2);
      shard.lookAt(normal.clone().add(center));

      if (i % 2 === 0) {
        if (STOCK_TOKENS.length > 0) {
          const ticker = STOCK_TOKENS[shardIndex % STOCK_TOKENS.length]!.ticker.toUpperCase();
          const template = this.crystalTokenSet?.templates.get(ticker);
          if (template) {
            const emblem = template.clone();
            emblem.position.set(0, 0, 0.026);
            emblem.scale.set(0.125, 0.125, 0.08);
            shard.add(emblem);
          }
        }
        shardIndex += 1;
        this.scene.add(shard);
        const body = new CANNON.Body({
          mass: 0.8,
          angularDamping: 0.1,
          linearDamping: 0.9,
          sleepSpeedLimit: 0.1,
          linearFactor: new CANNON.Vec3(1, 1, 1),
          fixedRotation: false,
          sleepTimeLimit: 1,
          shape: new CANNON.Box(new CANNON.Vec3(maxEdge * 1.4, minEdge * 2, 0.07)),
        });
        body.position.set(
          center.x * 5 + (Math.random() * 10 - 5),
          center.y * 5 + (Math.random() * 10 - 5),
          center.z * 5 + (Math.random() * 10 - 5),
        );
        this.world.addBody(body);
        this.shards.push({
          mesh: shard,
          body,
          attractor: center.clone(),
          restQuaternion: shard.quaternion.clone(),
          scatter: new THREE.Vector3(
            center.x / 2 + (Math.random() * 10 - 5),
            center.y / 2 + (Math.random() * 10 - 5),
            center.z / 2 + (Math.random() * 10 - 5),
          ),
        });
      }
    }

    this.holdSphere = new CANNON.Body({
      mass: 0,
      position: new CANNON.Vec3(0, 0, 0),
      shape: new CANNON.Sphere(2.81),
    });
    this.world.addBody(this.holdSphere);
    this.attractStrength = 40;

    // pointer attractor
    const pointerGeometry = new THREE.SphereGeometry(0.7, 32, 32);
    this.pointerMesh = new THREE.Mesh(pointerGeometry, new THREE.MeshBasicMaterial({ visible: false }));
    this.pointerShape = new CANNON.Sphere(0.7);
    this.pointerBody = new CANNON.Body({ mass: 0 });
    this.pointerBody.addShape(this.pointerShape);
    this.world.addBody(this.pointerBody);

    this.halfMesh = half.scene;
  }

  private halfMesh: THREE.Object3D | null = null;

  private createBackgroundSphere(
    sphereMap: THREE.Texture,
    pattern: THREE.Texture,
    white: THREE.Texture,
  ) {
    sphereMap.mapping = THREE.EquirectangularReflectionMapping;
    sphereMap.colorSpace = THREE.SRGBColorSpace;
    pattern.mapping = THREE.EquirectangularReflectionMapping;
    pattern.colorSpace = THREE.SRGBColorSpace;
    pattern.wrapS = THREE.RepeatWrapping;
    pattern.wrapT = THREE.RepeatWrapping;
    pattern.repeat.set(100, 100);
    white.mapping = THREE.EquirectangularReflectionMapping;
    white.colorSpace = THREE.SRGBColorSpace;
    white.wrapS = THREE.RepeatWrapping;
    white.wrapT = THREE.RepeatWrapping;
    white.repeat.set(100, 100);

    const geometry = new THREE.SphereGeometry(80, 64, 64);
    const material = new THREE.MeshStandardMaterial({
      map: sphereMap,
      side: THREE.BackSide,
      lightMap: pattern,
      lightMapIntensity: 1,
      envMap: white,
      envMapIntensity: 1,
      transparent: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(0.3, 0.3, 0.3);
    this.scene.add(mesh);
    this.bgSphere = mesh;
  }

  /** Starts the portal globe zoom-in entrance as soon as assets are ready. */
  showScene() {
    if (this.introStarted) return;
    this.introStarted = true;
    this.cb.onLockScroll?.(true);

    // Hold the far portal camera at (0, 0, 200) and small dome orb (scale 0.3),
    // pre-compile shaders while #home-scene is still hidden so GSAP doesn't skip frames.
    this.cameraPos.set(0, 0, 200);
    this.camera.position.copy(this.cameraPos);
    this.updateCamera();
    if (this.bgSphere) {
      this.bgSphere.scale.set(0.3, 0.3, 0.3);
    }
    this.attractStrength = 40;

    // Wait two rAF ticks after GPU shader warm-up so the initial portal frame
    // commits cleanly before the fade-in + zoom-in tweens start counting down.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.destroyed) return;

        // 0.0-0.5s: fade scene in showing the small cloudy portal orb centered on the blue sky,
        // 0.5-2.5s: expand bgSphere 0.3->1 and zoom camera 200->anchorPos into the TAOJIA hero.
        gsap.to(this.host, { opacity: 1, duration: 0.5, delay: 0, ease: "none" });
        if (this.bgSphere) {
          gsap.to(this.bgSphere.scale, { x: 1, y: 1, z: 1, duration: 2, delay: 0.5, ease: "power2.inOut" });
        }
        gsap.to(this.cameraPos, {
          x: this.anchorPos.x,
          y: this.anchorPos.y,
          z: this.anchorPos.z,
          duration: 2,
          delay: 0.5,
          ease: "power2.inOut",
          onComplete: () => {
            this.cameraArrived = true;
            for (const work of this.works) work.visible = true;
            for (const word of this.words) word.visible = true;
            this.cb.onSceneStartingPosition?.();
          },
        });

        // Shard attraction converges tightly around the sphere right as the camera arrives (2.5s).
        setTimeout(() => {
          if (this.destroyed) return;
          this.attractStrength = 20;
          for (const { body } of this.shards) this.setMass(body, 5);
        }, 700);
        setTimeout(() => {
          if (this.destroyed) return;
          for (const { body } of this.shards) this.setMass(body, 2);
        }, 1600);
      });
    });
  }

  startProgress() {
    if (this.finished) return;
    this.holdActive = true;
    for (const { body } of this.shards) this.setMass(body, 5);
    if (this.holdSphere) {
      gsap.to((this.holdSphere.shapes[0] as CANNON.Sphere), {
        radius: 1,
        duration: 1,
        ease: "power2.out",
      });
    }
    this.world.gravity.set(0, 0.2, 0);
    this.attractStrength = -20;
  }

  stopProgress() {
    if (this.finished) return;
    this.holdActive = false;
    for (const { body } of this.shards) this.setMass(body, 1.5);
    if (this.holdSphere) {
      gsap.to((this.holdSphere.shapes[0] as CANNON.Sphere), {
        radius: 2.81,
        duration: 1,
        ease: "power2.out",
      });
    }
    this.world.gravity.set(0, 2, 0);
    this.attractStrength = 20;
  }

  setHoldProgress(progress: number) {
    this.jellyScale?.progress(progress);
    this.crystalTokenSet?.setCharge(progress);
  }

  finishProgress() {
    if (this.finished) return;
    this.finished = true;
    this.worksMode = true;
    this.crystalTokenSet?.setCharge(1);
    if (this.backdropGlyph && this.backdropGlyphMat) {
      this.backdropGlyph.visible = true;
      gsap.to(this.backdropGlyphMat, { opacity: 0.055, duration: 0.5, delay: 0.3 });
    }
    if (this.corridorGroup) this.corridorGroup.visible = true;
    if (this.vortexGroup) this.vortexGroup.visible = true;
    // The "Click and hold" cursor prompt is stale once the shards scatter.
    this.pointerOnBall = false;
    this.cb.onCursor?.("", "none");
    this.jellyScale?.progress(1);
    for (const { body } of this.shards) this.setMass(body, 1.5);
    if (this.pointerBody) this.world.removeBody(this.pointerBody);
    if (this.holdSphere) this.world.removeBody(this.holdSphere);
    this.world.gravity.set(0, 8, -10);
    this.attractStrength = -100;

    this.cb.onFinishProgress?.();
    void this.createFooterSpheres();

    const state = { value: -100, gravityY: 8, gravityZ: -10 };
    gsap.to(state, {
      duration: 3,
      value: 0,
      gravityY: 0,
      gravityZ: 0,
      ease: "power2.out",
      onUpdate: () => {
        this.attractStrength = state.value;
        this.world.gravity.set(0, state.gravityY, state.gravityZ);
      },
      onComplete: () => {
        this.introStarted = false;
        this.world.gravity.set(0, 2, 0);
        for (const { body, mesh } of this.shards) {
          this.world.removeBody(body);
          gsap.fromTo(
            mesh.position,
            { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            {
              x: mesh.position.x + Math.random() * 2 + 1,
              y: mesh.position.y + Math.random() * 2 + 1,
              z: mesh.position.z + Math.random() * 2 + 1,
              duration: 15,
              repeat: -1,
              yoyo: true,
              ease: "sine.inOut",
            },
          );
        }
      },
    });
  }

  private async createFooterSpheres() {
    if (this.footerReady) return;
    this.footerReady = true;

    // Camera-facing raycast plane seated directly inside the footer sphere cluster
    // so pointer sweeps push the actual resting spheres instead of intersecting z+20 in front.
    const badgeGeometry = new THREE.PlaneGeometry(42, 28);
    const badgeMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.footerBadge = new THREE.Mesh(badgeGeometry, badgeMaterial);
    this.footerBadge.position.set(
      this.footerLogoAnchor.x,
      this.footerLogoAnchor.y,
      this.footerLogoAnchor.z + 1.2,
    );
    this.footerBadge.visible = false;
    this.scene.add(this.footerBadge);

    const loader = this.createGltfLoader();
    const gltf = await loader.loadAsync(ASSET.footerSphere);
    if (this.destroyed) return;

    let baseMaterial: THREE.MeshStandardMaterial | null = null;
    gltf.scene.traverse((child) => {
      if (!baseMaterial && child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        baseMaterial = child.material;
      }
    });
    const tickers = STOCK_TOKENS.map((t) => t.ticker);
    if (baseMaterial && tickers.length > 0) {
      this.footerStockSet = await buildFooterSphereStockMaterials(baseMaterial, tickers);
      if (this.destroyed) {
        for (const mat of this.footerStockSet.materials) mat.dispose();
        for (const tex of this.footerStockSet.textures) tex.dispose();
        this.footerStockSet = null;
        return;
      }
    }

    const totalBalls = 40;
    const scatterPoint = (index?: number): [number, number, number] => {
      const baseAngle = index === undefined ? Math.random() * Math.PI * 2 : (index / totalBalls) * Math.PI * 2;
      const angle = baseAngle + (index === undefined ? 0 : (Math.random() - 0.5) * 0.4);
      const radius = 10 + Math.random() * 5;
      return [
        this.footerLogoAnchor.x + Math.cos(angle) * radius,
        this.footerLogoAnchor.y + Math.sin(angle) * radius * 0.85,
        this.footerLogoAnchor.z + (Math.random() * 6 - 3),
      ];
    };

    const scatterFooterBallsOutward = () => {
      for (const { mesh, body } of this.footerBalls) {
        const [sx, sy, sz] = scatterPoint();
        body.position.set(sx, sy, sz);
        body.velocity.set(0, 0, 0);
        body.angularVelocity.set(0, 0, 0);
        mesh.position.set(sx, sy, sz);
      }
    };

    for (let i = 0; i < totalBalls; i++) {
      const scale = [0.95, 0.8, 0.75, 0.6][Math.floor(Math.random() * 4)];
      const mesh = gltf.scene.clone();
      const stockMaterials = this.footerStockSet?.materials;
      if (stockMaterials && stockMaterials.length > 0) {
        const material = stockMaterials[(i * 5) % stockMaterials.length];
        mesh.traverse((child) => {
          if (child instanceof THREE.Mesh) child.material = material;
        });
      }
      const [initX, initY, initZ] = scatterPoint(i);
      mesh.position.set(initX, initY, initZ);
      mesh.rotation.set(1, 0, 0);
      mesh.scale.set(scale * 12.5, scale * 12.5, scale * 12.5);
      mesh.visible = false;
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.KINEMATIC,
        angularDamping: 0.15,
        linearDamping: 0.62,
        fixedRotation: false,
        allowSleep: false,
        shape: new CANNON.Sphere(scale),
      });
      body.position.set(initX, initY, initZ);
      this.world.addBody(body);
      this.footerBalls.push({ mesh, body });
    }

    const box = new CANNON.Body({
      mass: 0,
      angularDamping: 0.1,
      linearDamping: 0.65,
      fixedRotation: true,
      shape: new CANNON.Box(new CANNON.Vec3(2.6, 0.4, 0.2)),
    });
    box.position.set(this.footerLogoAnchor.x, this.footerLogoAnchor.y, this.footerLogoAnchor.z + 1);
    this.world.addBody(box);

    const colliderShape = new CANNON.Sphere(2.5);
    this.footerCollider = new CANNON.Body({ mass: 0 });
    this.footerCollider.addShape(colliderShape);
    this.world.addBody(this.footerCollider);

    const enterFooter = () => {
      this.footerScrolled = true;
      this.hasPrevPointerWorld = false;
      scatterFooterBallsOutward();
      if (this.footerLogo) this.footerLogo.visible = true;
      for (const { mesh, body } of this.footerBalls) {
        body.type = CANNON.Body.DYNAMIC;
        this.setMass(body, 0.5);
        body.velocity.set(0, 0, 0);
        mesh.visible = true;
        body.wakeUp();
      }
    };

    const leaveFooter = () => {
      this.footerScrolled = false;
      this.hasPrevPointerWorld = false;
      if (this.footerLogo) this.footerLogo.visible = false;
      for (const { mesh, body } of this.footerBalls) {
        mesh.visible = false;
        body.type = CANNON.Body.KINEMATIC;
        this.setMass(body, 0);
      }
      scatterFooterBallsOutward();
    };

    this.footerEnterFn = enterFooter;
    this.footerLeaveFn = leaveFooter;
    if (this.lastScrollProgress >= 0.935 && !this.footerScrolled) {
      enterFooter();
    } else {
      for (const { mesh } of this.footerBalls) mesh.visible = true;
      this.renderer.compile(this.scene, this.camera);
      for (const { mesh } of this.footerBalls) mesh.visible = false;
    }
  }

  private setMass(body: CANNON.Body, mass: number) {
    body.mass = mass;
    body.updateMassProperties();
  }

  // ---------------------------------------------------------------- loop

  private tick = () => {
    if (this.destroyed) return;
    const delta = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    // After the intro the camera rides the GLB's animated camera anchor and looks at
    // its animated target node, exactly like the original OrbitControls setup.
    if (this.cameraArrived && this.cameraAnchorNode && this.cameraTargetNode) {
      this.cameraPos.copy(this.cameraAnchorNode.position);
      this.targetPos.copy(this.cameraTargetNode.position);
    }
    if (this.cameraArrived || this.cameraPos.z > 0) this.updateCamera();

    if (this.introStarted) this.updateIntroPhysics();
    if (this.footerReady && this.footerScrolled) this.updateFooterPhysics();

    this.mixer?.update(delta);
    const step = delta > 0 ? Math.min(delta, 0.05) : 1 / 60;
    if (this.dragonRig?.visible && this.dragonMixer) {
      this.dragonMixer.update(step);
    }
    if (this.sporePoints?.visible) {
      this.sporePoints.rotation.y += step * 0.14;
    }

    if (this.jellyMaterial) this.jellyMaterial.time = elapsed;
    if (this.jellyInnerMesh && (!this.dragonRig || this.dragonRig.visible)) this.renderJellyPass();
    if (this.worksMode) this.renderWorksPass();
    else this.renderShardPass();

    this.updateWorksHover();

    this.renderer.render(this.scene, this.camera);
  };

  private updateCamera() {
    const euler = new THREE.Euler(this.swayX, this.swayY, 0, "YXZ");
    this.camera.position.copy(this.cameraPos).applyEuler(euler);
    this.camera.lookAt(this.targetPos);
  }

  private updateIntroPhysics() {
    // attractor force
    for (let i = 0; i < this.shards.length; i++) {
      const shard = this.shards[i];
      const target = this.holdActive ? shard.scatter : shard.attractor;
      const force = new CANNON.Vec3(target.x, target.y, target.z);
      const dir = force.vsub(shard.body.position);
      dir.normalize();
      dir.scale(this.attractStrength, dir);
      const q = new CANNON.Quaternion().copy(shard.body.quaternion).slerp(
        new CANNON.Quaternion(
          shard.restQuaternion.x,
          shard.restQuaternion.y,
          shard.restQuaternion.z,
          shard.restQuaternion.w,
        ),
        0.4,
      );
      shard.body.quaternion.copy(q);
      shard.body.applyForce(dir);
    }

    // pointer attractor follows the shard sphere once the intro camera has arrived
    if (this.cameraArrived && this.pointerBody && this.pointerShape) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.halfMesh ? this.raycaster.intersectObject(this.halfMesh, true) : [];
      if (hits.length > 0 && !this.finished) {
        if (!this.pointerOnBall) {
          this.pointerOnBall = true;
          this.cb.onCursor?.("Click<br> and hold", "none");
        }
        const point = hits[0].point;
        this.pointerBody.position.set(point.x, point.y, point.z);
      } else if (this.pointerOnBall) {
        this.pointerOnBall = false;
        this.pointerBody.position.set(0, 0, 0);
        this.cb.onCursor?.("", "none");
      }
    }

    this.world.step(1 / 60);

    for (const { mesh, body } of this.shards) {
      mesh.position.copy(body.position as unknown as THREE.Vector3);
      mesh.quaternion.copy(body.quaternion as unknown as THREE.Quaternion);
    }
  }

  /**
   * Works hover: the original raycasts the works' glass meshes every frame from
   * the pointer (screen centre until the first mousemove), growing the hovered
   * work to 12000 (from 10000), raising its distortion and swapping the cursor
   * to "View Case".
   */
  private updateWorksHover() {
    if (this.worksMeshes.length === 0) return;
    if (!this.works[0]?.visible) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.worksMeshes, false);
    if (hits.length > 0) {
      if (this.hoveredWork) return;
      const work = hits[0].object.parent as THREE.Object3D;
      const material = (hits[0].object as THREE.Mesh).material as TransmissionMaterial;
      this.hoveredWork = work;
      this.cb.onCursor?.("View<br> market", "none");
      gsap.to(work.scale, { x: 12000, y: 12000, z: 12000, duration: 0.5, ease: "power2.out" });
      gsap.to(material.uniforms.distortion, { value: 15, duration: 0.5, ease: "power2.out" });
    } else if (this.hoveredWork) {
      const work = this.hoveredWork;
      const material = (work.children[0] as THREE.Mesh).material as TransmissionMaterial;
      this.hoveredWork = null;
      this.cb.onCursor?.("", "none");
      gsap.to(work.scale, { x: 10000, y: 10000, z: 10000, duration: 0.5, ease: "power2.out" });
      gsap.to(material.uniforms.distortion, { value: 6, duration: 0.5, ease: "power2.out" });
    }
  }

  private updateFooterPhysics() {
    if (!this.footerScrolled) return;
    // Keep resting cluster buoyant even if the visitor scrolls straight to the footer
    // while the shard-scatter gravity tween is still winding down.
    this.world.gravity.set(0, 2, 0);

    if (this.footerBadge && this.raycaster && this.footerCollider) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.footerBadge, true);
      if (hits.length > 0) {
        const point = hits[0].point;
        this.footerCollider.position.set(point.x, point.y, point.z);
        if (this.hasPrevPointerWorld) {
          const speed = point.distanceTo(this.prevPointerWorld);
          if (speed > 0.05) {
            const kick = Math.min(speed * 16, 26);
            for (const { body } of this.footerBalls) {
              const dx = body.position.x - point.x;
              const dy = body.position.y - point.y;
              const dz = body.position.z - point.z;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq < 18 && distSq > 1e-4) {
                const dist = Math.sqrt(distSq);
                const strength = (1 - dist / 4.25) * kick;
                if (strength > 0) {
                  body.applyImpulse(
                    new CANNON.Vec3((dx / dist) * strength, (dy / dist) * strength, (dz / dist) * strength * 0.5),
                  );
                }
              }
            }
          }
        }
        this.prevPointerWorld.copy(point);
        this.hasPrevPointerWorld = true;
      }
    }

    this.world.step(1 / 60);
    for (const { mesh, body } of this.footerBalls) {
      const force = new CANNON.Vec3(
        this.footerLogoAnchor.x,
        this.footerLogoAnchor.y,
        this.footerLogoAnchor.z,
      );
      const dir = force.vsub(body.position);
      dir.normalize();
      dir.scale(15, dir);
      body.applyForce(dir);
      mesh.position.copy(body.position as unknown as THREE.Vector3);
      mesh.quaternion.copy(body.quaternion as unknown as THREE.Quaternion);
    }
  }

  // ------------------------------------------------------- transmission

  /** Temporarily hides the 40 footer chrome spheres during off-screen refraction passes. */
  private withoutFooterBalls(fn: () => void) {
    const hideBalls = this.footerScrolled && this.footerBalls.length > 0;
    if (hideBalls) {
      for (const { mesh } of this.footerBalls) mesh.visible = false;
    }
    try {
      fn();
    } finally {
      if (hideBalls) {
        for (const { mesh } of this.footerBalls) mesh.visible = true;
      }
    }
  }

  private renderJellyPass() {
    const mesh = this.jellyInnerMesh;
    const material = this.jellyMaterial;
    if (!mesh || !material) return;
    this.withoutFooterBalls(() => {
      const previousTone = this.renderer.toneMapping;
      const previousSide = material.side;
      this.renderer.toneMapping = THREE.NoToneMapping;

      // Mirror original Scene14 JF_skin_out behavior: keep the alpha-patterned outer skin
      // active during refraction passes so its dark plum markings & cyan veins refract 3D inside
      // the liquid crystal core, while clear membrane areas pass bright sky straight through.
      mesh.material = this.discard;

      // backside buffer
      this.renderer.setRenderTarget(this.rtJellyBack);
      this.renderer.render(this.scene, this.camera);

      mesh.material = material;
      material.buffer = this.rtJellyBack.texture;
      // Scale thickness by ~50x for dragon's 0.073 node scale so world refraction depth matches the jellyfish.
      material.thickness = this.dragonRig ? 75 : 1.5;
      material.side = THREE.BackSide;

      this.renderer.setRenderTarget(this.rtJelly);
      this.renderer.render(this.scene, this.camera);

      mesh.material = material;
      material.thickness = this.dragonRig ? 250 : 5;
      material.side = previousSide;
      material.buffer = this.rtJelly.texture;

      this.renderer.setRenderTarget(null);
      this.renderer.toneMapping = previousTone;
    });
  }

  private renderShardPass() {
    if (this.shards.length === 0) return;
    const previousTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    for (const { mesh } of this.shards) {
      (mesh.children[0] as THREE.Mesh).material = this.discard;
      if (mesh.children[1]) mesh.children[1].visible = false;
    }
    this.renderer.setRenderTarget(this.rtShard);
    this.renderer.render(this.scene, this.camera);
    for (const { mesh } of this.shards) {
      (mesh.children[0] as THREE.Mesh).material = this.shardMaterial;
      if (mesh.children[1]) mesh.children[1].visible = true;
    }

    this.shardMaterial.time = this.clock.elapsedTime;
    this.shardMaterial.thickness = 1.3;
    this.shardMaterial.buffer = this.rtShard.texture;

    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = previousTone;
  }

  private renderWorksPass() {
    if (this.works.length === 0 && this.corridorMeshes.length === 0) return;
    const anyGlassVisible =
      Boolean(this.vortexGroup?.visible) ||
      Boolean(this.corridorGroup?.visible) ||
      Boolean(this.works[0]?.visible) ||
      Boolean(this.gyroGroup?.visible);
    if (!anyGlassVisible) return;
    this.withoutFooterBalls(() => {
      const previousTone = this.renderer.toneMapping;
      this.renderer.toneMapping = THREE.NoToneMapping;

      for (const mesh of this.worksMeshes) mesh.material = this.discard;
      for (const mesh of this.corridorMeshes) mesh.material = this.discard;
      this.renderer.setRenderTarget(this.rtWorks);
      this.renderer.render(this.scene, this.camera);

      const elapsed = this.clock.elapsedTime;
      for (let i = 0; i < this.worksMeshes.length; i++) {
        const mesh = this.worksMeshes[i];
        const material = this.worksMaterials[i];
        material.time = elapsed;
        material.thickness = 0.08;
        material.buffer = this.rtWorks.texture;
        mesh.material = material;
      }
      for (let i = 0; i < this.corridorMeshes.length; i++) {
        const mesh = this.corridorMeshes[i];
        const material = this.corridorMaterials[i];
        material.time = elapsed;
        material.buffer = this.rtWorks.texture;
        mesh.material = material;
      }

      this.renderer.setRenderTarget(null);
      this.renderer.toneMapping = previousTone;
    });
  }

  // -------------------------------------------------------------- input

  private onMouseMove = (event: MouseEvent) => {
    const isDesktop = window.innerWidth > 1024;
    const nx = (event.clientX / window.innerWidth) * 2 - 1;
    const ny = -(event.clientY / window.innerHeight) * 2 + 1;
    this.pointer.set(nx, ny);
    if (isDesktop) {
      this.swayYTo?.(nx / 30);
      this.swayXTo?.(-ny / 30);
    }
  };

  /** The token whose glass band is under the pointer, if any. */
  private onClick = () => {
    if (!this.hoveredWork) return;
    const card = this.tickerCards[this.works.indexOf(this.hoveredWork)];
    if (card) window.location.assign(`/mandates/new?ticker=${encodeURIComponent(card.ticker)}`);
  };

  private createBackdropGlyph() {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 512;
    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#090b10";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '900 390px "Songti SC", "Noto Serif SC", "Source Han Serif SC", SimSun, serif';
      ctx.fillText("讨价", canvas.width * 0.5, canvas.height * 0.52);
    };
    draw();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    const geo = new THREE.PlaneGeometry(22, 11);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    // Placed in camera space at z = -38: well behind dragon (~-20), TAOJIA (-25), and rings (~-21),
    // yet well in front of the r=80 sky dome so the dragon always occludes and refracts it naturally.
    mesh.position.set(0, 0, -38);
    mesh.visible = false;
    this.camera.add(mesh);
    this.backdropGlyph = mesh;
    this.backdropGlyphMat = mat;
    this.updateBackdropGlyphScale();
    this.extraDisposables.push(geo, mat, tex);
    void document.fonts.ready.then(() => {
      if (this.destroyed) return;
      draw();
      tex.needsUpdate = true;
    });
  }

  private updateBackdropGlyphScale() {
    if (!this.backdropGlyph) return;
    const aspect = Math.max(0.5, window.innerWidth / Math.max(1, window.innerHeight));
    const scale = Math.min(1, aspect / 1.35);
    this.backdropGlyph.scale.setScalar(scale);
  }

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.updateBackdropGlyphScale();
  };

  private emitProgress(value: number) {
    this.cb.onProgress?.(value);
  }

  // ------------------------------------------------------------- live cards

  /** Repaints all glass cards with the latest market snapshot and brand logos. */
  setTickers(cards: TickerCard[]) {
    this.tickerCards = cards;
    this.paintTickers();
  }

  private paintTickers() {
    if (!this.carouselLogosRequested && this.tickerCards.length > 0) {
      this.carouselLogosRequested = true;
      void Promise.all(
        this.tickerCards.map(async (card) => {
          const img = await loadTokenLogo(card.ticker);
          if (img) this.carouselLogos.set(card.ticker, img);
        }),
      ).then(() => {
        if (!this.destroyed) this.paintTickers();
      });
    }
    if (this.decalMeshes.length === 0) return;
    this.decalMeshes.forEach((decal, index) => {
      const card = this.tickerCards[index];
      if (!card) return;
      const material = decal.material as THREE.MeshBasicMaterial;
      let canvas = this.decalCanvases[index];
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = 2048;
        canvas.height = 200;
        this.decalCanvases[index] = canvas;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        // GLB textures load with flipY disabled; match that so the card is upright.
        texture.flipY = false;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
        texture.center.set(0.5, 0.5);
        material.map = texture;
        material.color.set(0xffffff);
        material.transparent = true;
        material.needsUpdate = true;
        // Noomo spins the artwork by scrolling the decal map's UVs 0 -> 2PI
        // over 120s (linear, infinite). Recreate that rotation for the tickers.
        this.decalTweens.push(
          gsap.fromTo(
            texture.offset,
            { x: 0 },
            { x: Math.PI * 2, duration: 120, repeat: -1, ease: "none" },
          ),
        );
      }
      drawTickerCard(canvas, card, this.fontsReadyForCards, this.carouselLogos.get(card.ticker) ?? null);
      (material.map as THREE.CanvasTexture).needsUpdate = true;
    });
  }

  // ---------------------------------------------------------- customiser

  setJelColor(value: string) {
    this.colors.jelColor = value;
    if (this.jellyMaterial) {
      const c = new THREE.Color(value);
      this.jellyMaterial.color = HERO_MODEL === "dragon" ? c : c.convertLinearToSRGB();
    }
  }

  setJelColor2(value: string) {
    this.colors.jelColor2 = value;
    if (this.jellyOuterMaterial) {
      const c = new THREE.Color(value);
      this.jellyOuterMaterial.color = HERO_MODEL === "dragon" ? c : c.convertLinearToSRGB();
    }
  }

  setJelOpacity(value: number) {
    if (this.jellyOuterMaterial) {
      this.jellyOuterMaterial.opacity = value;
    }
  }

  setJelReflectivity(value: number) {
    if (this.jellyMaterial) this.jellyMaterial.reflectivity = value;
  }

  dispose() {
    this.destroyed = true;
    gsap.ticker.remove(this.tick);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("click", this.onClick);
    window.removeEventListener("mousemove", this.onMouseMove);
    for (const ctx of this.contexts) ctx.revert();
    for (const tween of this.decalTweens) tween.kill();
    for (const mat of this.footerStockSet?.materials ?? []) mat.dispose();
    for (const tex of this.footerStockSet?.textures ?? []) tex.dispose();
    this.footerStockSet = null;
    this.crystalTokenSet?.dispose();
    this.crystalTokenSet = null;
    this.jellyInnerMesh = null;
    this.jellyOuterMesh = null;
    this.dragonMixer?.stopAllAction();
    this.dragonMixer = null;
    this.dragonAction = null;
    for (const item of this.extraDisposables) item.dispose();
    this.extraDisposables = [];
    this.backdropGlyph = null;
    this.backdropGlyphMat = null;
    this.sporePoints = null;
    this.sporeMat = null;
    this.dracoLoader?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }
}
/**
 * Mirrors Scene14 `JF_skin_out` (`Map_opt` + `Purple_Striped_Jellyfish_emiss`) onto the dragon:
 * - `outerMap` (RGBA): neutral pale `[229,229,229]` on open areas (so `jelColor2` tints them cleanly)
 *   with alpha ~`0.12..0.68`, darkening only inside true grooves, spines & spots (~`0.12` RGB).
 * - `emissiveMap` (RGB): lifts raised scales, neck plates & wing ribs subtly (0..160) so
 *   underbelly/throat ridges read cleanly while keeping crystal glass clarity intact.
 */
function buildJellyDragonMaps(
  colorSource: THREE.Texture | null,
  aoSource: THREE.Texture | null,
): { outerMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } | null {
  const ref = colorSource ?? aoSource;
  if (!ref?.image) return null;
  const size = 512;

  const samplePixels = (src: THREE.Texture | null) => {
    if (!src?.image) return null;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(src.image as CanvasImageSource, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  };

  const colorData = samplePixels(colorSource);
  const aoData = samplePixels(aoSource);
  if (!colorData && !aoData) return null;

  const total = size * size;
  const score = new Float32Array(total);
  const hist = new Uint32Array(256);
  let validCount = 0;

  for (let p = 0; p < total; p++) {
    const idx = p * 4;
    const colA = colorData ? colorData[idx + 3]! / 255 : 1;
    const colLum = colorData
      ? (0.299 * colorData[idx]! + 0.587 * colorData[idx + 1]! + 0.114 * colorData[idx + 2]!) / 255
      : 1;
    const ao = aoData ? aoData[idx]! / 255 : 1;
    const s = colLum * 0.6 + ao * 0.4;
    score[p] = s;
    if (colA > 0.2) {
      hist[Math.min(255, Math.max(0, Math.round(s * 255)))]++;
      validCount++;
    }
  }

  let acc = 0;
  let p04 = 0.1;
  let p42 = 0.54;
  let found04 = false;
  for (let b = 0; b < 256; b++) {
    acc += hist[b]!;
    if (!found04 && acc >= validCount * 0.04) {
      p04 = b / 255;
      found04 = true;
    }
    if (acc >= validCount * 0.42) {
      p42 = Math.max(p04 + 0.12, b / 255);
      break;
    }
  }

  const outerCanvas = document.createElement("canvas");
  outerCanvas.width = size;
  outerCanvas.height = size;
  const outerCtx = outerCanvas.getContext("2d");
  const emissCanvas = document.createElement("canvas");
  emissCanvas.width = size;
  emissCanvas.height = size;
  const emissCtx = emissCanvas.getContext("2d");
  if (!outerCtx || !emissCtx) return null;

  const outerImg = outerCtx.createImageData(size, size);
  const emissImg = emissCtx.createImageData(size, size);
  const od = outerImg.data;
  const ed = emissImg.data;

  for (let p = 0; p < total; p++) {
    const idx = p * 4;
    const rawT = THREE.MathUtils.clamp((score[p]! - p04) / (p42 - p04), 0, 1);
    const t = rawT * rawT * (3 - 2 * rawT);
    const colLum = colorData
      ? (0.299 * colorData[idx]! + 0.587 * colorData[idx + 1]! + 0.114 * colorData[idx + 2]!) / 255
      : 1;
    const tDetail = THREE.MathUtils.clamp(t * 0.8 + colLum * 0.2, 0, 1);

    // Vivid jewel-glass coat: clean `[240,238,244]` in bright areas (`alpha 0.20` so `jelColor2`
    // stains richly over the glass) and deep ink-plum `[26,8,44]` in folds/spines (`alpha 0.72`).
    od[idx] = Math.round(26 + tDetail * 214);
    od[idx + 1] = Math.round(8 + tDetail * 230);
    od[idx + 2] = Math.round(44 + tDetail * 200);
    od[idx + 3] = Math.round((0.2 + (1 - tDetail) * 0.52) * 255);

    // Subtle ridge highlights only on crisp ridges (`tDetail^2.2`) for cool blue-violet separation.
    const em = Math.round(Math.pow(tDetail, 2.2) * 165);
    ed[idx] = em;
    ed[idx + 1] = em;
    ed[idx + 2] = Math.round(em * 1.1);
    ed[idx + 3] = 255;
  }

  outerCtx.putImageData(outerImg, 0, 0);
  emissCtx.putImageData(emissImg, 0, 0);

  const finalize = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = ref.flipY;
    tex.wrapS = ref.wrapS;
    tex.wrapT = ref.wrapT;
    tex.needsUpdate = true;
    return tex;
  };
  return { outerMap: finalize(outerCanvas), emissiveMap: finalize(emissCanvas) };
}

/** A small checker mark unique to each ticker. */
function pixelMark(ctx: CanvasRenderingContext2D, x: number, y: number, seed: string) {
  let bits = [...seed].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      bits = (bits * 1103515245 + 12345) >>> 0;
      if ((bits >>> 16) & 1) {
        ctx.fillRect(x + col * 8, y + row * 8, 8, 8);
        ctx.fillRect(x + (5 - col) * 8, y + row * 8, 8, 8);
      }
    }
  }
}

/**
 * Draws one live market band into the canvas that feeds a glass work's decal.
 *
 * The decal wraps the outer wall of a cylinder (circumference:height is about
 * 10:1), so a portrait card would be stretched roughly five times horizontally.
 * Instead the band repeats the ticker four times around the wall: whichever side
 * faces the orbiting camera always shows a complete, readable block.
 */
function drawTickerCard(
  canvas: HTMLCanvasElement,
  card: TickerCard,
  fontsReady: boolean,
  logo: HTMLImageElement | null,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const ink = "#0b0b0b";
  const display = `${fontsReady ? "DrukMedium, " : ""}"Arial Black", Impact, sans-serif`;
  const REPEATS = 4;
  const UNIT = W / REPEATS;

  ctx.clearRect(0, 0, W, H);
  // Restore the solid black frame (top/bottom border) the ticker band had.
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, W, 3);
  ctx.fillRect(0, H - 3, W, 3);

  const logoBox = logo ? fitLogoBox(logo.naturalWidth, logo.naturalHeight, 999, 92, 66) : null;

  // The front of the cylinder samples u = 0.75, so phase the blocks around it.
  for (let repeat = -1; repeat <= REPEATS; repeat += 1) {
    const x0 = repeat * UNIT + UNIT / 2;
    const x1 = x0 + UNIT;

    if (repeat > -1) {
      ctx.fillStyle = "rgba(11,11,11,0.22)";
      ctx.fillRect(x0, 20, 2, H - 40);
    }

    ctx.fillStyle = ink;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";

    // ticker, shrunk to fit the left half of the block
    let size = 96;
    ctx.font = `700 ${size}px ${display}`;
    while (ctx.measureText(card.ticker).width > UNIT * 0.46 && size > 44) {
      size -= 4;
      ctx.font = `700 ${size}px ${display}`;
    }
    ctx.fillText(card.ticker, x0 + 26, 112);

    // reference price
    const price = card.price ? `$${card.price}` : "-";
    ctx.textAlign = "right";
    ctx.font = "500 44px 'IBM Plex Mono', monospace";
    ctx.fillText(price, x1 - 26, 108);

    ctx.font = "600 12px 'Noto Serif SC', 'Source Han Serif SC', SimSun, serif";
    ctx.fillStyle = "rgba(11,11,11,0.52)";
    ctx.fillText("美股暗盘", x1 - 26, 48);
    ctx.fillStyle = ink;

    // lower row: description, the stock's official brand logo, then tags
    ctx.textAlign = "left";
    ctx.font = "600 13px 'IBM Plex Mono', monospace";
    card.blurb.forEach((line, i) => ctx.fillText(line, x0 + 26, 142 + i * 17));
    if (logo && logoBox) {
      ctx.drawImage(logo, x0 + UNIT * 0.56 - logoBox.w / 2, 154 - logoBox.h / 2, logoBox.w, logoBox.h);
    } else {
      pixelMark(ctx, x0 + UNIT * 0.56, 134, card.ticker);
    }
    ctx.font = "600 14px 'IBM Plex Mono', monospace";
    const tags = [card.price ? `REF ${card.age.toUpperCase()}` : "NO FEED", "AI HAGGLING", "ATOMIC SETTLE"];
    tags.forEach((tag, i) => {
      ctx.fillRect(x0 + UNIT * 0.68, 137 + i * 18, 6, 6);
      ctx.fillText(tag, x0 + UNIT * 0.68 + 14, 144 + i * 18);
    });

    if (card.status) {
      ctx.textAlign = "right";
      ctx.font = "600 19px 'IBM Plex Mono', monospace";
      const bw = ctx.measureText(card.status).width + 22;
      const bh = 28;
      const bx = x1 - 26 - bw;
      const by = 136;
      // Black outline only (transparent inside) so the decal stays 0% white.
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = ink;
      ctx.fillText(card.status, x1 - 37, by + 20);
    }
  }
  ctx.textAlign = "left";
}
