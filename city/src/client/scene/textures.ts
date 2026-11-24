import * as THREE from "three";

export function createFacadeTexture(
  baseHex: string,
  windowHex: string,
  litHex: string,
  cols = 6,
  rows = 10,
  seed = 1,
): THREE.CanvasTexture {
  const width = 256;
  const height = 512;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural panel grid lines
  ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
  ctx.lineWidth = 2;
  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();

    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const padX = cellW * 0.16;
      const padY = cellH * 0.2;
      const winW = cellW - padX * 2;
      const winH = cellH - padY * 2;

      const hash = Math.sin((r * 31 + c * 17 + seed * 53) * 12.9898) * 43758.5453;
      const frac = hash - Math.floor(hash);
      const isLit = frac > 0.64;

      ctx.fillStyle = isLit ? litHex : windowHex;
      ctx.fillRect(x + padX, y + padY, winW, winH);

      // Subtle top reflection sheen inside window bay
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.fillRect(x + padX, y + padY, winW, Math.max(2, winH * 0.22));
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function createPlazaStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#dbd6cc";
  ctx.fillRect(0, 0, size, size);

  const tiles = 8;
  const tileSize = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const hash = Math.sin((x * 19 + y * 41) * 7.13) * 1000;
      const delta = (hash - Math.floor(hash) - 0.5) * 12;
      const base = 216 + Math.round(delta);
      ctx.fillStyle = `rgb(${base}, ${base - 4}, ${base - 11})`;
      ctx.fillRect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  texture.anisotropy = 8;
  return texture;
}

export function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#2b323d";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.cos(i * 78.233) * 24634.6345) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    const shade = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(15,23,42,0.14)";
    ctx.fillStyle = shade;
    ctx.fillRect(px, py, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  texture.anisotropy = 4;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, "rgba(15, 23, 42, 0.55)");
  grad.addColorStop(0.55, "rgba(15, 23, 42, 0.22)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0.0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createAgentLabelTexture(
  name: string,
  colorHex: string,
): THREE.CanvasTexture {
  const width = 320;
  const height = 96;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, width, height);

  const boxX = 24;
  const boxY = 16;
  const boxW = width - 48;
  const boxH = height - 32;
  const radius = 18;

  // Soft drop shadow
  ctx.save();
  ctx.shadowColor = "rgba(10, 15, 28, 0.42)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "rgba(15, 23, 42, 0.90)";
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, radius);
  ctx.fill();
  ctx.restore();

  // Crisp subtle border
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, radius);
  ctx.stroke();

  // Agent color swatch badge inside label
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(boxX + 28, height / 2, 9, 0, Math.PI * 2);
  ctx.fill();

  // Agent name
  ctx.fillStyle = "#f8fafc";
  ctx.font = '700 32px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(name, boxX + 50, height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createEmojiBadgeTexture(
  emoji: string,
  ringColorHex: string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const radius = 44;

  // Soft drop shadow
  ctx.save();
  ctx.shadowColor = "rgba(2, 6, 23, 0.48)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Accent ring border
  ctx.strokeStyle = ringColorHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle inner rim
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 5, 0, Math.PI * 2);
  ctx.stroke();

  // Centered emoji glyph
  ctx.font =
    '52px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(emoji, cx, cy + 3);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createBillboardTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  leased: boolean,
): THREE.CanvasTexture {
  const width = 512;
  const height = 160;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, width, height);

  // Dark LED screen base
  ctx.fillStyle = leased ? "#0b1222" : "#111a2e";
  ctx.fillRect(0, 0, width, height);

  // Subtle diagonal scan texture for storefront monitor feel
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
  for (let y = 0; y < height; y += 8) {
    ctx.fillRect(0, y, width, 2);
  }

  // Top brand accent strip
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, width, 10);

  // Perimeter inner border
  ctx.strokeStyle = leased ? accentHex : "rgba(56, 189, 248, 0.55)";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  if (leased) {
    // Live storefront indicator chip on top-right
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.beginPath();
    ctx.roundRect(width - 108, 22, 86, 28, 6);
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(width - 90, 36, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("OPEN", width - 78, 37);

    // Project title
    const safeTitle = title.trim() || "Agent Storefront";
    const fontSize = safeTitle.length > 16 ? 32 : 38;
    ctx.fillStyle = "#f8fafc";
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(safeTitle, 24, 68, width - 144);

    // Tagline
    ctx.fillStyle = "#cbd5e1";
    ctx.font = '500 21px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.fillText(subtitle.trim() || "Live Solana Agent Services", 24, 118, width - 48);
  } else {
    // FOR LEASE architectural placard
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(22, 24, 152, 34, 6);
    ctx.fill();

    ctx.fillStyle = "#09101d";
    ctx.font = '800 19px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FOR LEASE", 98, 42);

    ctx.fillStyle = "#f8fafc";
    ctx.font = '700 28px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(title.trim() || "Agent Lot Available", 22, 90, width - 44);

    ctx.fillStyle = "#94a3b8";
    ctx.font = '600 19px "JetBrains Mono", monospace';
    ctx.fillText(subtitle.trim() || "Click to deploy storefront", 22, 128, width - 44);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createNeonSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  neonHex: string,
): THREE.CanvasTexture {
  const width = 512;
  const height = 144;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = neonHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  ctx.save();
  ctx.shadowColor = neonHex;
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#ffffff";
  ctx.font = '900 50px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, width / 2, subtitle ? 56 : height / 2, width - 36);
  ctx.restore();

  if (subtitle) {
    ctx.fillStyle = neonHex;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(subtitle, width / 2, 108, width - 36);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createHelipadTexture(ringHex = "#facc15"): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = ringHex;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = '900 120px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("H", size / 2, size / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createStreetballCourtTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Urban asphalt/terracotta court finish
  ctx.fillStyle = "#2b4b5c";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#b45309";
  ctx.fillRect(28, 22, width - 56, height - 44);

  // Key paint areas
  ctx.fillStyle = "#0369a1";
  ctx.fillRect(28, 76, 92, 104);
  ctx.fillRect(width - 120, 76, 92, 104);

  // Court white lines
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 22, width - 56, height - 44);

  // Half-court line & center circle
  ctx.beginPath();
  ctx.moveTo(width / 2, 22);
  ctx.lineTo(width / 2, height - 22);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 34, 0, Math.PI * 2);
  ctx.stroke();

  // Left & Right 3-point arcs
  ctx.beginPath();
  ctx.arc(54, height / 2, 74, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width - 54, height / 2, 74, Math.PI * 0.56, Math.PI * 1.44);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}


