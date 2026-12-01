// Diegetic carved-wood & hammered-brass HUD renderer matching Saltroot's coastal art style.
// Draws vitals, celestial day/night dial, minimap, hotbar, interactive build/craft panels, and overlays.

import { CRAFT_RECIPES, ITEMS, STRUCTURES, STRUCTURE_ORDER, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { clamp } from './rng.js';
import { drawItemIcon } from './sprites.js';

function drawWoodPanel(ctx, x, y, w, h, radius = 10, border = '#c9974c') {
  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(7, 10, 13, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 4, w, h, radius);
  ctx.fill();

  // Dark weathered cedar body
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(42, 31, 22, 0.94)');
  g.addColorStop(1, 'rgba(25, 19, 14, 0.95)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();

  // Hammered brass rim
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Inner engraved highlight
  ctx.strokeStyle = 'rgba(255, 232, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 2.5, y + 2.5, w - 5, h - 5, Math.max(4, radius - 2));
  ctx.stroke();
  ctx.restore();
}

export class HudRenderer {
  constructor() {
    this.hitRegions = [];
  }

  hitTest(x, y) {
    for (let i = this.hitRegions.length - 1; i >= 0; i--) {
      const r = this.hitRegions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  render(ctx, viewW, viewH, state) {
    this.hitRegions = [];
    if (state.mode === 'title') {
      this.drawTitleOverlay(ctx, viewW, viewH, state);
      return;
    }

    this.drawVitalsPanel(ctx, state);
    this.drawCelestialAndMinimap(ctx, viewW, state);
    this.drawHotbar(ctx, viewW, viewH, state);
    this.drawBuildStrip(ctx, viewW, viewH, state);
    if (state.craftOpen) {
      this.drawCraftDrawer(ctx, state);
    }
    this.drawToast(ctx, viewW, state);

    if (state.mode === 'gameover') {
      this.drawGameOverOverlay(ctx, viewW, viewH, state);
    }
  }

  drawVitalsPanel(ctx, state) {
    const { player, buildings, inventory } = state;
    const x = 18;
    const y = 16;
    const w = 252;
    const h = 114;
    drawWoodPanel(ctx, x, y, w, h, 12);

    const drawBar = (bx, by, bw, bh, val, max, colA, colB, label, iconKind) => {
      const ratio = clamp(val / max, 0, 1);
      // Icon badge
      ctx.save();
      ctx.fillStyle = 'rgba(15, 11, 8, 0.8)';
      ctx.beginPath();
      ctx.arc(bx + 11, by + bh * 0.5, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colA;
      if (iconKind === 'hp') {
        ctx.beginPath();
        ctx.arc(bx + 8.5, by + bh * 0.5 - 1.5, 3.6, 0, Math.PI * 2);
        ctx.arc(bx + 13.5, by + bh * 0.5 - 1.5, 3.6, 0, Math.PI * 2);
        ctx.moveTo(bx + 5.2, by + bh * 0.5);
        ctx.lineTo(bx + 11, by + bh * 0.5 + 6);
        ctx.lineTo(bx + 16.8, by + bh * 0.5);
        ctx.fill();
      } else if (iconKind === 'hunger') {
        ctx.beginPath();
        ctx.ellipse(bx + 11, by + bh * 0.5, 5.5, 4, -0.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(bx + 11, by + bh * 0.5 - 6);
        ctx.quadraticCurveTo(bx + 16, by + bh * 0.5 + 1, bx + 11, by + bh * 0.5 + 6);
        ctx.quadraticCurveTo(bx + 6, by + bh * 0.5 + 1, bx + 11, by + bh * 0.5 - 6);
        ctx.fill();
      }
      ctx.restore();

      const trackX = bx + 26;
      const trackW = bw - 26;
      ctx.fillStyle = 'rgba(11, 9, 7, 0.85)';
      ctx.beginPath();
      ctx.roundRect(trackX, by, trackW, bh, 5);
      ctx.fill();

      const grad = ctx.createLinearGradient(trackX, by, trackX + trackW, by);
      grad.addColorStop(0, colA);
      grad.addColorStop(1, colB);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(trackX + 1.5, by + 1.5, Math.max(0, (trackW - 3) * ratio), bh - 3, 4);
      ctx.fill();

      ctx.font = 'bold 12px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
      ctx.fillText(label, trackX + 8, by + bh - 3.5);
      ctx.fillStyle = '#fff8e8';
      ctx.fillText(label, trackX + 7, by + bh - 4.5);

      const numText = `${Math.ceil(val)}/${max}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(10, 8, 6, 0.88)';
      ctx.fillText(numText, trackX + trackW - 6, by + bh - 3.5);
      ctx.fillStyle = '#fff8e8';
      ctx.fillText(numText, trackX + trackW - 7, by + bh - 4.5);
    };

    drawBar(x + 12, y + 12, w - 24, 19, player.hp, player.maxHp, '#d94841', '#f0715b', 'HEALTH', 'hp');
    drawBar(x + 12, y + 38, w - 24, 19, player.hunger, player.maxHunger, '#d6882e', '#f2bd57', 'HUNGER', 'hunger');
    const cold = player.warmth < 32;
    drawBar(
      x + 12,
      y + 64,
      w - 24,
      19,
      player.warmth,
      player.maxWarmth,
      cold ? '#4baad6' : '#e06c28',
      cold ? '#9ce3ff' : '#ffb84d',
      'WARMTH',
      'warmth'
    );

    // Compact stamina strip + Hearth warmth indicator
    const stamX = x + 38;
    const stamW = w - 50;
    ctx.fillStyle = 'rgba(10, 9, 7, 0.8)';
    ctx.fillRect(stamX, y + 90, stamW, 6);
    ctx.fillStyle = '#74d19a';
    ctx.fillRect(stamX + 1, y + 91, (stamW - 2) * clamp(player.stamina / player.maxStamina, 0, 1), 4);

    const nearFire = buildings.isNearLitHearth(player.x, player.y, 260) || inventory.getSelectedItem()?.id === 'resin_torch';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = nearFire ? '#ffcf75' : cold ? '#8fe0ff' : '#cbbca0';
    ctx.fillText(nearFire ? '● WARM HEARTH SHELTER' : cold ? '❄ FREEZING — FIND FIRE' : 'STAMINA', x + 16, y + 107);
  }

  drawCelestialAndMinimap(ctx, viewW, state) {
    const { timeWeather, world, player, buildings, creatures } = state;
    const phase = timeWeather.getPhase();
    const weather = timeWeather.getWeatherSpec();

    // Top-right Day/Night & Weather plaque
    const px = viewW - 228;
    const py = 16;
    const pw = 210;
    const ph = 72;
    drawWoodPanel(ctx, px, py, pw, ph, 12);

    // Rotating Sun/Moon Celestial Wheel
    const cx = px + 36;
    const cy = py + 36;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = phase.hostile ? '#162540' : '#2a6b7d';
    ctx.fill();
    ctx.strokeStyle = '#d9a452';
    ctx.lineWidth = 2;
    ctx.stroke();

    const sunAngle = timeWeather.timeOfDay * Math.PI * 2 - Math.PI * 0.5;
    const sx = cx + Math.cos(sunAngle) * 12;
    const sy = cy + Math.sin(sunAngle) * 12;
    const mx = cx - Math.cos(sunAngle) * 12;
    const my = cy - Math.sin(sunAngle) * 12;

    // Sun orb
    ctx.fillStyle = '#ffd35c';
    ctx.beginPath();
    ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    // Crescent moon orb
    ctx.fillStyle = '#d6ecff';
    ctx.beginPath();
    ctx.arc(mx, my, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillStyle = phase.hostile ? '#ffb480' : '#fae8c0';
    ctx.fillText(`DAY ${timeWeather.day} · ${phase.label}`, px + 68, py + 28);

    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = weather.rainRate > 0 ? '#93d8f5' : '#cbbca0';
    ctx.fillText(weather.label, px + 68, py + 46);

    const hostiles = creatures.creatures.filter((c) => c.hostile).length;
    ctx.font = '10px sans-serif';
    ctx.fillStyle = hostiles > 0 ? '#ff8573' : '#9ed4a4';
    ctx.fillText(hostiles > 0 ? `▲ ${hostiles} THREAT${hostiles > 1 ? 'S' : ''} NEAR` : '● COAST CALM', px + 68, py + 62);

    // Circular Coastal Minimap beneath clock
    const mr = 54;
    const mcx = viewW - 74;
    const mcy = py + ph + mr + 14;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 14, 0.55)';
    ctx.beginPath();
    ctx.arc(mcx + 2, mcy + 3, mr + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(mcx, mcy, mr, 0, Math.PI * 2);
    ctx.clip();

    // Draw scaled island preview centered on world
    ctx.drawImage(state.terrainCanvas, mcx - mr, mcy - mr, mr * 2, mr * 2);
    const toMapX = (wx) => mcx - mr + (wx / WORLD_WIDTH) * mr * 2;
    const toMapY = (wy) => mcy - mr + (wy / WORLD_HEIGHT) * mr * 2;

    // Structures on minimap
    for (const s of buildings.structures) {
      ctx.fillStyle = s.type === 'hearth' || s.type === 'brazier' ? '#ffb648' : '#d6b482';
      ctx.beginPath();
      ctx.arc(toMapX(s.x), toMapY(s.y), s.type === 'hearth' ? 3.5 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hostile threat radar dots
    for (const c of creatures.creatures) {
      if (!c.hostile) continue;
      ctx.fillStyle = c.type === 'salt_moth' ? '#7ce8ff' : '#ff5a4a';
      ctx.beginPath();
      ctx.arc(toMapX(c.x), toMapY(c.y), 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Survivor marker
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1b140d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(toMapX(player.x), toMapY(player.y), 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Brass compass ring
    ctx.strokeStyle = '#c9974c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(mcx, mcy, mr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillStyle = '#fae7bc';
    ctx.textAlign = 'center';
    ctx.fillText('N', mcx, mcy - mr + 12);
  }

  drawHotbar(ctx, viewW, viewH, state) {
    const { inventory } = state;
    const slotSize = 54;
    const gap = 7;
    const totalW = inventory.hotbar.length * slotSize + (inventory.hotbar.length - 1) * gap + 22;
    const x = Math.round((viewW - totalW) * 0.5);
    const y = viewH - 86;
    drawWoodPanel(ctx, x, y, totalW, 70, 12);

    for (let i = 0; i < inventory.hotbar.length; i++) {
      const sx = x + 11 + i * (slotSize + gap);
      const sy = y + 8;
      const itemId = inventory.hotbar[i];
      const selected = i === inventory.selectedSlot;

      ctx.fillStyle = selected ? 'rgba(132, 92, 42, 0.52)' : 'rgba(14, 11, 8, 0.72)';
      ctx.strokeStyle = selected ? '#f6cb70' : '#735838';
      ctx.lineWidth = selected ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(sx, sy, slotSize, slotSize, 8);
      ctx.fill();
      ctx.stroke();

      // Hotkey numeral
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = selected ? '#ffe6a8' : '#9c8c72';
      ctx.textAlign = 'left';
      ctx.fillText(`${i + 1}`, sx + 5, sy + 12);

      if (itemId) {
        drawItemIcon(ctx, itemId, sx + slotSize * 0.5, sy + slotSize * 0.5 - 2, 28);
        const count = inventory.getCount(itemId);
        if (ITEMS[itemId]?.stackable) {
          ctx.font = 'bold 12px sans-serif';
          ctx.fillStyle = '#fff5dc';
          ctx.textAlign = 'right';
          ctx.fillText(`${count}`, sx + slotSize - 5, sy + slotSize - 5);
        }
      }

      this.hitRegions.push({ type: 'hotbar', index: i, x: sx, y: sy, w: slotSize, h: slotSize });
    }

    // Selected item name + crisp action prompt bar above hotbar
    const selected = inventory.getSelectedItem();
    const caption = selected
      ? `${selected.name} — ${selected.desc}`
      : 'Empty Slot — Gather Cedar, Flint & Sea-Figs to survive the night';
    ctx.font = '12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12, 10, 8, 0.75)';
    ctx.fillText(caption, viewW * 0.5 + 1, y - 9);
    ctx.fillStyle = '#f5e4be';
    ctx.fillText(caption, viewW * 0.5, y - 10);

    // Compact Craft & Build toggle buttons beside hotbar
    const btnY = y + 12;
    const drawActionBtn = (bx, label, active, actionType) => {
      const bw = 96;
      const bh = 44;
      drawWoodPanel(ctx, bx, btnY, bw, bh, 9, active ? '#f6cb70' : '#9a7846');
      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillStyle = active ? '#ffe8a8' : '#e6d6b5';
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw * 0.5, btnY + 27);
      this.hitRegions.push({ type: actionType, x: bx, y: btnY, w: bw, h: bh });
    };

    drawActionBtn(x - 108, '[C] CRAFT', state.craftOpen, 'toggle_craft');
    drawActionBtn(x + totalW + 12, '[B] BUILD', state.buildMode, 'toggle_build');
  }

  drawBuildStrip(ctx, viewW, viewH, state) {
    if (!state.buildMode) return;
    const { inventory, buildType } = state;
    const cardW = 136;
    const cardH = 68;
    const gap = 8;
    const totalW = STRUCTURE_ORDER.length * cardW + (STRUCTURE_ORDER.length - 1) * gap + 20;
    const x = Math.round((viewW - totalW) * 0.5);
    const y = viewH - 184;
    drawWoodPanel(ctx, x, y, totalW, cardH + 22, 11, '#e0ac58');

    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = '#f5d48e';
    ctx.textAlign = 'left';
    ctx.fillText('BUILD MODE — Click island to place · Right-click or [B] to exit', x + 12, y + 15);

    for (let i = 0; i < STRUCTURE_ORDER.length; i++) {
      const id = STRUCTURE_ORDER[i];
      const spec = STRUCTURES[id];
      const cx = x + 10 + i * (cardW + gap);
      const cy = y + 22;
      const affordable = inventory.has(spec.cost);
      const active = buildType === id;

      ctx.fillStyle = active ? 'rgba(138, 96, 40, 0.6)' : 'rgba(16, 12, 9, 0.78)';
      ctx.strokeStyle = active ? '#ffe08c' : affordable ? '#7c6542' : '#4a352c';
      ctx.lineWidth = active ? 2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH - 6, 8);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillStyle = affordable ? '#faf0d4' : '#8f7d6a';
      ctx.textAlign = 'left';
      ctx.fillText(spec.short, cx + 8, cy + 18);

      const costStr = Object.entries(spec.cost)
        .map(([k, v]) => `${v} ${ITEMS[k]?.short ?? k}`)
        .join(' · ');
      ctx.font = '9.5px sans-serif';
      ctx.fillStyle = affordable ? '#9ee8a6' : '#e08572';
      ctx.fillText(costStr, cx + 8, cy + 36, cardW - 14);

      ctx.fillStyle = '#c4b496';
      ctx.font = '9.5px sans-serif';
      ctx.fillText(spec.lightRadius ? 'Light & Shelter' : spec.damage ? 'Trap Defense' : 'Camp Defense', cx + 8, cy + 52);

      this.hitRegions.push({ type: 'select_build', buildId: id, x: cx, y: cy, w: cardW, h: cardH - 6 });
    }
  }

  drawCraftDrawer(ctx, state) {
    const { inventory, buildings, player } = state;
    const nearFire = buildings.isNearLitHearth(player.x, player.y, 240);
    const x = 18;
    const y = 142;
    const w = 278;
    const rowH = 56;
    const h = 44 + CRAFT_RECIPES.length * rowH + 10;
    drawWoodPanel(ctx, x, y, w, h, 12, '#d9a452');

    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillStyle = '#fae6b8';
    ctx.textAlign = 'left';
    ctx.fillText('FIELD CRAFTING', x + 14, y + 23);

    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = nearFire ? '#ffcf75' : '#a89a82';
    ctx.fillText(nearFire ? '● HEARTH LIT' : 'NO HEARTH NEARBY', x + w - 14, y + 22);

    for (let i = 0; i < CRAFT_RECIPES.length; i++) {
      const r = CRAFT_RECIPES[i];
      const ry = y + 36 + i * rowH;
      const can = inventory.canCraft(r, nearFire);
      const spec = ITEMS[r.output];

      ctx.fillStyle = can ? 'rgba(66, 52, 34, 0.72)' : 'rgba(18, 14, 11, 0.65)';
      ctx.strokeStyle = can ? '#cfa15a' : '#4a3d30';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x + 10, ry, w - 20, rowH - 6, 8);
      ctx.fill();
      ctx.stroke();

      drawItemIcon(ctx, r.output, x + 31, ry + 25, 24);

      ctx.textAlign = 'left';
      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillStyle = can ? '#fff4d6' : '#8f8270';
      ctx.fillText(spec.name, x + 52, ry + 18);

      const costText = Object.entries(r.cost)
        .map(([k, v]) => `${v} ${ITEMS[k]?.short ?? k}`)
        .join(' + ');
      ctx.font = '10px sans-serif';
      ctx.fillStyle = can ? '#9ee8a6' : '#d68270';
      ctx.fillText(costText, x + 52, ry + 32);

      ctx.fillStyle = '#c4b698';
      ctx.fillText(r.tag, x + 52, ry + 45);

      if (can) {
        ctx.fillStyle = '#d9a452';
        ctx.beginPath();
        ctx.roundRect(x + w - 66, ry + 14, 48, 22, 5);
        ctx.fill();
        ctx.font = 'bold 10px sans-serif';
        ctx.fillStyle = '#1e140c';
        ctx.textAlign = 'center';
        ctx.fillText('MAKE', x + w - 42, ry + 29);
      }

      this.hitRegions.push({ type: 'craft', recipeId: r.id, x: x + 10, y: ry, w: w - 20, h: rowH - 6 });
    }
  }

  drawToast(ctx, viewW, state) {
    if (!state.toast || state.toastTimer <= 0) return;
    const alpha = clamp(state.toastTimer, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 14px Georgia, serif';
    const tw = ctx.measureText(state.toast).width;
    const x = Math.round((viewW - tw) * 0.5 - 22);
    const y = 20;
    drawWoodPanel(ctx, x, y, tw + 44, 34, 10, '#e6b25e');
    ctx.fillStyle = '#ffefc9';
    ctx.textAlign = 'center';
    ctx.fillText(state.toast, viewW * 0.5, y + 22);
    ctx.restore();
  }

  drawTitleOverlay(ctx, viewW, viewH, state) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 24, 0.44)';
    ctx.fillRect(0, 0, viewW, viewH);

    const w = 520;
    const h = 340;
    const x = Math.round((viewW - w) * 0.5);
    const y = Math.round((viewH - h) * 0.5);
    drawWoodPanel(ctx, x, y, w, h, 16, '#e6b562');

    ctx.textAlign = 'center';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillStyle = '#f9e3b2';
    ctx.fillText('SALTROOT', viewW * 0.5, y + 82);

    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillStyle = '#a4d9d2';
    ctx.fillText('Tidal Archipelago Survival', viewW * 0.5, y + 112);

    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = '#e8dbc2';
    ctx.fillText('Gather cedar, flint, copper & amber resin by day.', viewW * 0.5, y + 156);
    ctx.fillText('Build a Hearth, raise palisades, and outlast the Tide-Stalkers by night.', viewW * 0.5, y + 180);

    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#c8ba9e';
    ctx.fillText('WASD Move · LMB Chop / Attack · Space Dodge · E Stoke · B Build · C Craft · F Eat', viewW * 0.5, y + 216);

    const bx = Math.round(viewW * 0.5 - 108);
    const by = y + 248;
    const bw = 216;
    const bh = 52;
    const g = ctx.createLinearGradient(bx, by, bx, by + bh);
    g.addColorStop(0, '#e8ae54');
    g.addColorStop(1, '#b87629');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    ctx.strokeStyle = '#fff0c4';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillStyle = '#1f140b';
    ctx.fillText('BEGIN SURVIVAL', viewW * 0.5, by + 32);

    this.hitRegions.push({ type: 'start_game', x: bx, y: by, w: bw, h: bh });
    ctx.restore();
  }

  drawGameOverOverlay(ctx, viewW, viewH, state) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.62)';
    ctx.fillRect(0, 0, viewW, viewH);

    const w = 440;
    const h = 280;
    const x = Math.round((viewW - w) * 0.5);
    const y = Math.round((viewH - h) * 0.5);
    drawWoodPanel(ctx, x, y, w, h, 16, '#df6e58');

    ctx.textAlign = 'center';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.fillStyle = '#ffb59e';
    ctx.fillText('CLAIMED BY THE TIDE', viewW * 0.5, y + 66);

    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = '#f0e2c6';
    ctx.fillText(state.deathCause || 'The night took its toll.', viewW * 0.5, y + 102);

    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = '#d9c8a8';
    ctx.fillText(
      `Days Survived: ${state.timeWeather.day}   ·   Gathered: ${state.combat.gatheredTotal}   ·   Foes Slain: ${state.combat.kills}`,
      viewW * 0.5,
      y + 148
    );

    const bx = Math.round(viewW * 0.5 - 98);
    const by = y + 190;
    const bw = 196;
    const bh = 48;
    ctx.fillStyle = '#d99a44';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = '#1d130a';
    ctx.fillText('TRY AGAIN [R]', viewW * 0.5, by + 30);

    this.hitRegions.push({ type: 'restart_game', x: bx, y: by, w: bw, h: bh });
    ctx.restore();
  }
}
