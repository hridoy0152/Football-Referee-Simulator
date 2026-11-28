import * as THREE from 'three';
import { StadiumConfig } from '../types/game';

export const PITCH_LENGTH = 105; // X: -52.5 .. +52.5
export const PITCH_WIDTH = 68;   // Z: -34 .. +34
export const GRASS_OUTER_LENGTH = 117; // 6m runoff each end
export const GRASS_OUTER_WIDTH = 80;   // 6m runoff each side

export function createPitchTexture(
  turfPattern: StadiumConfig['turfPattern'],
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 2048;
  const h = 1400; // Matches ~117:80 aspect
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Coordinate helpers: world meters -> canvas pixels
  const mx = (xMeters: number) => ((xMeters + GRASS_OUTER_LENGTH / 2) / GRASS_OUTER_LENGTH) * w;
  const mz = (zMeters: number) => ((zMeters + GRASS_OUTER_WIDTH / 2) / GRASS_OUTER_WIDTH) * h;

  // Base rich stadium grass
  ctx.fillStyle = '#24682b';
  ctx.fillRect(0, 0, w, h);

  // Mowed stripes inside and slightly outside pitch
  const stripeCount = turfPattern === 'wide-stripe' ? 12 : 18;
  const stripeW = (PITCH_LENGTH / stripeCount);
  const startX = -PITCH_LENGTH / 2;

  for (let i = -1; i <= stripeCount; i++) {
    const x0 = startX + i * stripeW;
    const x1 = x0 + stripeW;
    if (turfPattern === 'checkered') {
      const rows = 12;
      const rowH = PITCH_WIDTH / rows;
      for (let r = -1; r <= rows; r++) {
        const z0 = -PITCH_WIDTH / 2 + r * rowH;
        const light = (i + r) % 2 === 0;
        ctx.fillStyle = light ? '#2e7d34' : '#236429';
        ctx.fillRect(mx(x0), mz(z0), mx(x1) - mx(x0) + 1, mz(z0 + rowH) - mz(z0) + 1);
      }
    } else {
      const light = i % 2 === 0;
      ctx.fillStyle = light ? '#2f7f35' : '#23662a';
      ctx.fillRect(mx(x0), 0, mx(x1) - mx(x0) + 1, h);
    }
  }

  // Subtle organic turf grain noise
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = ((seed >>> 24) / 255 - 0.5) * 18;
    data[i] = Math.max(0, Math.min(255, data[i] + n * 0.7));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n * 0.5));
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle goalmouth wear
  const drawWear = (cx: number, cz: number, rx: number, rz: number) => {
    const px = mx(cx);
    const pz = mz(cz);
    const grad = ctx.createRadialGradient(px, pz, 4, px, pz, rx);
    grad.addColorStop(0, 'rgba(92, 82, 46, 0.22)');
    grad.addColorStop(1, 'rgba(92, 82, 46, 0)');
    ctx.save();
    ctx.translate(px, pz);
    ctx.scale(1, rz / rx);
    ctx.translate(-px, -pz);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, pz, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawWear(-50.5, 0, 48, 70);
  drawWear(50.5, 0, 48, 70);

  // FIFA Regulation White Pitch Markings
  const linePx = Math.max(3, (0.12 / GRASS_OUTER_LENGTH) * w);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = linePx;

  const left = mx(-PITCH_LENGTH / 2);
  const right = mx(PITCH_LENGTH / 2);
  const top = mz(-PITCH_WIDTH / 2);
  const bottom = mz(PITCH_WIDTH / 2);
  const midX = mx(0);
  const midZ = mz(0);
  const scaleX = w / GRASS_OUTER_LENGTH;

  // Outer boundary
  ctx.strokeRect(left, top, right - left, bottom - top);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(midX, top);
  ctx.lineTo(midX, bottom);
  ctx.stroke();

  // Center circle (r = 9.15m)
  ctx.beginPath();
  ctx.arc(midX, midZ, 9.15 * scaleX, 0, Math.PI * 2);
  ctx.stroke();

  // Center spot
  ctx.beginPath();
  ctx.arc(midX, midZ, 0.28 * scaleX, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas & goal areas for both sides
  const drawEndMarkings = (side: -1 | 1) => {
    const goalX = mx((PITCH_LENGTH / 2) * side);
    const penBoxX = mx((PITCH_LENGTH / 2 - 16.5) * side);
    const goalBoxX = mx((PITCH_LENGTH / 2 - 5.5) * side);

    // Penalty box (40.32m wide -> +-20.16m)
    const pbTop = mz(-20.16);
    const pbBot = mz(20.16);
    ctx.strokeRect(
      Math.min(goalX, penBoxX),
      pbTop,
      Math.abs(goalX - penBoxX),
      pbBot - pbTop,
    );

    // Goal area (18.32m wide -> +-9.16m)
    const gbTop = mz(-9.16);
    const gbBot = mz(9.16);
    ctx.strokeRect(
      Math.min(goalX, goalBoxX),
      gbTop,
      Math.abs(goalX - goalBoxX),
      gbBot - gbTop,
    );

    // Penalty spot (11m from goal line)
    const spotX = mx((PITCH_LENGTH / 2 - 11) * side);
    ctx.beginPath();
    ctx.arc(spotX, midZ, 0.24 * scaleX, 0, Math.PI * 2);
    ctx.fill();

    // Penalty arc (9.15m from spot, clipped outside penalty box)
    ctx.save();
    ctx.beginPath();
    if (side === -1) {
      ctx.rect(penBoxX, pbTop, right - penBoxX, pbBot - pbTop);
    } else {
      ctx.rect(left, pbTop, penBoxX - left, pbBot - pbTop);
    }
    ctx.clip();
    ctx.beginPath();
    ctx.arc(spotX, midZ, 9.15 * scaleX, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Corner arcs (r = 1.0m)
    const rCorner = 1.0 * scaleX;
    ctx.beginPath();
    if (side === -1) {
      ctx.arc(left, top, rCorner, 0, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(left, bottom, rCorner, -Math.PI / 2, 0);
      ctx.stroke();
    } else {
      ctx.arc(right, top, rCorner, Math.PI / 2, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(right, bottom, rCorner, Math.PI, Math.PI * 1.5);
      ctx.stroke();
    }
  };

  drawEndMarkings(-1);
  drawEndMarkings(1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createGoalNetTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.lineWidth = 4;

  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 5);
  tex.needsUpdate = true;
  return tex;
}

export function createFootballTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  // Subtle panel seams & modern pro match ball graphics
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  const cols = 6;
  const rows = 3;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const cx = (c + 0.5) * (w / cols);
      const cy = (r + 0.5) * (h / rows);
      const rad = 24;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = (c + r) % 2 === 0 ? '#0f172a' : '#2563eb';
      ctx.fill();
      ctx.stroke();
    }
  }

  // Accent arcs
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.5);
  ctx.bezierCurveTo(w * 0.33, h * 0.2, w * 0.66, h * 0.8, w, h * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createLedBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const panels = [
    { bg: '#0f172a', accent: '#38bdf8', text: 'PROREF CHAMPIONSHIP' },
    { bg: '#1e1b4b', accent: '#facc15', text: 'RESPECT THE OFFICIALS' },
    { bg: '#064e3b', accent: '#34d399', text: 'VAR PRECISION SYSTEM' },
    { bg: '#450a0a', accent: '#f87171', text: 'FAIR PLAY INTERNATIONAL' },
  ];

  const pw = w / panels.length;
  panels.forEach((p, idx) => {
    const x = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x, 0, pw, h);
    ctx.fillStyle = p.accent;
    ctx.fillRect(x, 0, pw, 8);
    ctx.fillRect(x, h - 8, pw, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + pw / 2, h / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createJerseyNumberTexture(
  number: number,
  bgHex: string,
  fgHex: string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = fgHex;
  ctx.font = '900 72px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
