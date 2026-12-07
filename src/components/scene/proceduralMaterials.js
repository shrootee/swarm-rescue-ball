import * as THREE from 'three';

const textureCache = new Map();

function makeCanvas(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

export function getConcreteTexture() {
  if (textureCache.has('concrete')) return textureCache.get('concrete');
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#6b6f75';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4800; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const shade = 75 + ((i * 29) % 62);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Soot & water stains
  for (let s = 0; s < 9; s++) {
    const gx = (s * 67 + 25) % 256;
    const gy = (s * 97 + 15) % 256;
    const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 34);
    grad.addColorStop(0, 'rgba(24, 24, 27, 0.28)');
    grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 35, gy - 35, 70, 70);
  }

  // Structural fracture cracks
  ctx.strokeStyle = 'rgba(22, 24, 28, 0.72)';
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 8; c++) {
    ctx.beginPath();
    let cx = (c * 43 + 17) % 256;
    let cy = (c * 71 + 11) % 256;
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += ((s * 31 + c * 19) % 44) - 22;
      cy += ((s * 23 + c * 41) % 44) - 10;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set('concrete', tex);
  return tex;
}

export function getBrickTexture() {
  if (textureCache.has('brick')) return textureCache.get('brick');
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');

  // Mortar background
  ctx.fillStyle = '#5c5852';
  ctx.fillRect(0, 0, 256, 256);

  const brickH = 16;
  const brickW = 36;
  for (let row = 0; row < 16; row++) {
    const y = row * brickH;
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 8; col++) {
      const x = col * brickW + offset;
      const r = 122 + ((row * 17 + col * 31) % 34);
      const g = 62 + ((row * 13 + col * 19) % 24);
      const b = 46 + ((row * 7 + col * 11) % 18);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + 2, y + 2, brickW - 3, brickH - 3);
    }
  }

  // Dust & scorch speckles
  for (let i = 0; i < 2400; i++) {
    const x = (i * 89) % 256;
    const y = (i * 151) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(30,25,22,0.22)' : 'rgba(180,170,155,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Diagonal earthquake shear crack
  ctx.strokeStyle = 'rgba(18, 16, 15, 0.8)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(92, 74);
  ctx.lineTo(130, 148);
  ctx.lineTo(188, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set('brick', tex);
  return tex;
}

export function getTimberTexture() {
  if (textureCache.has('timber')) return textureCache.get('timber');
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#6e4f33';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const tone = 85 + Math.floor(Math.sin(y * 0.25) * 18) + ((y * 13) % 14);
    ctx.fillStyle = `rgb(${tone + 18}, ${tone - 8}, ${tone - 32})`;
    ctx.fillRect(0, y, 256, 2);
  }

  // Splinters & dark char marks
  ctx.strokeStyle = 'rgba(28, 20, 14, 0.55)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const y = (i * 21 + 5) % 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + ((i % 3) - 1) * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set('timber', tex);
  return tex;
}

export function getAsphaltTexture() {
  if (textureCache.has('asphalt')) return textureCache.get('asphalt');
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#282b30';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 5400; i++) {
    const x = (i * 59) % 256;
    const y = (i * 113) % 256;
    const v = 26 + ((i * 17) % 38);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Ruptured asphalt fissures
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(20, 40);
  ctx.lineTo(95, 72);
  ctx.lineTo(145, 58);
  ctx.lineTo(220, 118);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(180, 190);
  ctx.lineTo(120, 210);
  ctx.lineTo(65, 240);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set('asphalt', tex);
  return tex;
}

export function getBrushedMetalTexture(baseHex = '#7c8798') {
  const key = `metal-${baseHex}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const alpha = 0.03 + ((y * 13) % 10) * 0.008;
    ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(0, y, 256, 1);
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.strokeRect(4, 132, 248, 120);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  for (let x = 16; x < 248; x += 28) {
    ctx.fillRect(x, 124, 3, 3);
    ctx.fillRect(x, 129, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

export function getHazardStripeTexture() {
  if (textureCache.has('hazard')) return textureCache.get('hazard');
  const canvas = makeCanvas(128);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#18181b';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i + 144, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set('hazard', tex);
  return tex;
}
