"use client";

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import { MeshDiscardMaterial } from "@pmndrs/vanilla/materials/MeshDiscardMaterial.js";
import { MeshTransmissionMaterial } from "@pmndrs/vanilla/materials/MeshTransmissionMaterial.js";
import * as CANNON from "cannon-es";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { TickerCard } from "./store";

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
  draco: "/landing/draco/",
};

const TEXT = "TAOJIA";

/** The scroll story, keyed by the word meshes in the scene model (prefix match). */
const STORY_WORDS: Array<[string, string]> = [
  ["TOO", "SET PRICE"],
  ["DELIGHT", "SEAL IT"],
  ["INSPIRE", "HAGGLE"],
  ["AND", "AND SIGN"],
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
  private textMesh: THREE.Mesh | null = null;

  private gltfScene: THREE.Group | null = null;
  private jellyInnerMesh: THREE.Mesh | null = null;
  private jellyMaterial: TransmissionMaterial | null = null;
  private jellyOuterMaterial: THREE.MeshPhysicalMaterial | null = null;
  private jellyScale: gsap.core.Timeline | null = null;

  private works: THREE.Object3D[] = [];
  private worksMeshes: THREE.Mesh[] = [];
  private worksMaterials: TransmissionMaterial[] = [];
  private decalMeshes: THREE.Mesh[] = [];
  private decalCanvases: (HTMLCanvasElement | null)[] = [];
  private decalTweens: gsap.core.Tween[] = [];
  private tickerCards: TickerCard[] = [];
  private fontsReadyForCards = false;
  private hoveredWork: THREE.Object3D | null = null;
  private words: THREE.Object3D[] = [];
  private footerLogo: THREE.Object3D | null = null;
  private footerLogoAnchor = new THREE.Vector3();
  private footerBadge: THREE.Mesh | null = null;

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

    setTimeout(() => {
      if (this.destroyed) return;
      if (this.footerLogo) this.footerLogo.visible = false;
      this.cameraPos.set(0, 0, 200);
    }, 500);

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
    this.jellyMaterial.reflectivity = 0.04;
    this.jellyMaterial.color = new THREE.Color(this.colors.jelColor).convertLinearToSRGB();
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

    const [hdr, font, main, half, seg, sphereMap, pattern, white] = await Promise.all([
      fetchAsset(ASSET.hdr, new RGBELoader()),
      fetchAsset(ASSET.font, new FontLoader()),
      fetchAsset(ASSET.scene, gltfLoader),
      fetchAsset(ASSET.half, gltfLoader),
      fetchAsset(ASSET.seg, gltfLoader),
      fetchAsset(ASSET.sphereMap, textureLoader),
      fetchAsset(ASSET.pattern, textureLoader),
      fetchAsset(ASSET.white, textureLoader),
    ]);
    if (this.destroyed) return;
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.environment = hdr;
    this.createText(font);
    await this.loadMainScene(gltfLoader, main, font);
    if (this.destroyed) return;
    await this.loadShardSetup(half, seg);
    if (this.destroyed) return;
    this.createBackgroundSphere(sphereMap, pattern, white);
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

  private async loadMainScene(loader: GLTFLoader, gltf: GLTF, font: Font) {
    const root = gltf.scene;
    this.gltfScene = root;

    const cameraAnchor = root.children[7];
    const cameraTarget = root.children[0];
    this.cameraAnchorNode = cameraAnchor;
    this.cameraTargetNode = cameraTarget;
    this.anchorPos.copy(cameraAnchor.position);
    this.targetPos.copy(cameraTarget.position);
    this.cameraPos.set(0, 0, 200);

    const jelly = root.children[4].children[0];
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
      this.jellyAction = this.mixer.clipAction(gltf.animations[2]);
      this.jellyAction.reset().play();
      this.jellyAction.paused = false;
    }

    const scrollCtx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: "body",
        start: "top top",
        end: "top+=10500 bottom",
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const time = 25 * self.progress;
          for (const action of this.clipActions) action.time = time;
          this.mixer?.update(this.clock.getDelta());
          this.cb.onScrollProgress?.(self.progress);
        },
      });
    });
    this.contexts.push(scrollCtx);

    // colour choreography across the first four screens
    const colorCtx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.fromTo(
        outerMaterial,
        {},
        {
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
          outerMaterial,
          {},
          {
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
          outerMaterial,
          {},
          {
            scrollTrigger: {
              trigger: "body",
              start: "top+=3000 top",
              end: "top+=4000 top",
              scrub: true,
              onUpdate: (self) => this.setScrollColors(
                "#fffc41",
                this.colors.jelColor,
                "#fffc41",
                this.colors.jelColor2,
                self.progress,
              ),
            },
          },
        );
    });
    this.contexts.push(colorCtx);

    for (const work of root.children[1].children) {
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
      // The decal is an open cylinder. Culling back faces stops the far wall
      // showing through the open end as mirrored text.
      decalMaterial.side = THREE.FrontSide;
      this.decalMeshes.push(decal);
      // The original scrolled the artwork's UVs on a 120 s loop. Live market
      // cards must stay readable, so the decal is repainted instead.
    }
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
    (this.footerLogo as THREE.Mesh).material = new THREE.MeshStandardMaterial({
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

  private setScrollColors(fromA: string, toA: string, fromB: string, toB: string, progress: number) {
    if (!this.jellyMaterial || !this.jellyOuterMaterial) return;
    const a = new THREE.Color(fromA).convertLinearToSRGB().lerp(new THREE.Color(toA).convertLinearToSRGB(), progress);
    const b = new THREE.Color(fromB).convertLinearToSRGB().lerp(new THREE.Color(toB).convertLinearToSRGB(), progress);
    this.jellyMaterial.color = a;
    this.jellyOuterMaterial.color = b;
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
    setTimeout(() => {
      if (this.destroyed) return;
      this.attractStrength = 20;
      for (const { body } of this.shards) this.setMass(body, 5);
    }, 1300);
    setTimeout(() => {
      if (this.destroyed) return;
      for (const { body } of this.shards) this.setMass(body, 2);
    }, 2600);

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

  /** Fired by the preloader START button. */
  showScene() {
    if (this.introStarted) return;
    this.introStarted = true;
    this.cb.onLockScroll?.(true);

    gsap.to(this.host, { opacity: 1, duration: 0.5, delay: 0.5, ease: "none" });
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
  }

  finishProgress() {
    if (this.finished) return;
    this.finished = true;
    this.worksMode = true;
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
        void this.createFooterSpheres();
      },
    });
  }

  private async createFooterSpheres() {
    if (this.footerReady) return;
    this.footerReady = true;

    const badgeGeometry = new THREE.SphereGeometry(20, 12, 1, 1);
    const badgeMaterial = new THREE.MeshBasicMaterial({ color: 0 });
    this.footerBadge = new THREE.Mesh(badgeGeometry, badgeMaterial);
    this.footerBadge.position.copy(this.footerLogoAnchor);
    this.footerBadge.visible = false;
    this.scene.add(this.footerBadge);

    const loader = this.createGltfLoader();
    const gltf = await loader.loadAsync(ASSET.footerSphere);

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: "body",
        start: "top+=7000 top",
        end: "top+=10000 bottom",
        onEnter: () => {
          this.footerScrolled = true;
        },
        onLeaveBack: () => {
          this.footerScrolled = false;
        },
      });
    });
    this.contexts.push(ctx);

    for (let i = 0; i < 40; i++) {
      const scale = [0.95, 0.8, 0.75, 0.6][Math.floor(Math.random() * 4)];
      const mesh = gltf.scene.clone();
      mesh.position.set(
        this.footerLogoAnchor.x + (Math.random() * 10 - 5),
        this.footerLogoAnchor.y + (Math.random() * 10 - 5),
        this.footerLogoAnchor.z + (Math.random() * 10 - 5),
      );
      mesh.rotation.set(1, 0, 0);
      mesh.scale.set(scale * 12.5, scale * 12.5, scale * 12.5);
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass: 0.5,
        angularDamping: 0.1,
        linearDamping: 0.65,
        fixedRotation: false,
        shape: new CANNON.Sphere(scale),
      });
      body.position.set(
        this.footerLogoAnchor.x + (Math.random() * 10 - 5),
        this.footerLogoAnchor.y + (Math.random() * 10 - 5),
        this.footerLogoAnchor.z + (Math.random() * 10 - 5),
      );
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

    const colliderShape = new CANNON.Sphere(2.2);
    this.footerCollider = new CANNON.Body({ mass: 0 });
    this.footerCollider.addShape(colliderShape);
    this.world.addBody(this.footerCollider);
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
    if (this.footerReady && !this.introStarted) this.updateFooterPhysics();

    this.mixer?.update(delta);

    if (this.jellyMaterial) this.jellyMaterial.time = elapsed;
    if (this.jellyInnerMesh) this.renderJellyPass();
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

    // pointer attractor follows the shard sphere
    if (this.pointerBody && this.pointerShape) {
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
    if (this.footerBadge && this.raycaster) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.footerBadge, true);
      if (hits.length > 0 && this.footerCollider) {
        const point = hits[0].point;
        this.footerCollider.position.set(point.x, point.y, point.z);
      }
    }

    if (this.introStarted || !this.footerScrolled) return;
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

  private renderJellyPass() {
    const mesh = this.jellyInnerMesh;
    const material = this.jellyMaterial;
    if (!mesh || !material) return;
    const previousTone = this.renderer.toneMapping;
    const previousSide = material.side;
    this.renderer.toneMapping = THREE.NoToneMapping;

    mesh.material = this.discard;

    // backside buffer
    this.renderer.setRenderTarget(this.rtJellyBack);
    this.renderer.render(this.scene, this.camera);

    mesh.material = material;
    material.buffer = this.rtJellyBack.texture;
    material.thickness = 1.5;
    material.side = THREE.BackSide;

    this.renderer.setRenderTarget(this.rtJelly);
    this.renderer.render(this.scene, this.camera);

    mesh.material = material;
    material.thickness = 5;
    material.side = previousSide;
    material.buffer = this.rtJelly.texture;

    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = previousTone;
  }

  private renderShardPass() {
    if (this.shards.length === 0) return;
    const discardTarget = this.shards[0];
    const original = discardTarget.mesh.children[0] as THREE.Mesh;
    const originalMaterial = original.material;
    const previousTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    original.material = this.discard;
    this.renderer.setRenderTarget(this.rtShard);
    this.renderer.render(this.scene, this.camera);
    original.material = this.shardMaterial;

    this.shardMaterial.time = this.clock.elapsedTime;
    this.shardMaterial.thickness = 1.3;
    this.shardMaterial.buffer = this.rtShard.texture;
    void originalMaterial;

    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = previousTone;
  }

  private renderWorksPass() {
    if (this.works.length === 0) return;
    const previousTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    for (const mesh of this.worksMeshes) mesh.material = this.discard;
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

    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = previousTone;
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

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private emitProgress(value: number) {
    this.cb.onProgress?.(value);
  }

  // ------------------------------------------------------------- live cards

  /** Repaints the four glass cards with the latest market snapshot. */
  setTickers(cards: TickerCard[]) {
    this.tickerCards = cards;
    this.paintTickers();
  }

  private paintTickers() {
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
      drawTickerCard(canvas, card, this.fontsReadyForCards);
      (material.map as THREE.CanvasTexture).needsUpdate = true;
    });
  }

  // ---------------------------------------------------------- customiser

  setJelColor(value: string) {
    this.colors.jelColor = value;
    if (this.jellyMaterial) {
      this.jellyMaterial.color = new THREE.Color(value).convertLinearToSRGB();
    }
  }

  setJelColor2(value: string) {
    this.colors.jelColor2 = value;
    if (this.jellyOuterMaterial) {
      this.jellyOuterMaterial.color = new THREE.Color(value).convertLinearToSRGB();
    }
  }

  setJelOpacity(value: number) {
    if (this.jellyOuterMaterial) this.jellyOuterMaterial.opacity = value;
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
    this.dracoLoader?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }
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
function drawTickerCard(canvas: HTMLCanvasElement, card: TickerCard, fontsReady: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const ink = "#0b0b0b";
  const display = `${fontsReady ? "DrukMedium, " : ""}"Arial Black", Impact, sans-serif`;
  const REPEATS = 4;
  const UNIT = W / REPEATS;

  ctx.clearRect(0, 0, W, H);
  // Verified from Scene14.glb: Noomo's decal artwork is pure black on a ~70%
  // transparent background (0% white pixels). Keep the band fully transparent
  // so the refracted glass shows through, and paint only black typography --
  // no white or frosted fill.
  // Restore the solid black frame (top/bottom border) the ticker band had.
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, W, 3);
  ctx.fillRect(0, H - 3, W, 3);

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

    // lower row, as on the reference bands: description, a pixel mark, then tags
    ctx.textAlign = "left";
    ctx.font = "600 13px 'IBM Plex Mono', monospace";
    card.blurb.forEach((line, i) => ctx.fillText(line, x0 + 26, 142 + i * 17));
    pixelMark(ctx, x0 + UNIT * 0.56, 134, card.ticker);
    ctx.font = "600 14px 'IBM Plex Mono', monospace";
    const tags = [card.price ? `REF ${card.age.toUpperCase()}` : "NO FEED", "SEALED LIMIT", "ATOMIC SETTLE"];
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
