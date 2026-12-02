"use client";

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export interface LabsSceneCallbacks {
  onProgress?: (percentage: number) => void;
  onReady?: () => void;
  onScroll?: (progress: number) => void;
  onCursor?: (text: string, blend?: "none" | "difference") => void;
}

const ASSET = {
  hdr: "/labs/hdri/photo_studio_01_1k.hdr",
  sphereTexture: "/labs/hdri/sphere5.png",
  patternTexture: "/labs/textures/paternWhiteBlackBack.jpg",
  whiteTexture: "/labs/textures/whiteTexture.jpg",
  font: "/labs/fonts/Druk_Regular.json",
  model: "/labs/models/Scene14.glb",
};

const TEXT = "NOOMO LABS";

/**
 * Vanilla Three.js port of the Noomo Labs home scene.
 *
 * The original ships as a minified Nuxt component; this class keeps the same
 * order of operations (environment -> flat text -> model -> background sphere)
 * so the composition and camera framing stay identical.
 */
export class LabsScene {
  private readonly host: HTMLElement;
  private readonly cb: LabsSceneCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private readonly rig = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(-2, -2);

  private clock = new THREE.Clock();
  private frameId: number | null = null;
  private disposed = false;

  private model?: THREE.Group;
  private mixer?: THREE.AnimationMixer;
  private pausedActions: THREE.AnimationAction[] = [];
  private jellyAnimation?: THREE.AnimationAction;

  private textMesh?: THREE.Mesh;
  private jellyIn?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private jellyOut?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private backgroundSphere?: THREE.Mesh;

  private cameraAnchor = new THREE.Vector3(0, 0, 20);
  private cameraTarget = new THREE.Vector3(0, 0, 0);

  private works: THREE.Object3D[] = [];
  private words: THREE.Object3D[] = [];
  private scrollTriggers: ScrollTrigger[] = [];

  private jelColor = new THREE.Color("#e392fe");
  private jelColor2 = new THREE.Color("#d357fe");
  private jelOpacity = 1;
  private jelReflectivity = 0.04;

  private hovered: THREE.Object3D | null = null;
  private reducedMotion = false;

