// Soft round light, drawn once and reused for every glow on the stage.

import { CanvasTexture, SRGBColorSpace } from '../../vendor/three/three.module.min.js';

export function glowTexture(stops = [[0, 1], [0.25, 0.42], [0.55, 0.1], [1, 0]]) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, alpha] of stops) gradient.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
