import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TOKEN_MARKS } from "@/components/app/token-mark";
import { fitLogoBox, loadTokenLogo } from "./footerSphereLogos";

export interface CrystalTokenSet {
  /** Shared cloneable 3D logo group per ticker (normalized inside a 1x1x0.24 box). */
  templates: ReadonlyMap<string, THREE.Group>;
  /** Smoothly transitions crystal emblems from calm B&W monochrome (0) to full contrast/color (1). */
  setCharge: (progress: number) => void;
  dispose: () => void;
}

interface ChargeableMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  idleColor: THREE.Color;
  activeColor: THREE.Color;
  idleEmissive: number;
  activeEmissive: number;
  idleRoughness: number;
  activeRoughness: number;
}

const EXTRUDE_DEPTH = 14;
const BEVEL_SIZE = 0.8;
const BEVEL_THICKNESS = 1.2;

/**
 * Reverses triangle winding after mirroring Y so `FrontSide` extrusion faces stay outward.
 */
function flipYAndNormalizeWinding(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIndexed.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 3) {
    pos.setY(i, -pos.getY(i));
    pos.setY(i + 1, -pos.getY(i + 1));
    pos.setY(i + 2, -pos.getY(i + 2));

    // Swap vertex 1 and 2 across all attributes to restore CCW winding.
    for (const attrName of Object.keys(nonIndexed.attributes)) {
      const attr = nonIndexed.getAttribute(attrName) as THREE.BufferAttribute;
      const itemSize = attr.itemSize;
      for (let k = 0; k < itemSize; k += 1) {
        const a = attr.array[(i + 1) * itemSize + k];
        const b = attr.array[(i + 2) * itemSize + k];
        (attr.array as Float32Array)[(i + 1) * itemSize + k] = b;
        (attr.array as Float32Array)[(i + 2) * itemSize + k] = a;
      }
      attr.needsUpdate = true;
    }
  }
  if (geo.index) geo.dispose();
  nonIndexed.deleteAttribute("uv");
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function resolveTokenPalette(rawColor: THREE.Color, ticker: string): { hex: string; emissiveIntensity: number } {
  const hex = `#${rawColor.getHexString()}`;
  const symbol = ticker.toUpperCase();
  if (hex === "#ffffff" && symbol === "SPCX") return { hex: "#1b74b0", emissiveIntensity: 0.12 };
  if (symbol === "QQQ") return { hex: "#2f57b8", emissiveIntensity: 0.12 };
  // Soften dark monochrome marks slightly to keep contrast restrained inside glass.
  if (hex === "#000000" || hex === "#1a1a1a") return { hex: "#2d3646", emissiveIntensity: 0.08 };
  return { hex, emissiveIntensity: 0.12 };
}

function toMonochromeInk(color: THREE.Color): THREE.Color {
  // Calm misty slate grayscale so idle emblems blend quietly into the frosted crystals.
  const lum = 0.299 * color.r + 0.587 * color.g + 0.114 * color.b;
  const v = THREE.MathUtils.lerp(0.34, 0.62, lum);
  return new THREE.Color(v, v * 1.02, v * 1.05);
}