  constructor(host: HTMLElement, callbacks: LabsSceneCallbacks = {}) {
    this.host = host;
    this.cb = callbacks;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  async mount(): Promise<void> {
    this.createRenderer();
    this.createCamera();
    this.bindEvents();

    await this.loadEnvironment();
    await this.loadText();
    await this.loadModel();
    await this.loadBackground();

    this.createScrollChoreography();
    this.cb.onProgress?.(100);
    this.cb.onReady?.();
    this.startLoop();
  }

  // ------------------------------------------------------------------ setup

  private createRenderer(): void {
    this.renderer = new THREE.WebGLRenderer({
      powerPreference: "high-performance",
      antialias: true,
      stencil: false,
      depth: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(window.devicePixelRatio > 1 ? 1.5 : 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.host.appendChild(this.renderer.domElement);
  }

  private createCamera(): void {
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.setFocalLength(50);
    this.camera.position.set(0, 0, 300);
    this.rig.add(this.camera);
    this.scene.add(this.rig);
  }

  private bindEvents(): void {
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
  }

  private onResize = (): void => {
    if (!this.camera) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    ScrollTrigger.refresh();
  };

  private onPointerMove = (event: PointerEvent): void => {
    this.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    if (window.innerWidth > 1024) {
      gsap.to(this.rig.rotation, {
        x: ((event.clientY / window.innerHeight) * 2 - 1) / 30,
        y: ((event.clientX / window.innerWidth) * 2 - 1) / 30,
        duration: 0.4,
        ease: "power1.out",
        overwrite: true,
      });
    }
  };

  // ----------------------------------------------------------------- assets

  private async loadEnvironment(): Promise<void> {
    try {
      const hdr = await new RGBELoader().loadAsync(ASSET.hdr);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.environment = hdr;
    } catch (error) {
      console.warn("[labs] HDR environment failed to load", error);
    }
    this.cb.onProgress?.(12);
  }

  private async loadText(): Promise<void> {
    const scale = window.innerWidth > 1024 ? 1 : 0.5;
    try {
      const font = await new Promise<Font>((resolve, reject) => {
        new FontLoader().load(ASSET.font, resolve, undefined, reject);
      });
      const shapes = font.generateShapes(TEXT, 3.2 * scale);
      const geometry = new THREE.ShapeGeometry(shapes);
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      if (box) geometry.translate(-0.5 * (box.max.x - box.min.x), 0, 0);

      const material = new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(-0.1 * scale, -1.5 * scale, -5 * scale);
      this.scene.add(mesh);
      this.textMesh = mesh;
    } catch (error) {
      console.warn("[labs] font failed to load", error);
    }
    this.cb.onProgress?.(24);
  }

  private async loadModel(): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(ASSET.model);
    const root = gltf.scene;
    this.model = root;
    this.scene.add(root);

    // Root order from Scene14.glb:
    // 0 camera target, 1 works, 2 text empty, 3 sphere empty, 4 jellyfish,
    // 5 words, 6 footer spheres, 7 camera anchor, 8 footer logo.
    const children = root.children;
    const cameraAnchorNode = children[7];
    const cameraTargetNode = children[0];
    if (cameraAnchorNode) this.cameraAnchor.copy(cameraAnchorNode.position);
    if (cameraTargetNode) this.cameraTarget.copy(cameraTargetNode.position);

    const jellyRoot = children[4]?.children?.[0];
    if (jellyRoot) {
      this.jellyIn = (jellyRoot.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>) ?? undefined;
      this.jellyOut = (jellyRoot.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>) ?? undefined;
      this.applyJellyMaterials();
    }

    this.works = children[1]?.children ?? [];
    this.words = children[5]?.children ?? [];
    for (const item of this.works) {
      const shape = item.children[0];
      if (shape) this.works.push(shape);
    }
    // Hide reveal-only objects until the intro finishes.
    for (const item of [...this.works, ...this.words]) item.visible = false;

    if (children[8]) children[8].visible = false;
    if (children[6]) {
      const footerSpheres = children[6];
      footerSpheres.scale.set(footerSpheres.scale.x * 1.2, footerSpheres.scale.y * 1.2, footerSpheres.scale.z * 1.2);
    }

    const clips = gltf.animations ?? [];
    if (clips.length) {
      this.mixer = new THREE.AnimationMixer(root);
      this.pausedActions = [];
      clips.forEach((clip, index) => {
        const action = this.mixer!.clipAction(clip);
        action.reset().play();
        if (index === 2) {
          action.paused = false;
          this.jellyAnimation = action;
        } else {
          action.paused = true;
          this.pausedActions.push(action);
        }
      });
    }

    this.cb.onProgress?.(80);
  }

  private applyJellyMaterials(): void {
    const inner = this.jellyIn;
    if (inner) {
      const material = new THREE.MeshPhysicalMaterial({
        color: this.jelColor.clone(),
        transmission: 1,
        thickness: 1.4,
        ior: 1.34,
        roughness: 0.12,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        attenuationColor: this.jelColor.clone(),
        attenuationDistance: 1.1,
        envMapIntensity: 1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: this.jelOpacity,
        depthWrite: false,
      });
      inner.material = material;
      inner.renderOrder = 2;
    }

    const outer = this.jellyOut;
    if (outer) {
      const material = new THREE.MeshPhysicalMaterial({
        color: this.jelColor2.clone(),
        transmission: 0.65,
        thickness: 0.5,
        ior: 1.3,
        roughness: 0.25,
        metalness: 0,
        clearcoat: 0.6,
        attenuationColor: this.jelColor2.clone(),
        attenuationDistance: 2,
        envMapIntensity: 1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: this.jelOpacity,
        depthWrite: false,
      });
      outer.material = material;
      outer.renderOrder = 3;
    }
    this.applyReflectivity();
  }

  private applyReflectivity(): void {
    // "Reflectivity" in the panel maps to how polished the jelly surface looks.
    const roughness = THREE.MathUtils.clamp(1 - this.jelReflectivity * 1.2, 0.02, 1);
    for (const mesh of [this.jellyIn, this.jellyOut]) {
      if (mesh?.material) mesh.material.roughness = roughness;
    }
  }

  private async loadBackground(): Promise<void> {
    const loader = new THREE.TextureLoader();
    try {
      const [sphereTexture, pattern, white] = await Promise.all([
        loader.loadAsync(ASSET.sphereTexture),
        loader.loadAsync(ASSET.patternTexture),
        loader.loadAsync(ASSET.whiteTexture),
      ]);
      sphereTexture.colorSpace = THREE.SRGBColorSpace;
      sphereTexture.mapping = THREE.EquirectangularReflectionMapping;
      pattern.colorSpace = THREE.SRGBColorSpace;
      pattern.wrapS = pattern.wrapT = THREE.RepeatWrapping;
      pattern.repeat.set(100, 100);
      white.colorSpace = THREE.SRGBColorSpace;
      white.wrapS = white.wrapT = THREE.RepeatWrapping;
      white.repeat.set(100, 100);

      const geometry = new THREE.SphereGeometry(80, 64, 64);
      // lightMap samples uv1 in three; mirror the uv set.
      if (geometry.attributes.uv) geometry.setAttribute("uv1", geometry.attributes.uv);
      const material = new THREE.MeshStandardMaterial({
        map: sphereTexture,
        side: THREE.BackSide,
        lightMap: pattern,
        lightMapIntensity: 1,
        envMap: white,
        envMapIntensity: 1,
        transparent: false,
      });
      const sphere = new THREE.Mesh(geometry, material);
      const scale = 0.6;
      sphere.scale.set(scale, scale, scale);
      this.scene.add(sphere);
      this.backgroundSphere = sphere;
    } catch (error) {
      console.warn("[labs] background textures failed to load", error);
    }
    this.cb.onProgress?.(92);
  }

  private createScrollChoreography(): void {
    const body = document.body;

    if (this.textMesh) {
      const text = this.textMesh;
      this.scrollTriggers.push(
        ScrollTrigger.create({
          trigger: body,
          start: "top top",
          end: "top+=900 top",
          scrub: true,
          onUpdate: (self) => {
            text.position.y = THREE.MathUtils.lerp(-1.5, 0, self.progress);
            text.position.x = THREE.MathUtils.lerp(-0.1, -15, self.progress);
          },
          onLeave: () => {
            text.visible = false;
          },
          onEnterBack: () => {
            text.visible = true;
          },
        }),
      );
    }

    if (this.mixer && this.pausedActions.length) {
      const actions = this.pausedActions;
      this.scrollTriggers.push(
        ScrollTrigger.create({
          trigger: body,
          start: "top top",
          end: "top+=10500 bottom",
          scrub: true,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            for (const action of actions) action.time = 25 * self.progress;
            this.cb.onScroll?.(self.progress);
          },
        }),
      );
    }

    // Jellyfish colour journey (same stops as the original).
    const stops = [
      { start: "top top", end: "top+=1000 top", from: this.jelColor.clone(), to: new THREE.Color("#baf6fc"), from2: this.jelColor2.clone(), to2: new THREE.Color("#0061ff") },
      { start: "top+=2000 top", end: "top+=3000 top", from: new THREE.Color("#baf6fc"), to: new THREE.Color("#fffc41"), from2: new THREE.Color("#0061ff"), to2: new THREE.Color("#fffc41") },
      { start: "top+=3000 top", end: "top+=4000 top", from: new THREE.Color("#fffc41"), to: this.jelColor.clone(), from2: new THREE.Color("#fffc41"), to2: this.jelColor2.clone() },
    ];
    for (const stop of stops) {
      this.scrollTriggers.push(
        ScrollTrigger.create({
          trigger: body,
          start: stop.start,
          end: stop.end,
          scrub: true,
          onUpdate: (self) => {
            this.setJelColor(this.colorToHex(stop.from.clone().lerp(stop.to, self.progress)), { fromStop: true });
            this.setJelColor2(this.colorToHex(stop.from2.clone().lerp(stop.to2, self.progress)), { fromStop: true });
          },
        }),
      );
    }
  }

  private colorToHex(color: THREE.Color): string {
    return `#${color.getHexString()}`;
  }

  // ------------------------------------------------------------------ intro

  /** Called after the hold-to-enter progress completes. */
  enter(): void {
    const target = this.cameraTarget;
    this.rig.position.copy(target);

    const desired = this.cameraAnchor.clone().sub(target);
    if (desired.length() < 0.001 || desired.length() > 120) desired.set(0, 0, 20);

    const camera = this.camera;
    gsap.to(camera.position, {
      x: desired.x,
      y: desired.y,
      z: desired.z,
      duration: this.reducedMotion ? 0.01 : 2,
      ease: "power2.inOut",
      onComplete: () => {
        camera.lookAt(0, 0, 0);
        for (const item of this.works) item.visible = true;
        for (const item of this.words) item.visible = true;
      },
    });
  }

  /** Called when the user leaves the intro overlay. */
  setSceneVisibleOnCanvas(visible: boolean): void {
    this.host.style.opacity = visible ? "1" : "0";
  }

  // -------------------------------------------------------------- live edits

  setJelColor(hex: string, options: { fromStop?: boolean } = {}): void {
    if (!options.fromStop) this.jelColor.set(hex);
    this.jellyIn?.material.color.set(hex);
    if (this.jellyIn?.material) this.jellyIn.material.attenuationColor.set(hex);
  }

  setJelColor2(hex: string, options: { fromStop?: boolean } = {}): void {
    if (!options.fromStop) this.jelColor2.set(hex);
    this.jellyOut?.material.color.set(hex);
    if (this.jellyOut?.material) this.jellyOut.material.attenuationColor.set(hex);
  }

  setJelOpacity(value: number): void {
    this.jelOpacity = value;
    if (this.jellyIn?.material) this.jellyIn.material.opacity = value;
    if (this.jellyOut?.material) this.jellyOut.material.opacity = value;
  }

  setJelReflectivity(value: number): void {
    this.jelReflectivity = value;
    this.applyReflectivity();
  }

  // ------------------------------------------------------------------- loop

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed) return;
      const delta = this.clock.getDelta();
      this.mixer?.update(delta);
      this.updateHover();
      if (this.backgroundSphere) this.backgroundSphere.rotation.y += delta * 0.01;
      this.renderer.render(this.scene, this.camera);
      this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private updateHover(): void {
    if (!this.model || this.reducedMotion) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const shapes = this.works.filter((child) => (child as THREE.Mesh).isMesh);
    const hits = this.raycaster.intersectObjects(shapes, true);
    if (hits.length > 0) {
      const object = hits[0]!.object;
      if (this.hovered !== object) {
        this.hovered = object;
        this.cb.onCursor?.("View<br>Case");
      }
    } else if (this.hovered) {
      this.hovered = null;
      this.cb.onCursor?.("");
    }
  }

  // ---------------------------------------------------------------- cleanup

  dispose(): void {
    this.disposed = true;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);
    for (const trigger of this.scrollTriggers) trigger.kill();
    this.scrollTriggers = [];
    this.mixer?.stopAllAction();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}