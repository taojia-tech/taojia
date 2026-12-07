import * as THREE from "three";
import { TOKEN_MARKS } from "@/components/app/token-mark";

interface UvIsland {
  x: number;
  y: number;
}

/**
 * Measured centers of the 6 cube-projected UV islands inside
 * `/landing/models/Sphere_footer_baked.glb` (`1024x1024`, `flipY = false`).
 * Every island has at least ~163px of isotropic safe radius before the UV gutter.
 */
const UV_ISLANDS: readonly UvIsland[] = [
  { x: 169, y: 254 },
  { x: 511, y: 254 },
  { x: 854, y: 257 },
  { x: 168, y: 769 },
  { x: 508, y: 769 },
  { x: 851, y: 773 },
];

const TEX_SIZE = 1024;
const UV_ASPECT_Y = 1.436;
const NOOMO_MARK_RECT = { x: 770, y: 670, w: 165, h: 222 };
const FALLBACK_SPHERE_COLOR = "#c4cff2";
const FALLBACK_MR_COLOR = "rgb(255, 13, 0)";
const MAX_CORNER_RADIUS = 154;
const MAX_AXIS_SPAN = 266;

/** Loads an official token SVG/PNG (adding explicit SVG dimensions for Canvas). */
export async function loadTokenLogo(ticker: string): Promise<HTMLImageElement | null> {
  const src = TOKEN_MARKS[ticker.toUpperCase()];
  if (!src) return null;

  let objectUrl: string | null = null;
  try {
    let url = src;
    if (src.endsWith(".svg")) {
      const response = await fetch(src);
      if (!response.ok) return null;
      const doc = new DOMParser().parseFromString(await response.text(), "image/svg+xml");
      const svg = doc.documentElement;
      const box = svg.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
      const ratio = box && box[2] && box[3] ? box[2] / box[3] : 1;
      svg.setAttribute("width", String(Math.round(512 * Math.max(1, ratio))));
      svg.setAttribute("height", String(Math.round(512 * Math.max(1, 1 / ratio))));
      // spcx.svg is white for dark round badges; tint it aerospace blue for light spheres.
      if (ticker.toUpperCase() === "SPCX") {
        svg.setAttribute("fill", "#005288");
      }
      objectUrl = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }),
      );
      url = objectUrl;
    }

    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/** Computes the largest `(w, h)` box that keeps all corners inside a bounding area. */
export function fitLogoBox(
  natW: number,
  natH: number,
  maxCornerRadius = MAX_CORNER_RADIUS,
  maxWidth = MAX_AXIS_SPAN,
  maxHeight = maxWidth,
): { w: number; h: number } {
  const ratio = natW > 0 && natH > 0 ? natW / natH : 1;
  // Base size along diagonal radius limit: hypot(w/2, h/2) <= maxCornerRadius
  const unitH = (2 * maxCornerRadius) / Math.hypot(ratio, 1);
  let w = unitH * ratio;
  let h = unitH;
  if (w > maxWidth) {
    const k = maxWidth / w;
    w *= k;
    h *= k;
  }
  if (h > maxHeight) {
    const k = maxHeight / h;
    w *= k;
    h *= k;
  }
  return { w, h };
}

function sampleCleanColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fallback: string,
): string {
  try {
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    if (r === 0 && g === 0 && b === 0) return fallback;
    return `rgb(${r}, ${g}, ${b})`;
  } catch {
    return fallback;
  }
}

function makeCleanBaseCanvas(
  sourceImage: CanvasImageSource | undefined,
  fallbackColor: string,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d")!;

  if (sourceImage) {
    ctx.drawImage(sourceImage, 0, 0, TEX_SIZE, TEX_SIZE);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  }

  // Paint out Noomo's baked pixel-O on island #5 with the surrounding surface color.
  ctx.fillStyle = sampleCleanColor(ctx, 745, 760, fallbackColor);
  ctx.fillRect(NOOMO_MARK_RECT.x, NOOMO_MARK_RECT.y, NOOMO_MARK_RECT.w, NOOMO_MARK_RECT.h);
  return canvas;
}

function drawFallbackTicker(ctx: CanvasRenderingContext2D, ticker: string) {
  ctx.fillStyle = "#111827";
  ctx.font = '800 84px "DrukMedium", "Arial Black", Impact, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ticker.toUpperCase(), 0, 0);
}

function buildAlbedoTexture(
  baseCanvas: HTMLCanvasElement,
  ticker: string,
  logo: HTMLImageElement | null,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(baseCanvas, 0, 0);

  const box = logo ? fitLogoBox(logo.naturalWidth, logo.naturalHeight) : null;

  for (const island of UV_ISLANDS) {
    ctx.save();
    ctx.translate(island.x, island.y);
    // Scale first in UV grid axes so 3D patch becomes 1:1, then rotate upright cleanly.
    ctx.scale(1, UV_ASPECT_Y);
    ctx.rotate(-Math.PI / 2);
    if (logo && box) {
      ctx.drawImage(logo, -box.w / 2, -box.h / 2, box.w, box.h);
    } else {
      drawFallbackTicker(ctx, ticker);
    }
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export interface FooterSphereStockSet {
  materials: THREE.MeshStandardMaterial[];
  textures: THREE.Texture[];
}

/**
 * Generates one `MeshStandardMaterial` per stock ticker using the exact official
 * brand SVGs/PNGs from `/tokens/*`, scaled large across each sphere face while
 * preserving the baked pastel ice-blue surface & studio glossiness.
 */
export async function buildFooterSphereStockMaterials(
  baseMaterial: THREE.MeshStandardMaterial,
  tickers: readonly string[],
): Promise<FooterSphereStockSet> {
  const baseColorCanvas = makeCleanBaseCanvas(
    baseMaterial.map?.image as CanvasImageSource | undefined,
    FALLBACK_SPHERE_COLOR,
  );
  const mrImage = (baseMaterial.roughnessMap?.image ?? baseMaterial.metalnessMap?.image) as
    | CanvasImageSource
    | undefined;
  const cleanMrCanvas = makeCleanBaseCanvas(mrImage, FALLBACK_MR_COLOR);

  // Share one clean glossy roughness/metalness map so Noomo's O reflection is gone
  // and true brand colors shine naturally without metalness darkening.
  const sharedMrTex = new THREE.CanvasTexture(cleanMrCanvas);
  sharedMrTex.flipY = false;
  sharedMrTex.colorSpace = THREE.NoColorSpace;
  sharedMrTex.anisotropy = 4;
  sharedMrTex.needsUpdate = true;

  const logos = await Promise.all(tickers.map((ticker) => loadTokenLogo(ticker)));

  const materials: THREE.MeshStandardMaterial[] = [];
  const textures: THREE.Texture[] = [sharedMrTex];

  for (let i = 0; i < tickers.length; i++) {
    const colorTex = buildAlbedoTexture(baseColorCanvas, tickers[i]!, logos[i] ?? null);
    textures.push(colorTex);

    const material = baseMaterial.clone();
    material.map = colorTex;
    material.roughnessMap = sharedMrTex;
    material.metalnessMap = sharedMrTex;
    material.needsUpdate = true;
    materials.push(material);
  }

  return { materials, textures };
}
