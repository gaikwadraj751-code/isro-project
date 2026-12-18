import * as THREE from 'three';

/**
 * Generates a subtle aerospace panel-seam bump/roughness texture for rocket stages.
 */
export function createHullDetailTexture() {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Neutral mid-grey base
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal ring weld seams
  ctx.strokeStyle = '#9a9a9a';
  ctx.lineWidth = 2;
  for (let y = 32; y < height; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();

    // Fine rivet/fastener dots along seams
    ctx.fillStyle = '#888888';
    for (let x = 8; x < width; x += 16) {
      ctx.fillRect(x, y - 3, 2, 2);
      ctx.fillRect(x, y + 2, 2, 2);
    }
  }

  // Vertical stringer / panel lines
  ctx.strokeStyle = '#b0b0b0';
  ctx.lineWidth = 1.5;
  for (let x = 0; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // Fine micro-grain for realistic thermal paint / composite look
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const noise = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 10 - 5;
    data[i] = Math.max(0, Math.min(255, data[i] + noise));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 4);
  return texture;
}

/**
 * Draws the Indian Tricolor flag with 24-spoke Ashoka Chakra onto a canvas context.
 */
function drawIndianFlag(ctx, x, y, w, h) {
  const bandH = h / 3;
  // Saffron
  ctx.fillStyle = '#FF9933';
  ctx.fillRect(x, y, w, bandH);
  // White
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y + bandH, w, bandH);
  // Green
  ctx.fillStyle = '#138808';
  ctx.fillRect(x, y + bandH * 2, w, bandH);

  // Subtle dark border so white band reads clearly on white hull
  ctx.strokeStyle = 'rgba(20, 32, 48, 0.35)';
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.strokeRect(x, y, w, h);

  // Ashoka Chakra
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = bandH * 0.42;
  ctx.strokeStyle = '#000080';
  ctx.lineWidth = Math.max(1.2, r * 0.14);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.8, r * 0.06);
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI * 2) / 24;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    ctx.stroke();
  }
}

/**
 * Draws an ISRO-inspired vector emblem (orange/blue orbital arrow + wordmark).
 */
function drawISROMark(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Stylized orbital / arrow motif
  ctx.fillStyle = '#F47920';
  ctx.beginPath();
  ctx.moveTo(-42, 16);
  ctx.quadraticCurveTo(0, -34, 42, -8);
  ctx.quadraticCurveTo(8, -12, -16, 22);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0F5CA8';
  ctx.beginPath();
  ctx.moveTo(-26, -12);
  ctx.lineTo(0, -48);
  ctx.lineTo(26, -12);
  ctx.lineTo(8, -16);
  ctx.lineTo(0, -30);
  ctx.lineTo(-8, -16);
  ctx.closePath();
  ctx.fill();

  // "ISRO" bold text
  ctx.fillStyle = '#0E569E';
  ctx.font = '800 36px "Space Grotesk", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('ISRO', 0, 26);

  ctx.restore();
}

/**
 * Creates a transparent cylindrical livery decal texture for the Payload Fairing.
 */
export function createFairingDecalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle vertical fairing separation line
  ctx.strokeStyle = 'rgba(30, 44, 62, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(40, canvas.height);
  ctx.moveTo(canvas.width - 40, 0);
  ctx.lineTo(canvas.width - 40, canvas.height);
  ctx.stroke();

  // Indian Flag
  drawIndianFlag(ctx, 372, 62, 280, 175);

  // ISRO emblem & wordmark
  drawISROMark(ctx, 512, 305, 1.15);

  // Mission title
  ctx.fillStyle = '#13263c';
  ctx.font = '700 42px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LVM3 - M4', 512, 412);

  ctx.fillStyle = '#D9641E';
  ctx.font = '700 30px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('CHANDRAYAAN-3', 512, 462);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Creates a transparent cylindrical decal texture for the L110 / C25 core stages.
 */
export function createCoreDecalTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle orange/navy telemetry stripe
  ctx.fillStyle = '#0E569E';
  ctx.fillRect(190, 95, 644, 14);
  ctx.fillStyle = '#E66F24';
  ctx.fillRect(190, 114, 644, 8);

  // Vertical or bold stencil text
  ctx.fillStyle = '#142437';
  ctx.font = '800 68px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 225);

  ctx.fillStyle = '#0E569E';
  ctx.font = '700 38px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(subtitle, 512, 305);

  // Flag bar
  drawIndianFlag(ctx, 412, 355, 200, 120);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
