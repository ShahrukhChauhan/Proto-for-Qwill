import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FLAVOURS, SHEET_URL, clamp, hexWithAlpha, mixHex, seededRand } from './data';

export const BH = (849 + 8) / (403 + 8); // ~2.085158

export interface BarState {
  x: number;
  y: number;
  h: number;
  rz: number;
  ry: number;
  rx: number;
  z: number;
  op: number;
  sx: number;
  sy: number;
  shadow: number;
}

interface FlavourTextures {
  front: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
}

interface BarInstance {
  group: THREE.Group;
  frontMesh: THREE.Mesh;
  backMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  frontMat: THREE.MeshPhysicalMaterial;
  backMat: THREE.MeshPhysicalMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  flavourIdx: number;
  barIndex: number;
}

function buildWrapperGeometries(): { frontGeo: THREE.PlaneGeometry; backGeo: THREE.PlaneGeometry } {
  const frontGeo = new THREE.PlaneGeometry(1, BH, 30, 64);
  const backGeo = new THREE.PlaneGeometry(1, BH, 30, 64);

  const fPos = frontGeo.attributes.position;
  const fUv = frontGeo.attributes.uv;
  const bPos = backGeo.attributes.position;
  const bUv = backGeo.attributes.uv;

  const CR = 0.062;
  const count = fPos.count;

  for (let i = 0; i < count; i++) {
    const u = fUv.getX(i);
    const v = fUv.getY(i);
    const ex = Math.abs(2 * u - 1);
    const ev = Math.min(v, 1 - v);

    let z: number;
    if (ev < CR) {
      z = 0.006 + 0.006 * Math.abs(Math.sin(u * Math.PI * 34));
    } else {
      const across = Math.pow(Math.max(0, 1 - Math.pow(ex, 2.6)), 0.62);
      const along = Math.pow(clamp((ev - CR) / 0.11, 0, 1), 0.7);
      z = 0.012 + 0.118 * across * along + 0.004 * Math.sin(23 * u + 31 * v) * across;
    }

    fPos.setZ(i, z);
    bPos.setZ(i, -z);
    bUv.setX(i, 1 - u);
  }

  // Reverse triangle winding on backGeo so normals face outward (-Z)
  const bIdx = backGeo.index;
  if (bIdx) {
    const arr = bIdx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    bIdx.needsUpdate = true;
  }

  frontGeo.computeVertexNormals();
  backGeo.computeVertexNormals();

  return { frontGeo, backGeo };
}

function createShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(30,18,40,0.55)');
  grad.addColorStop(0.55, 'rgba(30,18,40,0.22)');
  grad.addColorStop(1, 'rgba(30,18,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildFlavourTextures(
  sheetImg: HTMLImageElement,
  flavourIdx: number,
  maxAniso: number
): FlavourTextures {
  const f = FLAVOURS[flavourIdx];
  const [bx, by, bw, bh] = f.box;
  const W = Math.round((bw + 8) * 1.5 * 0.75);
  const H = Math.round(W * BH);
  const scale = sheetImg.naturalWidth / 2688;
  const sx = (bx - 4) * scale;
  const sy = (by - 4) * scale;
  const sw = (bw + 8) * scale;
  const sh = (bh + 8) * scale;

  // Front texture
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = W;
  frontCanvas.height = H;
  const fCtx = frontCanvas.getContext('2d')!;
  fCtx.drawImage(sheetImg, sx, sy, sw, sh, 0, 0, W, H);
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = Math.min(8, maxAniso);

  // Back texture
  const backCanvas = document.createElement('canvas');
  backCanvas.width = W;
  backCanvas.height = H;
  const bCtx = backCanvas.getContext('2d')!;

  // 1. Mirrored silhouette + crimp shading
  bCtx.save();
  bCtx.translate(W, 0);
  bCtx.scale(-1, 1);
  bCtx.drawImage(sheetImg, sx, sy, sw, sh, 0, 0, W, H);
  bCtx.restore();

  // 2. Colour fill inside silhouette
  bCtx.globalCompositeOperation = 'source-atop';
  const sealH = 0.075 * H;
  bCtx.fillStyle = hexWithAlpha(f.color, 0.9);
  bCtx.fillRect(0, sealH, W, H - 2 * sealH);

  bCtx.fillStyle = hexWithAlpha(f.color, 0.35);
  bCtx.fillRect(0, 0, W, sealH);
  bCtx.fillRect(0, H - sealH, W, sealH);

  // 3. Horizontal sheen gradient
  const sheen = bCtx.createLinearGradient(0, 0, W, 0);
  sheen.addColorStop(0, 'rgba(0,0,0,0.10)');
  sheen.addColorStop(0.28, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0)');
  sheen.addColorStop(0.8, 'rgba(0,0,0,0.04)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
  bCtx.fillStyle = sheen;
  bCtx.fillRect(0, 0, W, H);

  // 4. Text & nutrition panel
  bCtx.globalCompositeOperation = 'source-over';
  const ink = mixHex(f.color, '#1c1a1f', 0.78);

  bCtx.fillStyle = ink;
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.font = `400 ${0.085 * W}px "Archivo Black", sans-serif`;
  bCtx.fillText('STRIDE', W * 0.5, H * 0.15);

  bCtx.font = `500 ${0.042 * W}px "DM Mono", monospace`;
  bCtx.fillText(`${f.name.toUpperCase()} · 50 G`, W * 0.5, H * 0.185);

  // Nutrition panel
  const px = 0.15 * W;
  const py = 0.215 * H;
  const pw = 0.7 * W;
  const ph = 0.36 * H;
  drawRoundedRect(bCtx, px, py, pw, ph, 0.03 * W);
  bCtx.fillStyle = 'rgba(255,255,255,0.92)';
  bCtx.fill();

  const innerLeft = 0.19 * W;
  const innerRight = 0.81 * W;
  const innerW = innerRight - innerLeft;

  bCtx.fillStyle = ink;
  bCtx.textAlign = 'left';
  bCtx.textBaseline = 'alphabetic';
  bCtx.font = `400 ${0.058 * W}px "Archivo Black", sans-serif`;
  bCtx.fillText('NUTRITION', innerLeft, 0.258 * H);

  bCtx.font = `400 ${0.032 * W}px "DM Mono", monospace`;
  bCtx.fillText('Serving size 1 bar (50 g)', innerLeft, 0.285 * H);

  // Solid rule
  bCtx.fillRect(innerLeft, 0.298 * H, innerW, Math.max(1.5, 0.0025 * H));

  const rows: [string, string, number][] = [
    ['Calories', '210', 500],
    ['Protein', '12 g', 500],
    ['Total fat', '9 g', 400],
    ['Carbohydrate', '22 g', 400],
    ['Fibre', '6 g', 400],
    ['Sugars', '8 g', 400],
    ['Salt', '0.2 g', 400],
  ];

  rows.forEach(([label, val, weight], idx) => {
    const ry = (0.332 + idx * 0.034) * H;
    bCtx.fillStyle = ink;
    bCtx.font = `${weight} ${0.033 * W}px "DM Mono", monospace`;
    bCtx.textAlign = 'left';
    bCtx.fillText(label, innerLeft, ry);
    bCtx.textAlign = 'right';
    bCtx.fillText(val, innerRight, ry);
    if (idx < rows.length - 1) {
      bCtx.fillStyle = 'rgba(28,26,31,0.16)';
      bCtx.fillRect(innerLeft, ry + 0.011 * H, innerW, 1);
    }
  });

  // Ingredients
  bCtx.fillStyle = ink;
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.font = `500 ${0.036 * W}px "DM Mono", monospace`;
  bCtx.fillText('INGREDIENTS', W * 0.5, 0.62 * H);

  bCtx.font = `400 ${0.034 * W}px "DM Mono", monospace`;
  const ingLines = wrapTextLines(bCtx, f.ingredients, 0.7 * W);
  ingLines.forEach((line, idx) => {
    bCtx.fillText(line, W * 0.5, (0.648 + idx * 0.022) * H);
  });

  // Barcode card
  const bcW = 0.48 * W;
  const bcH = 0.112 * H;
  const bcX = (W - bcW) * 0.5;
  const bcY = 0.735 * H;
  drawRoundedRect(bCtx, bcX, bcY, bcW, bcH, 0.02 * W);
  bCtx.fillStyle = 'rgba(255,255,255,0.92)';
  bCtx.fill();

  const rand = seededRand(flavourIdx * 131 + 17);
  bCtx.fillStyle = ink;
  let curX = bcX + 0.08 * bcW;
  const barEndX = bcX + 0.92 * bcW;
  const barTop = bcY + 0.14 * bcH;
  const barH = 0.54 * bcH;
  while (curX < barEndX) {
    const bwBar = (0.012 + rand() * 0.028) * bcW;
    const gap = (0.01 + rand() * 0.022) * bcW;
    if (curX + bwBar <= barEndX) {
      bCtx.fillRect(curX, barTop, bwBar, barH);
    }
    curX += bwBar + gap;
  }

  bCtx.font = `400 ${0.026 * W}px "DM Mono", monospace`;
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('5 060812 340129', W * 0.5, bcY + 0.84 * bcH);

  // Footer
  bCtx.font = `500 ${0.034 * W}px "DM Mono", monospace`;
  bCtx.fillText('PRESSED, NOT BAKED', W * 0.5, 0.885 * H);

  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.colorSpace = THREE.SRGBColorSpace;
  backTex.anisotropy = Math.min(8, maxAniso);

  return { front: frontTex, back: backTex };
}

export class BarEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private frontGeo: THREE.PlaneGeometry;
  private backGeo: THREE.PlaneGeometry;
  private shadowGeo: THREE.PlaneGeometry;
  private shadowTex: THREE.CanvasTexture;
  private pool: BarInstance[] = [];
  private traveller: BarInstance;
  private textures: FlavourTextures[] = [];
  private ready = false;
  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private raycaster = new THREE.Raycaster();
  private pointerVec = new THREE.Vector2();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.pmrem.dispose();

    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(-0.6, 0.9, 1.4);
    this.scene.add(key);

    this.camera = new THREE.PerspectiveCamera(45, this.vw / Math.max(1, this.vh), 10, 8800);
    this.updateCameraAndSize();

    const { frontGeo, backGeo } = buildWrapperGeometries();
    this.frontGeo = frontGeo;
    this.backGeo = backGeo;
    this.shadowGeo = new THREE.PlaneGeometry(1.25, 1.04 * BH);
    this.shadowTex = createShadowTexture();

    // Create 11 pool bars + 1 traveller bar
    for (let i = 0; i < 11; i++) {
      this.pool.push(this.createBarInstance());
    }
    this.traveller = this.createBarInstance();

    document.body.classList.add('gl');
  }

  private createBarInstance(): BarInstance {
    const frontMat = new THREE.MeshPhysicalMaterial({
      transparent: true,
      alphaTest: 0.5,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });
    const backMat = new THREE.MeshPhysicalMaterial({
      transparent: true,
      alphaTest: 0.5,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });

    const frontMesh = new THREE.Mesh(this.frontGeo, frontMat);
    const backMesh = new THREE.Mesh(this.backGeo, backMat);
    const shadowMesh = new THREE.Mesh(this.shadowGeo, shadowMat);
    shadowMesh.renderOrder = -1;

    const group = new THREE.Group();
    group.rotation.order = 'ZYX';
    group.add(frontMesh, backMesh);
    group.visible = false;
    shadowMesh.visible = false;

    this.scene.add(group);
    this.scene.add(shadowMesh);

    return {
      group,
      frontMesh,
      backMesh,
      shadowMesh,
      frontMat,
      backMat,
      shadowMat,
      flavourIdx: -1,
      barIndex: 0,
    };
  }

  async loadAssets(): Promise<void> {
    const imgPromise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (e) => reject(e);
      img.src = SHEET_URL;
    });

    const fontsPromise = Promise.all([
      document.fonts.load('400 100px "Archivo Black"'),
      document.fonts.load('400 100px "DM Mono"'),
      document.fonts.load('500 100px "DM Mono"'),
      document.fonts.load('700 100px "Inter"'),
    ]).catch(() => undefined);

    const [sheetImg] = await Promise.all([imgPromise, fontsPromise]);
    if (this.disposed) return;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = FLAVOURS.map((_, idx) => buildFlavourTextures(sheetImg, idx, maxAniso));
    this.ready = true;
  }

  isReady(): boolean {
    return this.ready;
  }

  updateCameraAndSize(): { vw: number; vh: number } {
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.canvas.style.height = `${this.vh}px`;

    const dpr =
      this.vw < 820
        ? Math.min(window.devicePixelRatio || 1, 1.75)
        : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.vw, this.vh, false);

    const D = clamp(1500 * Math.min(this.vw / 1440, this.vh / 900), 1000, 2200);
    const fov = 2 * Math.atan(this.vh / 2 / D) * (180 / Math.PI);
    this.camera.fov = fov;
    this.camera.aspect = this.vw / Math.max(1, this.vh);
    this.camera.near = 10;
    this.camera.far = 4 * D;
    this.camera.position.set(0, 0, D);
    this.camera.updateProjectionMatrix();

    return { vw: this.vw, vh: this.vh };
  }

  private setBarFlavour(bar: BarInstance, flavourIdx: number) {
    if (!this.ready || bar.flavourIdx === flavourIdx) return;
    const tex = this.textures[flavourIdx];
    if (!tex) return;
    bar.frontMat.map = tex.front;
    bar.frontMat.needsUpdate = true;
    bar.backMat.map = tex.back;
    bar.backMat.needsUpdate = true;
    bar.flavourIdx = flavourIdx;
  }

  private placeBar(bar: BarInstance, state: BarState | null, flavourIdx: number, barIndex: number) {
    if (!this.ready || !state || state.op <= 0.01) {
      bar.group.visible = false;
      bar.shadowMesh.visible = false;
      return;
    }

    this.setBarFlavour(bar, flavourIdx);
    bar.barIndex = barIndex;
    bar.frontMesh.userData.barIndex = barIndex;
    bar.backMesh.userData.barIndex = barIndex;

    const s = state.h / BH;
    const worldX = state.x - this.vw / 2;
    const worldY = this.vh / 2 - state.y;

    bar.group.position.set(worldX, worldY, state.z);
    bar.group.scale.set(s * state.sx, s * state.sy, s);
    bar.group.rotation.set(
      (state.rx * Math.PI) / 180,
      (state.ry * Math.PI) / 180,
      (-state.rz * Math.PI) / 180
    );
    bar.group.visible = true;

    bar.frontMat.opacity = state.op;
    bar.backMat.opacity = state.op;
    // Scale alphaTest with opacity so silhouette edges stay crisp while fading smoothly to 0
    const alphaT = 0.5 * state.op;
    bar.frontMat.alphaTest = alphaT;
    bar.backMat.alphaTest = alphaT;

    // Contact shadow behind bar
    if (state.shadow > 0.01) {
      const cosRy = Math.abs(Math.cos((state.ry * Math.PI) / 180));
      const shadowWScale = Math.max(0.3, cosRy);
      bar.shadowMesh.position.set(
        worldX,
        worldY - 0.05 * state.h,
        state.z - 0.32 * state.h
      );
      bar.shadowMesh.rotation.set(0, 0, (-state.rz * Math.PI) / 180);
      bar.shadowMesh.scale.set(s * state.sx * shadowWScale, s * state.sy, 1);
      bar.shadowMat.opacity = 0.5 * state.op * state.shadow;
      bar.shadowMesh.visible = true;
    } else {
      bar.shadowMesh.visible = false;
    }
  }

  updatePoolBar(poolSlot: number, state: BarState | null, flavourIdx: number, barIndex: number) {
    if (poolSlot < 0 || poolSlot >= this.pool.length) return;
    this.placeBar(this.pool[poolSlot], state, flavourIdx, barIndex);
  }

  updateTraveller(state: BarState | null, flavourIdx: number, barIndex: number) {
    this.placeBar(this.traveller, state, flavourIdx, barIndex);
  }

  raycastBars(clientX: number, clientY: number): number | null {
    if (!this.ready) return null;
    this.pointerVec.x = (clientX / Math.max(1, this.vw)) * 2 - 1;
    this.pointerVec.y = -(clientY / Math.max(1, this.vh)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerVec, this.camera);

    const targets: THREE.Object3D[] = [];
    for (const b of this.pool) {
      if (b.group.visible) targets.push(b.frontMesh, b.backMesh);
    }
    if (this.traveller.group.visible) {
      targets.push(this.traveller.frontMesh, this.traveller.backMesh);
    }
    if (targets.length === 0) return null;

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.barIndex;
      return typeof idx === 'number' ? idx : null;
    }
    return null;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.frontGeo.dispose();
    this.backGeo.dispose();
    this.shadowGeo.dispose();
    this.shadowTex.dispose();
    this.envRT.dispose();
    for (const tex of this.textures) {
      tex.front.dispose();
      tex.back.dispose();
    }
    for (const b of [...this.pool, this.traveller]) {
      b.frontMat.dispose();
      b.backMat.dispose();
      b.shadowMat.dispose();
    }
    this.renderer.dispose();
  }
}