function buildExtrudedSvgLogo(
  svgText: string,
  ticker: string,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  chargeables: ChargeableMaterialEntry[],
): THREE.Group | null {
  const loader = new SVGLoader();
  const parsed = loader.parse(svgText);
  const buckets = new Map<string, { list: THREE.BufferGeometry[]; emissiveIntensity: number }>();

  for (const path of parsed.paths) {
    const style = path.userData?.style as { fill?: string; fillOpacity?: number } | undefined;
    if (!style || style.fill === "none" || style.fill === "transparent" || style.fillOpacity === 0) {
      continue;
    }
    const shapes = path.toShapes();
    if (shapes.length === 0) continue;

    const { hex, emissiveIntensity } = resolveTokenPalette(path.color, ticker);
    let bucket = buckets.get(hex);
    if (!bucket) {
      bucket = { list: [], emissiveIntensity };
      buckets.set(hex, bucket);
    }

    for (const shape of shapes) {
      const raw = new THREE.ExtrudeGeometry(shape, {
        depth: EXTRUDE_DEPTH,
        bevelEnabled: true,
        bevelThickness: BEVEL_THICKNESS,
        bevelSize: BEVEL_SIZE,
        bevelSegments: 1,
        curveSegments: 5,
      });
      bucket.list.push(flipYAndNormalizeWinding(raw));
    }
  }

  if (buckets.size === 0) return null;

  const group = new THREE.Group();
  const fullBox = new THREE.Box3();
  const partEntries: Array<{ geo: THREE.BufferGeometry; hex: string; emissiveIntensity: number }> = [];

  for (const [hex, { list, emissiveIntensity }] of buckets.entries()) {
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    merged.computeBoundingBox();
    if (merged.boundingBox) fullBox.union(merged.boundingBox);
    partEntries.push({ geo: merged, hex, emissiveIntensity });
  }

  if (partEntries.length === 0 || fullBox.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  fullBox.getSize(size);
  fullBox.getCenter(center);

  const xySpan = Math.max(size.x, size.y, 1e-4);
  const scaleXY = 1 / xySpan;
  const scaleZ = size.z > 1e-4 ? 0.26 / size.z : 1;

  for (const { geo, hex, emissiveIntensity } of partEntries) {
    geo.translate(-center.x, -center.y, -center.z);
    geo.scale(scaleXY, scaleXY, scaleZ);
    geo.computeVertexNormals();
    geometries.push(geo);

    const activeColor = new THREE.Color(hex);
    const idleColor = toMonochromeInk(activeColor);
    const mat = new THREE.MeshStandardMaterial({
      color: idleColor.clone(),
      emissive: idleColor.clone(),
      emissiveIntensity: 0.03,
      metalness: 0.36,
      roughness: 0.42,
      envMapIntensity: 1.15,
    });
    materials.push(mat);
    chargeables.push({
      mat,
      idleColor,
      activeColor,
      idleEmissive: 0.03,
      activeEmissive: emissiveIntensity,
      idleRoughness: 0.42,
      activeRoughness: 0.28,
    });
    group.add(new THREE.Mesh(geo, mat));
  }

  return group;
}

function buildRasterCoinLogo(
  ticker: string,
  image: HTMLImageElement | null,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[],
  chargeables: ChargeableMaterialEntry[],
): THREE.Group {
  const group = new THREE.Group();

  const rimGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.16, 24);
  rimGeo.rotateX(Math.PI / 2);
  geometries.push(rimGeo);

  const idleRim = new THREE.Color("#737d8f");
  const activeRim = new THREE.Color("#c97e65");
  const rimMat = new THREE.MeshStandardMaterial({
    color: idleRim.clone(),
    emissive: idleRim.clone(),
    emissiveIntensity: 0.03,
    metalness: 0.48,
    roughness: 0.4,
    envMapIntensity: 1.15,
  });
  materials.push(rimMat);
  chargeables.push({
    mat: rimMat,
    idleColor: idleRim,
    activeColor: activeRim,
    idleEmissive: 0.03,
    activeEmissive: 0.12,
    idleRoughness: 0.4,
    activeRoughness: 0.28,
  });
  group.add(new THREE.Mesh(rimGeo, rimMat));

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(size * 0.35, size * 0.3, 12, size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "#cbd8f0");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (image) {
    const box = fitLogoBox(image.naturalWidth, image.naturalHeight, size * 0.34, size * 0.62, size * 0.62);
    ctx.drawImage(image, (size - box.w) * 0.5, (size - box.h) * 0.5, box.w, box.h);
  } else {
    ctx.fillStyle = "#141923";
    ctx.font = '800 68px "DrukMedium", "Arial Black", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ticker.toUpperCase(), size * 0.5, size * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  textures.push(tex);

  const idleFace = new THREE.Color("#939cad");
  const activeFace = new THREE.Color("#ebeff7");
  const faceMat = new THREE.MeshStandardMaterial({
    color: idleFace.clone(),
    map: tex,
    emissive: new THREE.Color("#ffffff"),
    emissiveMap: tex,
    emissiveIntensity: 0.0,
    metalness: 0.22,
    roughness: 0.4,
    envMapIntensity: 1.1,
  });
  materials.push(faceMat);
  chargeables.push({
    mat: faceMat,
    idleColor: idleFace,
    activeColor: activeFace,
    idleEmissive: 0.0,
    activeEmissive: 0.1,
    idleRoughness: 0.4,
    activeRoughness: 0.28,
  });

  const faceGeo = new THREE.CircleGeometry(0.43, 24);
  geometries.push(faceGeo);

  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.z = 0.083;
  group.add(front);

  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.z = -0.083;
  back.rotation.y = Math.PI;
  group.add(back);

  return group;
}

/**
 * Builds one shared cloneable 3D stock emblem per ticker (extruded 3D SVG paths for vector
 * brand marks and beveled metallic medallions for raster marks such as ANT).
 */
export async function buildCrystalTokenSet(tickers: readonly string[]): Promise<CrystalTokenSet> {
  const templates = new Map<string, THREE.Group>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const chargeables: ChargeableMaterialEntry[] = [];

  await Promise.all(
    tickers.map(async (rawTicker) => {
      const ticker = rawTicker.toUpperCase();
      const src = TOKEN_MARKS[ticker];
      let built: THREE.Group | null = null;

      if (src?.endsWith(".svg")) {
        try {
          const response = await fetch(src);
          if (response.ok) {
            built = buildExtrudedSvgLogo(await response.text(), ticker, geometries, materials, chargeables);
          }
        } catch {
          // Fall back to minted coin medallion below.
        }
      }

      if (!built) {
        const img = await loadTokenLogo(ticker);
        built = buildRasterCoinLogo(ticker, img, geometries, materials, textures, chargeables);
      }

      templates.set(ticker, built);
    }),
  );

  const setCharge = (progress: number) => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    const t = p * p * (3 - 2 * p);
    for (const entry of chargeables) {
      entry.mat.color.copy(entry.idleColor).lerp(entry.activeColor, t);
      if (entry.mat.emissiveMap === null) {
        entry.mat.emissive.copy(entry.idleColor).lerp(entry.activeColor, t);
      }
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(entry.idleEmissive, entry.activeEmissive, t);
      entry.mat.roughness = THREE.MathUtils.lerp(entry.idleRoughness, entry.activeRoughness, t);
    }
  };
  setCharge(0);

  return {
    templates,
    setCharge,
    dispose: () => {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}
