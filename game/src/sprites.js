// Painterly procedural sprite renderer & terrain baker for Saltroot.
// Pre-bakes the coastal archipelago canvas and renders organic trees, rocks,
// survivor animation, five distinct creatures, six structures, and crisp item icons.

import { BIOMES, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { clamp, fbm2D } from './rng.js';

// Pre-bake the entire island terrain once into an offscreen canvas for rich painterly texture at 60 FPS.
export function bakeTerrainCanvas(world) {
  const scale = 0.5; // 1200 x 900 pixel-painted terrain upscaled smoothly
  const w = Math.floor(WORLD_WIDTH * scale);
  const h = Math.floor(WORLD_HEIGHT * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    const wy = py / scale;
    for (let px = 0; px < w; px++) {
      const wx = px / scale;
      const e = world.sampleElevation(wx, wy);
      const m = world.sampleMoisture(wx, wy);
      const grain = (fbm2D(wx * 0.026, wy * 0.026, world.seed + 55, 3) - 0.5) * 20;
      // True 2D bit-mixed grain (zero periodic banding/striping!)
      let hHash = Math.imul(px + 31, 374761393) ^ Math.imul(py + 17, 668265263);
      hHash = Math.imul(hHash ^ (hHash >>> 13), 1274126177);
      const micro = (((hHash ^ (hHash >>> 16)) >>> 0) / 4294967296 - 0.5) * 7.5;

      const biome = world.getBiomeAt(wx, wy);
      let r, g, b;
      if (e < 0.24) {
        // Deep pelagic teal-indigo sea with subtle wave contour bands
        const t = clamp(e / 0.24, 0, 1);
        const swell = Math.sin(wx * 0.022 + wy * 0.014) * 3.5;
        r = 10 + t * 12 + swell * 0.4;
        g = 36 + t * 32 + swell * 0.8;
        b = 54 + t * 38 + swell;
      } else if (e < 0.34) {
        // Luminous coastal shallows with turquoise shoals & organic surf lace
        const t = (e - 0.24) / 0.1;
        const surfWave = Math.sin(wx * 0.05 + wy * 0.04) * 0.008;
        r = 22 + t * 44;
        g = 86 + t * 72;
        b = 108 + t * 44;
        if (e + surfWave > 0.324 && e + surfWave < 0.342) {
          r += 86;
          g += 92;
          b += 80;
        }
      } else if (e < 0.43) {
        // Warm golden-ochre cove sand with damp shoreline gradient
        const t = (e - 0.34) / 0.09;
        r = 154 + t * 54 + grain * 0.9;
        g = 134 + t * 44 + grain * 0.8;
        b = 94 + t * 28 + grain * 0.5;
      } else if (biome === BIOMES.BASALT_RIDGE) {
        // Dramatic highland slate-basalt with mossy olive seams
        const mossPatch = clamp((m - 0.46) * 2.2, 0, 1);
        r = 74 - mossPatch * 10 + grain * 1.1;
        g = 84 + mossPatch * 14 + grain * 1.0;
        b = 86 - mossPatch * 16 + grain * 0.9;
      } else if (biome === BIOMES.CEDAR_GROVE) {
        // Deep lush emerald-pine grove floor with dappled mossy glades
        r = 52 + grain * 0.9;
        g = 100 + grain * 1.1;
        b = 62 + grain * 0.6;
      } else {
        // Warm sun-dappled coastal sage & clover meadow
        const t = clamp((e - 0.43) / 0.3, 0, 1);
        r = 102 - t * 18 + grain * 1.0;
        g = 138 - t * 14 + grain * 1.1;
        b = 76 - t * 10 + grain * 0.6;
      }

      const idx = (py * w + px) * 4;
      data[idx] = clamp(r + micro, 0, 255);
      data[idx + 1] = clamp(g + micro, 0, 255);
      data[idx + 2] = clamp(b + micro, 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint tide pools onto terrain cache
  for (const pool of world.tidePools) {
    ctx.save();
    ctx.translate(pool.x * scale, pool.y * scale);
    ctx.rotate(pool.rot);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, pool.rx * scale);
    grad.addColorStop(0, 'rgba(32, 118, 134, 0.85)');
    grad.addColorStop(0.75, 'rgba(64, 152, 156, 0.62)');
    grad.addColorStop(1, 'rgba(138, 124, 92, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx * scale, pool.ry * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Paint a subtle worn camp clearing circle around spawn
  ctx.save();
  const cg = ctx.createRadialGradient(
    world.spawnPoint.x * scale,
    world.spawnPoint.y * scale,
    8,
    world.spawnPoint.x * scale,
    world.spawnPoint.y * scale,
    68
  );
  cg.addColorStop(0, 'rgba(148, 126, 94, 0.34)');
  cg.addColorStop(0.7, 'rgba(132, 118, 86, 0.16)');
  cg.addColorStop(1, 'rgba(132, 118, 86, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(world.spawnPoint.x * scale, world.spawnPoint.y * scale, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return canvas;
}

export function drawGroundDecor(ctx, d, time) {
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.scale(d.scale, d.scale);
  const sway = Math.sin(time * 2.1 + d.swayOffset) * 2.2;

  if (d.kind === 'tuft') {
    ctx.strokeStyle = d.hue % 2 === 0 ? '#5f8d4e' : '#739f58';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, 2);
    ctx.quadraticCurveTo(-5 + sway * 0.5, -5, -7 + sway, -9);
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(sway * 0.5, -6, sway, -11);
    ctx.moveTo(4, 2);
    ctx.quadraticCurveTo(5 + sway * 0.5, -4, 7 + sway, -8);
    ctx.stroke();
  } else if (d.kind === 'flower') {
    ctx.strokeStyle = '#4e7c44';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(sway * 0.7, -6);
    ctx.stroke();
    const colors = ['#f2d16b', '#e88b9a', '#f7f1dd', '#99c9e8'];
    ctx.fillStyle = colors[d.hue % colors.length];
    ctx.beginPath();
    ctx.arc(sway * 0.7, -7, 2.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.kind === 'fern') {
    ctx.fillStyle = '#3b6d46';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(i * 3.5 + sway * 0.4, -Math.abs(i) * 1.2, 6, 2.2, i * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (d.kind === 'mushroom') {
    ctx.fillStyle = '#e5d5b5';
    ctx.fillRect(-1.5, -4, 3, 5);
    ctx.fillStyle = d.hue % 2 === 0 ? '#c95c3c' : '#d6994b';
    ctx.beginPath();
    ctx.arc(0, -4, 4.5, Math.PI, 0);
    ctx.fill();
  } else if (d.kind === 'shell') {
    ctx.fillStyle = '#efe4cc';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c4a988';
    ctx.beginPath();
    ctx.arc(1, 0, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = d.kind === 'slate' ? '#586468' : '#9c927d';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5, 3, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawResourceNode(ctx, node, time, windX = 20) {
  if (node.depleted) return;
  ctx.save();
  let ox = 0;
  let oy = 0;
  if (node.shakeTime > 0) {
    const s = Math.sin(node.shakeTime * 58) * 5 * (node.shakeTime / 0.22);
    ox = node.shakeDirX * s;
    oy = node.shakeDirY * s;
  }
  ctx.translate(node.x + ox, node.y + oy);
  ctx.scale(node.scale, node.scale);

  // Soft grounded shadow
  ctx.fillStyle = 'rgba(10, 18, 20, 0.34)';
  ctx.beginPath();
  ctx.ellipse(6, 10, node.radius * 1.15, node.radius * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  const sway = Math.sin(time * 1.7 + node.swayPhase) * (2.6 + Math.abs(windX) * 0.025);

  if (node.type === 'cedar') {
    // Flared roots & textured bark trunk with glowing amber resin sap
    ctx.fillStyle = '#472f1f';
    ctx.beginPath();
    ctx.moveTo(-11, 13);
    ctx.quadraticCurveTo(-7, 2, -6, -25);
    ctx.lineTo(6, -25);
    ctx.quadraticCurveTo(7, 2, 12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6c4830';
    ctx.fillRect(-3.5, -22, 4.5, 31);
    // Glowing amber resin bead
    ctx.fillStyle = '#f5ad38';
    ctx.beginPath();
    ctx.arc(4, -3, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe99c';
    ctx.beginPath();
    ctx.arc(3, -4, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Scalloped painterly multi-frond cedar boughs (organic indie-art silhouette!)
    const drawCanopyTier = (cy, rx, ry, lobes, baseCol, hiCol, sx) => {
      ctx.fillStyle = node.hitFlash > 0 ? '#eef5dc' : baseCol;
      ctx.beginPath();
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * Math.PI * 2;
        const lx = sx + Math.cos(a) * rx * 0.62;
        const ly = cy + Math.sin(a) * ry * 0.62;
        ctx.moveTo(lx + rx * 0.45, ly);
        ctx.arc(lx, ly, rx * 0.45, 0, Math.PI * 2);
      }
      ctx.arc(sx, cy, rx * 0.62, 0, Math.PI * 2);
      ctx.fill();

      if (node.hitFlash <= 0) {
        ctx.fillStyle = hiCol;
        ctx.beginPath();
        for (let i = 0; i < Math.ceil(lobes * 0.6); i++) {
          const a = -2.6 + (i / lobes) * Math.PI * 2;
          const lx = sx + Math.cos(a) * rx * 0.48 - rx * 0.14;
          const ly = cy + Math.sin(a) * ry * 0.48 - ry * 0.16;
          ctx.moveTo(lx + rx * 0.34, ly);
          ctx.arc(lx, ly, rx * 0.34, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    };

    drawCanopyTier(-22, 33, 25, 7, '#1b422e', '#2d6443', sway * 0.45);
    drawCanopyTier(-39, 26, 20, 6, '#26593b', '#3e8052', sway * 0.8);
    drawCanopyTier(-54, 17, 14, 5, '#357349', '#5aa268', sway * 1.15);
  } else if (node.type === 'basalt' || node.type === 'copper_vein') {
    const isCopper = node.type === 'copper_vein';
    ctx.fillStyle = node.hitFlash > 0 ? '#f4f4ec' : '#4a565c';
    ctx.beginPath();
    ctx.moveTo(-24, 10);
    ctx.lineTo(-18, -14);
    ctx.lineTo(-2, -23);
    ctx.lineTo(16, -15);
    ctx.lineTo(24, 8);
    ctx.lineTo(8, 15);
    ctx.lineTo(-14, 14);
    ctx.closePath();
    ctx.fill();

    if (node.hitFlash <= 0) {
      // Faceted light plane
      ctx.fillStyle = '#687980';
      ctx.beginPath();
      ctx.moveTo(-18, -14);
      ctx.lineTo(-2, -23);
      ctx.lineTo(6, -4);
      ctx.lineTo(-14, 3);
      ctx.closePath();
      ctx.fill();

      // Deep shadow facet
      ctx.fillStyle = '#333d42';
      ctx.beginPath();
      ctx.moveTo(6, -4);
      ctx.lineTo(16, -15);
      ctx.lineTo(24, 8);
      ctx.lineTo(8, 15);
      ctx.closePath();
      ctx.fill();

      if (isCopper) {
        // Gleaming copper-verdigris veins
        ctx.fillStyle = '#de8347';
        ctx.beginPath();
        ctx.moveTo(-9, -12);
        ctx.lineTo(-1, -15);
        ctx.lineTo(3, -5);
        ctx.lineTo(-5, -2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#58c9aa';
        ctx.beginPath();
        ctx.arc(9, 2, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffb873';
        ctx.beginPath();
        ctx.arc(-4, -9, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (node.type === 'sea_fig') {
    ctx.fillStyle = node.hitFlash > 0 ? '#eff7dd' : '#2d633c';
    ctx.beginPath();
    ctx.arc(-7 + sway * 0.3, -2, 13, 0, Math.PI * 2);
    ctx.arc(8 + sway * 0.3, 0, 12, 0, Math.PI * 2);
    ctx.arc(0 + sway * 0.4, -10, 13, 0, Math.PI * 2);
    ctx.fill();
    if (node.hitFlash <= 0) {
      ctx.fillStyle = '#47864e';
      ctx.beginPath();
      ctx.arc(-2 + sway * 0.4, -12, 9, 0, Math.PI * 2);
      ctx.fill();
      // Ripe ruby-violet sea-figs
      const figs = [
        [-8, -4],
        [4, -11],
        [9, 1],
        [-2, 3],
        [1, -4],
      ];
      for (const [fx, fy] of figs) {
        ctx.fillStyle = '#c83e64';
        ctx.beginPath();
        ctx.arc(fx + sway * 0.3, fy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9bb4';
        ctx.beginPath();
        ctx.arc(fx - 1 + sway * 0.3, fy - 1, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (node.type === 'salt_herb') {
    ctx.strokeStyle = node.hitFlash > 0 ? '#fff' : '#65b890';
    ctx.lineWidth = 2.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.quadraticCurveTo(i * 4 + sway * 0.5, -5, i * 6 + sway, -14 + Math.abs(i) * 2);
      ctx.stroke();
      ctx.fillStyle = '#d4f7e6';
      ctx.beginPath();
      ctx.arc(i * 6 + sway, -14 + Math.abs(i) * 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (node.type === 'wreck_crate') {
    ctx.fillStyle = node.hitFlash > 0 ? '#fff2d8' : '#7b5332';
    ctx.fillRect(-15, -13, 30, 24);
    ctx.strokeStyle = '#3b2514';
    ctx.lineWidth = 2;
    ctx.strokeRect(-15, -13, 30, 24);
    // Diagonal timber brace & iron corner bands
    ctx.strokeStyle = '#9c6e44';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, -11);
    ctx.lineTo(13, 9);
    ctx.stroke();
    ctx.fillStyle = '#4e5d64';
    ctx.fillRect(-16, -14, 6, 5);
    ctx.fillRect(10, -14, 6, 5);
    ctx.fillRect(-16, 7, 6, 5);
    ctx.fillRect(10, 7, 6, 5);
  }

  // Damage bar when partially harvested
  if (node.hp < node.maxHp) {
    const ratio = clamp(node.hp / node.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(18, 16, 14, 0.78)';
    ctx.fillRect(-18, -node.radius - 28, 36, 5);
    ctx.fillStyle = '#e8c468';
    ctx.fillRect(-17, -node.radius - 27, 34 * ratio, 3);
  }
  ctx.restore();
}

export function drawStructure(ctx, s, time, isGhost = false, ghostValid = true) {
  ctx.save();
  ctx.translate(s.x, s.y);
  const pop = s.buildPop ? 1 + Math.sin(s.buildPop * Math.PI) * 0.16 : 1;
  ctx.scale(pop, pop);
  if (isGhost) {
    ctx.globalAlpha = 0.62;
  }

  // Ground shadow
  if (!isGhost) {
    ctx.fillStyle = 'rgba(8, 14, 18, 0.36)';
    ctx.beginPath();
    ctx.ellipse(4, 10, s.radius * 1.1, s.radius * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const hit = s.hitFlash > 0;

  if (s.type === 'hearth') {
    // Ring of sea-worn basalt stones
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ctx.fillStyle = hit ? '#fff' : i % 2 === 0 ? '#5b666b' : '#455056';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 23, Math.sin(a) * 16 + 2, 8.5, 6.2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    // Charred driftwood logs
    ctx.strokeStyle = '#4f3320';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 6);
    ctx.lineTo(13, -5);
    ctx.moveTo(-12, -6);
    ctx.lineTo(14, 7);
    ctx.stroke();

    // Living dancing flame proportional to fuel
    const fuelRatio = isGhost ? 0.85 : clamp(s.fuel / (s.maxFuel || 100), 0, 1);
    if (fuelRatio > 0.01) {
      const fScale = 0.55 + fuelRatio * 0.72;
      const sway = Math.sin(time * 11 + (s.pulsePhase || 0)) * 3.5;
      // Glowing ember bed
      ctx.fillStyle = 'rgba(255, 118, 34, 0.85)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14 * fScale, 9 * fScale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Outer orange flame
      ctx.fillStyle = '#ff7b24';
      ctx.beginPath();
      ctx.moveTo(-12 * fScale, 2);
      ctx.quadraticCurveTo(-14 * fScale, -16 * fScale, sway, -34 * fScale);
      ctx.quadraticCurveTo(14 * fScale, -16 * fScale, 12 * fScale, 2);
      ctx.closePath();
      ctx.fill();
      // Inner gold core
      ctx.fillStyle = '#ffe378';
      ctx.beginPath();
      ctx.moveTo(-6 * fScale, 2);
      ctx.quadraticCurveTo(-7 * fScale, -11 * fScale, sway * 0.6, -22 * fScale);
      ctx.quadraticCurveTo(7 * fScale, -11 * fScale, 6 * fScale, 2);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden tripod & hanging cast-iron hearth stew pot above the fire
    ctx.strokeStyle = '#5e3b20';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-22, 10);
    ctx.lineTo(0, -34);
    ctx.lineTo(22, 10);
    ctx.stroke();
    ctx.strokeStyle = '#29221d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, -18);
    ctx.stroke();
    ctx.fillStyle = '#2c2f33';
    ctx.beginPath();
    ctx.arc(0, -14, 7.5, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6b7278';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (s.type === 'palisade') {
    // 4 sharpened lashed cedar stakes
    const offsets = [-15, -5, 5, 15];
    for (let i = 0; i < offsets.length; i++) {
      const x = offsets[i];
      const h = i % 2 === 0 ? 34 : 30;
      ctx.fillStyle = hit ? '#fff4dc' : i % 2 === 0 ? '#7c5534' : '#684529';
      ctx.beginPath();
      ctx.moveTo(x - 4.8, 12);
      ctx.lineTo(x - 4.8, 12 - h + 8);
      ctx.lineTo(x, 12 - h);
      ctx.lineTo(x + 4.8, 12 - h + 8);
      ctx.lineTo(x + 4.8, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#362111';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    // Cross-beam and hemp rope lashing
    ctx.fillStyle = '#53351d';
    ctx.fillRect(-20, -6, 40, 5);
    ctx.fillStyle = '#d4b47c';
    ctx.fillRect(-16, -7, 4, 7);
    ctx.fillRect(12, -7, 4, 7);
  } else if (s.type === 'spike_trap') {
    ctx.fillStyle = '#4b3726';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    const spikes = [
      [-12, 3],
      [0, -4],
      [12, 3],
      [-6, 9],
      [7, 8],
    ];
    for (const [sx, sy] of spikes) {
      ctx.fillStyle = hit ? '#fff' : '#b7c7cc';
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy + 2);
      ctx.lineTo(sx, sy - 13);
      ctx.lineTo(sx + 4, sy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#62737a';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 13);
      ctx.lineTo(sx + 4, sy + 2);
      ctx.lineTo(sx, sy + 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (s.type === 'brazier') {
    // Tripod copper stand + glowing amber bowl
    ctx.strokeStyle = '#6a472c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-12, 13);
    ctx.lineTo(-4, -8);
    ctx.moveTo(12, 13);
    ctx.lineTo(4, -8);
    ctx.moveTo(0, 14);
    ctx.lineTo(0, -8);
    ctx.stroke();
    // Hammered copper chalice
    ctx.fillStyle = hit ? '#fff' : '#c96f3b';
    ctx.beginPath();
    ctx.arc(0, -10, 14, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#633015';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Bright beacon flame
    const sw = Math.sin(time * 13 + (s.pulsePhase || 0)) * 2.5;
    ctx.fillStyle = '#ff9234';
    ctx.beginPath();
    ctx.moveTo(-9, -11);
    ctx.quadraticCurveTo(-8, -24, sw, -32);
    ctx.quadraticCurveTo(8, -24, 9, -11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff099';
    ctx.beginPath();
    ctx.arc(sw * 0.4, -17, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.type === 'cook_rack') {
    // A-frame wooden drying rack with hanging smoked fish & herbs
    ctx.strokeStyle = '#6e4a2b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-18, 12);
    ctx.lineTo(-14, -22);
    ctx.moveTo(18, 12);
    ctx.lineTo(14, -22);
    ctx.moveTo(-17, -18);
    ctx.lineTo(17, -18);
    ctx.stroke();
    // Hanging cured strips & pot
    ctx.fillStyle = '#d97c52';
    ctx.beginPath();
    ctx.ellipse(-7, -7, 4, 8, 0.1, 0, Math.PI * 2);
    ctx.ellipse(2, -6, 4, 9, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#75b87c';
    ctx.beginPath();
    ctx.ellipse(10, -8, 3.5, 7, 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.type === 'ward_cairn') {
    // Stacked carved basalt monolith with glowing rune
    ctx.fillStyle = hit ? '#fff' : '#4a575e';
    ctx.beginPath();
    ctx.moveTo(-15, 13);
    ctx.lineTo(-10, -28);
    ctx.lineTo(0, -37);
    ctx.lineTo(11, -26);
    ctx.lineTo(15, 13);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#252f35';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Glowing amber-teal coastal rune
    const pulse = 0.72 + Math.sin(time * 4 + (s.pulsePhase || 0)) * 0.28;
    ctx.strokeStyle = `rgba(116, 232, 212, ${pulse})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, -4);
    ctx.moveTo(-6, -15);
    ctx.lineTo(0, -21);
    ctx.lineTo(6, -15);
    ctx.moveTo(-5, -9);
    ctx.lineTo(5, -9);
    ctx.stroke();
  }

  if (isGhost) {
    ctx.strokeStyle = ghostValid ? '#7ef09b' : '#ff6b6b';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, s.radius + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Fuel bar for Hearth
    if (s.type === 'hearth') {
      const fRatio = clamp(s.fuel / (s.maxFuel || 100), 0, 1);
      ctx.fillStyle = 'rgba(18, 14, 10, 0.78)';
      ctx.fillRect(-20, 18, 40, 5);
      ctx.fillStyle = fRatio < 0.25 ? '#ff6247' : '#ffba52';
      ctx.fillRect(-19, 19, 38 * fRatio, 3);
    }
    // Damage bar if structure damaged
    if (s.hp < s.maxHp) {
      const hpRatio = clamp(s.hp / s.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(16, 16, 16, 0.8)';
      ctx.fillRect(-20, -42, 40, 5);
      ctx.fillStyle = '#e06458';
      ctx.fillRect(-19, -41, 38 * hpRatio, 3);
    }
  }
  ctx.restore();
}

export function drawPlayer(ctx, player, equippedItem, time) {
  ctx.save();
  ctx.translate(player.x, player.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(8, 14, 18, 0.4)';
  ctx.beginPath();
  ctx.ellipse(2, 14, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  const moving = Math.hypot(player.vx, player.vy) > 12;
  const bob = moving ? Math.sin(time * 13) * 2.8 : Math.sin(time * 3) * 1.1;
  const rolling = player.dodgeTimer > 0;
  if (rolling) {
    ctx.rotate(player.dodgeTimer * 18);
  }

  const facingLeft = Math.cos(player.aimAngle) < 0;
  const hit = player.hitFlash > 0;

  // Boots / stride
  const stride = moving ? Math.sin(time * 13) * 5 : 0;
  ctx.fillStyle = '#312319';
  ctx.beginPath();
  ctx.ellipse(-5, 11 + stride * 0.5, 4.5, 3, 0, 0, Math.PI * 2);
  ctx.ellipse(5, 11 - stride * 0.5, 4.5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Oilskin ochre-sienna cloak with flowing hem
  ctx.fillStyle = hit ? '#ffded6' : '#c47b35';
  ctx.beginPath();
  ctx.moveTo(-13, 10 + bob * 0.3);
  ctx.quadraticCurveTo(-15, -6 + bob, -8, -14 + bob);
  ctx.lineTo(8, -14 + bob);
  ctx.quadraticCurveTo(15, -6 + bob, 13, 10 + bob * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5a3517';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner weathered slate tunic & belt
  ctx.fillStyle = hit ? '#fff' : '#2e4c54';
  ctx.fillRect(-6, -10 + bob, 12, 16);
  ctx.fillStyle = '#472c18';
  ctx.fillRect(-9, 1 + bob, 18, 3.5);
  // Hip copper lantern
  ctx.fillStyle = '#ffbe55';
  ctx.beginPath();
  ctx.arc(facingLeft ? 8 : -8, 2 + bob, 3.3, 0, Math.PI * 2);
  ctx.fill();

  // Head & woven coastal reed hat
  ctx.fillStyle = '#ecc9a0';
  ctx.beginPath();
  ctx.arc(0, -18 + bob, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Broad-brimmed reed & oiled-canvas hat (instantly iconic silhouette!)
  ctx.fillStyle = hit ? '#fff' : '#855832';
  ctx.beginPath();
  ctx.ellipse(0, -22 + bob, 15.5, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d2511';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#a87442';
  ctx.beginPath();
  ctx.arc(0, -24 + bob, 8.2, Math.PI, 0);
  ctx.fill();
  // Teal cloth hatband
  ctx.strokeStyle = '#4ba8a0';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-8, -23 + bob);
  ctx.lineTo(8, -23 + bob);
  ctx.stroke();

  // Held tool / weapon rotating cleanly toward aim angle
  ctx.save();
  const swingOffset = player.swingAnim > 0 ? Math.sin((player.swingAnim / 0.24) * Math.PI) * 1.45 - 0.5 : 0;
  ctx.translate(0, -4 + bob);
  ctx.rotate(player.aimAngle + swingOffset);

  const itemId = equippedItem?.id ?? 'flint_axe';
  if (itemId === 'resin_torch') {
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, 2);
    ctx.lineTo(26, 2);
    ctx.stroke();
    const fl = 1 + Math.sin(time * 16) * 0.2;
    ctx.fillStyle = '#ff7d26';
    ctx.beginPath();
    ctx.arc(28, 2, 7 * fl, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff09c';
    ctx.beginPath();
    ctx.arc(28, 2, 3.6 * fl, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'flint_sling') {
    ctx.strokeStyle = '#a67b4b';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(16, 0, 10, -1.1, 1.1);
    ctx.stroke();
    ctx.fillStyle = '#cbd6d9';
    ctx.beginPath();
    ctx.arc(22, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Flint Axe or Copper Cleaver
    ctx.strokeStyle = '#704929';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(7, 3);
    ctx.lineTo(27, 3);
    ctx.stroke();
    ctx.fillStyle = itemId === 'copper_cleaver' ? '#e58644' : '#c2ced2';
    ctx.beginPath();
    ctx.moveTo(22, 2);
    ctx.lineTo(31, -8);
    ctx.quadraticCurveTo(35, 2, 29, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#333b3e';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

export function drawCreature(ctx, c, time) {
  ctx.save();
  ctx.translate(c.x, c.y);

  // Telegraphed danger indicators drawn underneath creature!
  if (c.state === 'telegraph') {
    const p = c.telegraphProgress;
    if (c.type === 'tide_stalker') {
      ctx.save();
      ctx.rotate(c.telegraphDir);
      ctx.fillStyle = `rgba(255, 76, 62, ${0.18 + p * 0.28})`;
      ctx.strokeStyle = `rgba(255, 134, 92, ${0.65 + p * 0.35})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(128 * (0.4 + 0.6 * p), -22);
      ctx.lineTo(138 * (0.4 + 0.6 * p), 0);
      ctx.lineTo(128 * (0.4 + 0.6 * p), 22);
      ctx.lineTo(0, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (c.type === 'barnacle_hulk') {
      const rx = c.telegraphX - c.x;
      const ry = c.telegraphY - c.y;
      ctx.fillStyle = `rgba(255, 118, 48, ${0.14 + p * 0.26})`;
      ctx.beginPath();
      ctx.arc(rx, ry, 82 * p, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 165, 82, 0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rx, ry, 82, 0, Math.PI * 2);
      ctx.stroke();
    } else if (c.type === 'salt_moth') {
      ctx.strokeStyle = `rgba(116, 236, 255, ${0.5 + p * 0.5})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -14, 16 + p * 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(8, 14, 18, 0.38)';
  ctx.beginPath();
  ctx.ellipse(3, c.flying ? 18 : 11, c.radius * 0.95, c.radius * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  const flip = Math.cos(c.facing) < 0 ? -1 : 1;
  const hit = c.hitFlash > 0;
  const bob = Math.sin(c.animPhase) * 2.5;

  ctx.save();
  ctx.scale(flip, 1);

  if (c.type === 'drift_stag') {
    // Graceful ivory-fawn coastal stag with branching antlers
    ctx.strokeStyle = '#6c523c';
    ctx.lineWidth = 2.8;
    const leg = Math.sin(c.animPhase) * 4;
    ctx.beginPath();
    ctx.moveTo(-9, 2);
    ctx.lineTo(-10 + leg, 15);
    ctx.moveTo(8, 2);
    ctx.lineTo(9 - leg, 15);
    ctx.stroke();
    ctx.fillStyle = hit ? '#fff' : '#d8c29d';
    ctx.beginPath();
    ctx.ellipse(0, -2 + bob * 0.5, 16, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Neck & head
    ctx.beginPath();
    ctx.ellipse(13, -12 + bob * 0.5, 6.5, 8.5, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Antlers
    ctx.strokeStyle = '#f2ead9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, -19 + bob * 0.5);
    ctx.lineTo(18, -30 + bob * 0.5);
    ctx.moveTo(16, -24 + bob * 0.5);
    ctx.lineTo(23, -27 + bob * 0.5);
    ctx.moveTo(12, -19 + bob * 0.5);
    ctx.lineTo(9, -28 + bob * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#241c15';
    ctx.beginPath();
    ctx.arc(17, -14 + bob * 0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (c.type === 'tide_crab') {
    // Coral-crimson armored crab
    const scuttle = Math.sin(c.animPhase * 1.4) * 2;
    ctx.strokeStyle = '#993224';
    ctx.lineWidth = 2.4;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6, 4);
      ctx.lineTo(i * 11, 12 + (i % 2 === 0 ? scuttle : -scuttle));
      ctx.stroke();
    }
    ctx.fillStyle = hit ? '#fff' : '#d95338';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f07c59';
    ctx.beginPath();
    ctx.ellipse(-2, -3, 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pincers
    ctx.fillStyle = '#c23f27';
    ctx.beginPath();
    ctx.arc(13, -5 + scuttle * 0.4, 5.5, 0.4, Math.PI * 1.8);
    ctx.fill();
    // Stalked eyes
    ctx.fillStyle = '#181412';
    ctx.beginPath();
    ctx.arc(6, -10, 2, 0, Math.PI * 2);
    ctx.arc(11, -9, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (c.type === 'tide_stalker') {
    // Lean obsidian-indigo amphibious wolf-hound with glowing sea-green dorsal crest & amber eyes
    const stride = Math.sin(c.animPhase * 1.3) * 6;
    ctx.strokeStyle = '#192230';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-12, 3);
    ctx.lineTo(-14 + stride, 15);
    ctx.moveTo(10, 3);
    ctx.lineTo(13 - stride, 15);
    ctx.stroke();
    // Whip tail
    ctx.strokeStyle = '#253548';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-16, -2);
    ctx.quadraticCurveTo(-28, -10 + bob, -32, -2);
    ctx.stroke();
    // Sleek body
    ctx.fillStyle = hit ? '#ffffff' : '#1e2c3d';
    ctx.beginPath();
    ctx.ellipse(0, -1 + bob * 0.5, 19, 10.5, -0.08, 0, Math.PI * 2);
    ctx.fill();
    // Glowing bioluminescent teal dorsal spines!
    ctx.fillStyle = hit ? '#fff' : '#4ce6cc';
    for (let i = -2; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 7 - 3, -9 + bob * 0.5);
      ctx.lineTo(i * 7 + 1, -19 + bob * 0.5);
      ctx.lineTo(i * 7 + 5, -9 + bob * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    // Snarling horned head
    ctx.fillStyle = hit ? '#fff' : '#26384d';
    ctx.beginPath();
    ctx.ellipse(17, -7 + bob * 0.5, 10, 7.5, 0.15, 0, Math.PI * 2);
    ctx.fill();
    // Piercing glowing amber eye
    ctx.fillStyle = '#ffb732';
    ctx.beginPath();
    ctx.arc(21, -9 + bob * 0.5, 2.7, 0, Math.PI * 2);
    ctx.fill();
    // Bone fangs
    ctx.fillStyle = '#f5efe0';
    ctx.beginPath();
    ctx.moveTo(22, -3 + bob * 0.5);
    ctx.lineTo(24, 2 + bob * 0.5);
    ctx.lineTo(26, -3 + bob * 0.5);
    ctx.fill();
  } else if (c.type === 'barnacle_hulk') {
    // Hulking basalt-and-barnacle colossus with glowing ochre seams
    const stomp = Math.sin(c.animPhase * 0.9) * 3;
    ctx.fillStyle = hit ? '#ffffff' : '#3a464c';
    ctx.beginPath();
    ctx.arc(0, -8 + stomp, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b2226';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    if (!hit) {
      // Crusted pale coral & barnacle shoulder plates
      ctx.fillStyle = '#8b9999';
      ctx.beginPath();
      ctx.arc(-10, -18 + stomp, 11, 0, Math.PI * 2);
      ctx.arc(9, -20 + stomp, 9, 0, Math.PI * 2);
      ctx.fill();
      // Glowing molten-ochre fissure cracks
      ctx.strokeStyle = '#ff9d3b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-12, -4 + stomp);
      ctx.lineTo(0, -11 + stomp);
      ctx.lineTo(10, -2 + stomp);
      ctx.stroke();
      // Massive raised boulder fist
      const slamLift = c.state === 'telegraph' ? -14 * c.telegraphProgress : 0;
      ctx.fillStyle = '#4f5f66';
      ctx.beginPath();
      ctx.arc(22, -4 + stomp + slamLift, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#20282b';
      ctx.stroke();
      // Fierce glowing eyes
      ctx.fillStyle = '#ffbe44';
      ctx.beginPath();
      ctx.arc(10, -12 + stomp, 3.2, 0, Math.PI * 2);
      ctx.arc(17, -11 + stomp, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (c.type === 'salt_moth') {
    // Spectral floating sea-glass moth with glowing cyan-violet wings
    const flap = Math.sin(time * 14 + c.animPhase) * 0.45;
    const hoverY = -16 + Math.sin(time * 4 + c.animPhase) * 5;
    ctx.translate(0, hoverY);

    // Translucent luminous wings
    ctx.fillStyle = hit ? '#ffffff' : 'rgba(108, 224, 240, 0.68)';
    ctx.save();
    ctx.rotate(-0.45 + flap);
    ctx.beginPath();
    ctx.ellipse(-10, -6, 15, 8, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.rotate(0.45 - flap);
    ctx.fillStyle = hit ? '#ffffff' : 'rgba(156, 134, 242, 0.68)';
    ctx.beginPath();
    ctx.ellipse(10, -6, 15, 8, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Glowing moth core & trailing filaments
    ctx.fillStyle = hit ? '#fff' : '#d9fbff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(128, 236, 255, 0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-3, 9);
    ctx.quadraticCurveTo(-8, 18, -4, 25);
    ctx.moveTo(3, 9);
    ctx.quadraticCurveTo(8, 18, 4, 25);
    ctx.stroke();
  }

  ctx.restore();

  // Crisp readable health bar above hostile or wounded creatures
  if (c.hostile || c.hp < c.maxHp) {
    const bw = c.type === 'barnacle_hulk' ? 54 : 38;
    const by = c.type === 'barnacle_hulk' ? -46 : c.flying ? -44 : -30;
    const ratio = clamp(c.hp / c.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(14, 16, 20, 0.82)';
    ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, 7);
    ctx.fillStyle = c.hostile ? '#ef5b4c' : '#e6b85c';
    ctx.fillRect(-bw / 2, by, bw * ratio, 5);
  }
  ctx.restore();
}

export function drawItemIcon(ctx, itemId, cx, cy, size = 28) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 28;
  ctx.scale(s, s);

  switch (itemId) {
    case 'flint_axe':
    case 'copper_cleaver': {
      ctx.strokeStyle = '#8b5e34';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, 10);
      ctx.lineTo(7, -8);
      ctx.stroke();
      ctx.fillStyle = itemId === 'copper_cleaver' ? '#e88342' : '#cfdbe0';
      ctx.beginPath();
      ctx.moveTo(2, -9);
      ctx.lineTo(12, -2);
      ctx.quadraticCurveTo(10, 6, 1, 1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2d3538';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }
    case 'flint_sling': {
      ctx.strokeStyle = '#c4965a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 9, -1.2, 2.2);
      ctx.stroke();
      ctx.fillStyle = '#c9d6da';
      ctx.beginPath();
      ctx.arc(5, 4, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'resin_torch': {
      ctx.strokeStyle = '#754b27';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-7, 10);
      ctx.lineTo(4, -3);
      ctx.stroke();
      ctx.fillStyle = '#ff7d26';
      ctx.beginPath();
      ctx.arc(6, -6, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff099';
      ctx.beginPath();
      ctx.arc(6, -6, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'timber': {
      ctx.fillStyle = '#8f5d34';
      ctx.strokeStyle = '#3b2412';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11, -3, 22, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a87143';
      ctx.beginPath();
      ctx.roundRect(-9, -8, 19, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dfc196';
      ctx.beginPath();
      ctx.ellipse(9, -4.5, 2.4, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'stone': {
      ctx.fillStyle = '#8d9ba1';
      ctx.strokeStyle = '#374247';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, 6);
      ctx.lineTo(-7, -6);
      ctx.lineTo(3, -10);
      ctx.lineTo(11, -1);
      ctx.lineTo(7, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bac7cc';
      ctx.beginPath();
      ctx.moveTo(-6, -5);
      ctx.lineTo(2, -8);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'copper': {
      ctx.fillStyle = '#d6783c';
      ctx.strokeStyle = '#5c2f14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9, 6);
      ctx.lineTo(-5, -8);
      ctx.lineTo(6, -9);
      ctx.lineTo(10, 3);
      ctx.lineTo(2, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#62d1b2';
      ctx.beginPath();
      ctx.arc(-2, -1, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'resin': {
      ctx.fillStyle = '#f2a42e';
      ctx.strokeStyle = '#754109';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.quadraticCurveTo(10, 1, 7, 8);
      ctx.quadraticCurveTo(0, 12, -7, 8);
      ctx.quadraticCurveTo(-10, 1, 0, -11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe794';
      ctx.beginPath();
      ctx.arc(-2, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'berry': {
      const pts = [
        [-5, 2],
        [5, 2],
        [0, -4],
      ];
      for (const [bx, by] of pts) {
        ctx.fillStyle = '#c83a62';
        ctx.beginPath();
        ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9bb4';
        ctx.beginPath();
        ctx.arc(bx - 1.5, by - 1.5, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'herb': {
      ctx.strokeStyle = '#5ec48e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, -9);
      ctx.moveTo(0, 2);
      ctx.lineTo(-8, -4);
      ctx.moveTo(0, -1);
      ctx.lineTo(8, -6);
      ctx.stroke();
      ctx.fillStyle = '#d4fae7';
      ctx.beginPath();
      ctx.arc(0, -9, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'meat': {
      ctx.fillStyle = '#d96452';
      ctx.strokeStyle = '#69251c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 1, 10, 7, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5e8cf';
      ctx.beginPath();
      ctx.arc(4, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'hearth_stew': {
      ctx.fillStyle = '#63432c';
      ctx.strokeStyle = '#291a0f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 1, 10, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e58e37';
      ctx.beginPath();
      ctx.ellipse(0, 1, 9, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rising steam curls
      ctx.strokeStyle = 'rgba(255, 245, 224, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -3);
      ctx.quadraticCurveTo(-5, -7, -2, -10);
      ctx.moveTo(3, -3);
      ctx.quadraticCurveTo(5, -7, 2, -10);
      ctx.stroke();
      break;
    }
    case 'resin_salve': {
      ctx.fillStyle = '#458f76';
      ctx.strokeStyle = '#1b4034';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-8, -4, 16, 14, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e6b85c';
      ctx.fillRect(-6, -8, 12, 4);
      ctx.fillStyle = '#f5f2e6';
      ctx.fillRect(-1.6, 0, 3.2, 7.5);
      ctx.fillRect(-3.8, 2.2, 7.6, 3.2);
      break;
    }
    default: {
      ctx.fillStyle = '#d9b97e';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
