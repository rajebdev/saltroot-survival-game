// World renderer: lead-ahead camera, animated surf, Y-sorted entities,
// offscreen dynamic firelight map, weather atmosphere, and off-screen threat indicators.

import { STRUCTURES, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { clamp, dist, lerp } from './rng.js';
import {
  bakeTerrainCanvas,
  drawCreature,
  drawGroundDecor,
  drawItemIcon,
  drawPlayer,
  drawResourceNode,
  drawStructure,
} from './sprites.js';

export class WorldRenderer {
  constructor(world) {
    this.terrainCanvas = bakeTerrainCanvas(world);
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.zoom = 1.55;
    this.camera = { x: world.spawnPoint.x, y: world.spawnPoint.y };
  }

  ensureLightCanvas(w, h) {
    // Half-res lightmap keeps dynamic radial lighting silky-smooth and naturally soft
    const lw = Math.max(1, Math.floor(w * 0.5));
    const lh = Math.max(1, Math.floor(h * 0.5));
    if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
    }
  }

  updateCamera(dt, player, input, viewW, viewH, immediate = false) {
    // Lead slightly toward mouse cursor so approaching threats appear early!
    const halfW = (viewW * 0.5) / this.zoom;
    const halfH = (viewH * 0.5) / this.zoom;
    const offsetX = clamp(((input.mouseX - viewW * 0.5) / this.zoom) * 0.17, -90, 90);
    const offsetY = clamp(((input.mouseY - viewH * 0.5) / this.zoom) * 0.17, -65, 65);
    const targetX = clamp(player.x + offsetX, halfW, WORLD_WIDTH - halfW);
    const targetY = clamp(player.y + offsetY, halfH, WORLD_HEIGHT - halfH);

    if (immediate) {
      this.camera.x = targetX;
      this.camera.y = targetY;
    } else {
      const smooth = 1 - Math.pow(0.0012, dt);
      this.camera.x = lerp(this.camera.x, targetX, smooth);
      this.camera.y = lerp(this.camera.y, targetY, smooth);
    }
  }

  screenToWorld(sx, sy, viewW, viewH) {
    return {
      x: (sx - viewW * 0.5) / this.zoom + this.camera.x,
      y: (sy - viewH * 0.5) / this.zoom + this.camera.y,
    };
  }

  render(ctx, viewW, viewH, state) {
    const { world, player, inventory, buildings, creatures, combat, particles, timeWeather, buildMode, buildType, mouseWorld, time } = state;
    const weather = timeWeather.getWeatherSpec();
    const zoom = this.zoom;

    const shakeMag = combat.cameraShake;
    const shakeX = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag * 1.4 : 0;
    const shakeY = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag * 1.4 : 0;
    const camX = this.camera.x + shakeX;
    const camY = this.camera.y + shakeY;
    const worldViewW = viewW / zoom;
    const worldViewH = viewH / zoom;
    const left = camX - worldViewW * 0.5;
    const top = camY - worldViewH * 0.5;

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-left, -top);

    // 1. Pre-baked painterly archipelago terrain
    ctx.drawImage(this.terrainCanvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 2. Animated shoreline wave shimmer & tide-pool reflections
    this.drawOceanShimmer(ctx, left, top, worldViewW, worldViewH, time);

    // 3. Rain puddle ripples on ground
    if (particles.ripples.length > 0) {
      ctx.strokeStyle = 'rgba(205, 232, 240, 0.42)';
      ctx.lineWidth = 1.1;
      for (const rp of particles.ripples) {
        const a = rp.life / rp.maxLife;
        ctx.globalAlpha = a * 0.55;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 4. Subtle ground flora & coastal details inside viewport
    for (const d of world.decor) {
      if (d.x < left - 30 || d.x > left + worldViewW + 30 || d.y < top - 30 || d.y > top + worldViewH + 30) continue;
      drawGroundDecor(ctx, d, time);
    }

    // 5. Ward cairn soft rune aura on ground
    for (const s of buildings.structures) {
      if (s.type === 'ward_cairn' && s.hp > 0) {
        const pulse = 0.08 + Math.sin(time * 3 + s.pulsePhase) * 0.03;
        const grad = ctx.createRadialGradient(s.x, s.y, 18, s.x, s.y, STRUCTURES.ward_cairn.auraRadius);
        grad.addColorStop(0, `rgba(98, 224, 206, ${pulse * 1.8})`);
        grad.addColorStop(1, 'rgba(98, 224, 206, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s.x, s.y, STRUCTURES.ward_cairn.auraRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Shockwave & step rings
    for (const r of particles.rings) {
      ctx.save();
      ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1) * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Build blueprint ghost preview on ground
    if (buildMode && buildType && STRUCTURES[buildType]) {
      const check = buildings.canPlace(buildType, mouseWorld.x, mouseWorld.y, world, player, inventory);
      const spec = STRUCTURES[buildType];
      drawStructure(
        ctx,
        { type: buildType, x: mouseWorld.x, y: mouseWorld.y, radius: spec.radius, fuel: spec.maxFuel ?? 0, maxFuel: spec.maxFuel ?? 0 },
        time,
        true,
        check.ok
      );
      if (!check.ok) {
        ctx.font = 'bold 12px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff8b78';
        ctx.fillText(check.reason, mouseWorld.x, mouseWorld.y + spec.radius + 20);
      }
    }

    // 8. Grounded pickups with luminous halo
    for (const pk of combat.pickups) {
      if (pk.x < left - 40 || pk.x > left + worldViewW + 40 || pk.y < top - 40 || pk.y > top + worldViewH + 40) continue;
      const bob = Math.sin(pk.bobPhase) * 3.5;
      ctx.fillStyle = 'rgba(255, 226, 150, 0.32)';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 14, 0, Math.PI * 2);
      ctx.fill();
      drawItemIcon(ctx, pk.itemId, pk.x, pk.y + bob, 20);
      if (pk.qty > 1) {
        ctx.font = 'bold 11px sans-serif';
        ctx.fillStyle = '#fff5da';
        ctx.textAlign = 'center';
        ctx.fillText(`×${pk.qty}`, pk.x + 9, pk.y + bob + 11);
      }
    }

    // 9. Depth-sorted world entities (resources, structures, creatures, survivor)
    const drawList = [];
    for (const n of world.nodes) {
      if (n.depleted) continue;
      if (n.x < left - 90 || n.x > left + worldViewW + 90 || n.y < top - 90 || n.y > top + worldViewH + 90) continue;
      drawList.push({ y: n.y, kind: 'node', ref: n });
    }
    for (const s of buildings.structures) {
      if (s.hp <= 0) continue;
      drawList.push({ y: s.type === 'spike_trap' ? s.y - 40 : s.y, kind: 'structure', ref: s });
    }
    for (const c of creatures.creatures) {
      if (c.x < left - 90 || c.x > left + worldViewW + 90 || c.y < top - 90 || c.y > top + worldViewH + 90) continue;
      drawList.push({ y: c.y, kind: 'creature', ref: c });
    }
    drawList.push({ y: player.y, kind: 'player', ref: player });
    drawList.sort((a, b) => a.y - b.y);

    const equipped = inventory.getSelectedItem();
    for (const item of drawList) {
      if (item.kind === 'node') drawResourceNode(ctx, item.ref, time, weather.windX);
      else if (item.kind === 'structure') drawStructure(ctx, item.ref, time);
      else if (item.kind === 'creature') drawCreature(ctx, item.ref, time);
      else drawPlayer(ctx, player, equipped, time);
    }

    // 10. Weapon swing slash arcs
    for (const sw of combat.swingEffects) {
      const a = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.save();
      ctx.translate(sw.x, sw.y - 4);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = a * 0.9;
      ctx.lineWidth = 7 * a + 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius, sw.angle - 0.85, sw.angle + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // 11. Projectiles (Flint sling shots & Salt-Moth chill spores)
    for (const p of combat.projectiles) {
      ctx.save();
      if (p.kind === 'chill_spore') {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 16);
        g.addColorStop(0, '#e6feff');
        g.addColorStop(0.5, 'rgba(104, 224, 255, 0.88)');
        g.addColorStop(1, 'rgba(104, 224, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#e8e2d0';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 224, 156, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 12. Particles (wood chips, sparks, dust, embers)
    for (const p of particles.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 13. Fireflies (dusk/night) or golden pollen motes (day)
    const isNight = timeWeather.isNightOrDusk();
    for (const f of particles.fireflies) {
      const pulse = 0.45 + 0.55 * Math.sin(f.phase * 2.5);
      ctx.fillStyle = isNight ? `rgba(176, 245, 162, ${pulse * 0.85})` : `rgba(255, 245, 198, ${pulse * 0.42})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, isNight ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 14. World interaction hint badge (compact, never blocks structures)
    const interactable = buildings.findInteractable(player);
    if (interactable && !buildMode) {
      const s = interactable.structure;
      ctx.save();
      ctx.font = 'bold 9px Georgia, serif';
      const label = `[E] ${interactable.label}`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(22, 16, 11, 0.84)';
      ctx.strokeStyle = '#d9a452';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(s.x - tw * 0.5 - 7, s.y + 25, tw + 14, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fae7bc';
      ctx.textAlign = 'center';
      ctx.fillText(label, s.x, s.y + 36);
      ctx.restore();
    }

    // 15. Warm additive firelight bloom BEFORE darkness overlay
    this.drawWarmLightBlooms(ctx, player, equipped, buildings, time);

    ctx.restore(); // Back to screen coordinates

    // 16. Dynamic offscreen darkness & cutout firelight map!
    this.drawDynamicLighting(ctx, viewW, viewH, left, top, zoom, player, equipped, buildings, creatures, timeWeather, time);

    // 17. Daylight sunbeams OR Dawn/Dusk golden haze
    this.drawAtmosphereWash(ctx, viewW, viewH, timeWeather, time);

    // 18. Sea Mist ribbons & Storm Rain streaks
    this.drawWeatherOverlay(ctx, viewW, viewH, particles, timeWeather, time);

    // 19. Floating combat & pickup numbers (drawn crisp above darkness so always readable!)
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-left, -top);
    ctx.textAlign = 'center';
    for (const ft of combat.floatingTexts) {
      const a = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.font = `bold ${Math.round(13 * ft.scale)}px Georgia, serif`;
      ctx.fillStyle = 'rgba(10, 8, 6, 0.9)';
      ctx.fillText(ft.text, ft.x + 1.2, ft.y + 1.2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    // 20. Off-screen directional threat indicators (camera warns before danger arrives!)
    this.drawOffscreenThreatIndicators(ctx, viewW, viewH, left, top, zoom, creatures.creatures, time);
  }

  drawOceanShimmer(ctx, left, top, viewW, viewH, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(204, 242, 246, 0.22)';
    ctx.lineWidth = 1.5;
    const step = 128;
    const startX = Math.floor(left / step) * step;
    const startY = Math.floor(top / step) * step;
    for (let y = startY; y < top + viewH + step; y += step) {
      for (let x = startX; x < left + viewW + step; x += step) {
        const jx = x + Math.sin(y * 0.031) * 38;
        const jy = y + Math.cos(x * 0.027) * 28;
        const dx = (jx - WORLD_WIDTH * 0.5) / (WORLD_WIDTH * 0.45);
        const dy = (jy - WORLD_HEIGHT * 0.5) / (WORLD_HEIGHT * 0.45);
        if (Math.hypot(dx, dy) < 0.78) continue;
        const shift = Math.sin(time * 1.6 + jy * 0.018 + jx * 0.011) * 10;
        const alpha = 0.14 + 0.14 * Math.sin(time * 2.2 + jx * 0.05);
        ctx.strokeStyle = `rgba(210, 246, 250, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(jx + shift - 12, jy);
        ctx.quadraticCurveTo(jx + shift, jy - 3.5, jx + shift + 12, jy);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawWarmLightBlooms(ctx, player, equipped, buildings, time) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const addGlow = (x, y, radius, inner, outer) => {
      const g = ctx.createRadialGradient(x, y, 4, x, y, radius);
      g.addColorStop(0, inner);
      g.addColorStop(0.45, outer);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    for (const s of buildings.structures) {
      const r = buildings.getLightRadius(s, time);
      if (r <= 0) continue;
      if (s.type === 'ward_cairn') {
        addGlow(s.x, s.y - 12, r * 0.72, 'rgba(72, 224, 208, 0.28)', 'rgba(54, 165, 162, 0.08)');
      } else {
        addGlow(s.x, s.y - 10, r * 0.92, 'rgba(255, 164, 58, 0.36)', 'rgba(235, 98, 24, 0.14)');
      }
    }

    const playerLight = equipped?.id === 'resin_torch' ? 190 : 95;
    addGlow(
      player.x,
      player.y - 6,
      playerLight,
      equipped?.id === 'resin_torch' ? 'rgba(255, 178, 72, 0.25)' : 'rgba(255, 200, 120, 0.12)',
      'rgba(235, 128, 42, 0.05)'
    );
    ctx.restore();
  }

  drawDynamicLighting(ctx, viewW, viewH, left, top, zoom, player, equipped, buildings, creatures, timeWeather, time) {
    const darkness = timeWeather.getDarknessAlpha();
    if (darkness <= 0.02) return;

    this.ensureLightCanvas(viewW, viewH);
    const lctx = this.lightCtx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const scaleX = (lw / viewW) * zoom;
    const scaleY = (lh / viewH) * zoom;
    const tint = timeWeather.getAmbientTint();

    lctx.save();
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(${tint.r}, ${tint.g}, ${tint.b}, ${darkness})`;
    lctx.fillRect(0, 0, lw, lh);

    // Cut warm light holes out of the darkness mask with silky exponential falloff
    lctx.globalCompositeOperation = 'destination-out';
    const punchLight = (wx, wy, radius, strength = 1) => {
      const sx = (wx - left) * scaleX;
      const sy = (wy - top) * scaleY;
      const sr = radius * scaleX * 1.18;
      if (sx + sr < 0 || sx - sr > lw || sy + sr < 0 || sy - sr > lh) return;
      const g = lctx.createRadialGradient(sx, sy, sr * 0.04, sx, sy, sr);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.32, `rgba(0,0,0,${strength * 0.88})`);
      g.addColorStop(0.62, `rgba(0,0,0,${strength * 0.44})`);
      g.addColorStop(0.84, `rgba(0,0,0,${strength * 0.14})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(sx, sy, sr, 0, Math.PI * 2);
      lctx.fill();
    };

    // Survivor's hip lantern or carried Resin Torch
    const pRad = equipped?.id === 'resin_torch' ? 235 : 138;
    punchLight(player.x, player.y - 6, pRad + Math.sin(time * 9) * 5, 0.96);

    // Structures (Hearth, Braziers, Ward Cairns)
    for (const s of buildings.structures) {
      const rad = buildings.getLightRadius(s, time);
      if (rad > 0) punchLight(s.x, s.y - 8, rad, 1);
    }

    // Subtle bioluminescent glow around Salt-Moths & Stalker eyes so threats read clearly in the dark!
    for (const c of creatures.creatures) {
      if (c.type === 'salt_moth') punchLight(c.x, c.y - 14, 78, 0.78);
      else if (c.type === 'tide_stalker') punchLight(c.x, c.y - 6, 56, 0.52);
      else if (c.type === 'barnacle_hulk') punchLight(c.x, c.y - 8, 68, 0.55);
    }

    lctx.restore();
    ctx.drawImage(this.lightCanvas, 0, 0, viewW, viewH);
  }

  drawAtmosphereWash(ctx, viewW, viewH, timeWeather, time) {
    const phase = timeWeather.getPhase().id;
    ctx.save();
    if (phase === 'day') {
      // Diagonal warm coastal sunbeams from upper-left
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(0, 0, viewW * 0.65, viewH * 0.7);
      grad.addColorStop(0, 'rgba(255, 236, 178, 0.14)');
      grad.addColorStop(0.5, 'rgba(255, 224, 152, 0.04)');
      grad.addColorStop(1, 'rgba(255, 224, 152, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    } else if (phase === 'dusk' || phase === 'dawn') {
      // Rich painterly horizon glow (copper-gold dusk or rose-amber dawn)
      const grad = ctx.createLinearGradient(0, 0, viewW, viewH);
      if (phase === 'dusk') {
        grad.addColorStop(0, 'rgba(232, 118, 56, 0.16)');
        grad.addColorStop(0.55, 'rgba(122, 66, 118, 0.08)');
        grad.addColorStop(1, 'rgba(28, 42, 78, 0.12)');
      } else {
        grad.addColorStop(0, 'rgba(246, 186, 112, 0.16)');
        grad.addColorStop(0.6, 'rgba(130, 168, 190, 0.06)');
        grad.addColorStop(1, 'rgba(42, 64, 88, 0.08)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // Subtle cinematic edge vignette
    const vig = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      Math.min(viewW, viewH) * 0.36,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(7, 13, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  drawWeatherOverlay(ctx, viewW, viewH, particles, timeWeather, time) {
    const weather = timeWeather.getWeatherSpec();
    ctx.save();

    // Layered drifting sea mist ribbons
    if (weather.mistAlpha > 0.06) {
      for (let i = 0; i < 4; i++) {
        const mx = ((time * (18 + i * 7) + i * 370) % (viewW + 520)) - 260;
        const my = 110 + i * 175 + Math.sin(time * 0.7 + i) * 28;
        const g = ctx.createRadialGradient(mx, my, 20, mx, my, 260);
        g.addColorStop(0, `rgba(182, 214, 222, ${weather.mistAlpha * 0.55})`);
        g.addColorStop(1, 'rgba(182, 214, 222, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(mx, my, 280, 90, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Slanted storm rain streaks
    if (particles.rain.length > 0) {
      ctx.strokeStyle = 'rgba(196, 226, 240, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      const dx = weather.windX * 0.045;
      for (const d of particles.rain) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + dx, d.y + d.len);
      }
      ctx.stroke();
    }

    // Electric sheet-lightning flash during Tide Storms
    if (timeWeather.lightningFlash > 0.02) {
      ctx.fillStyle = `rgba(216, 238, 255, ${timeWeather.lightningFlash * 0.32})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    ctx.restore();
  }

  drawOffscreenThreatIndicators(ctx, viewW, viewH, left, top, zoom, creatures, time) {
    const pad = 56;
    const pulse = 0.75 + 0.25 * Math.sin(time * 8);
    ctx.save();
    for (const c of creatures) {
      if (!c.hostile || c.hp <= 0) continue;
      const sx = (c.x - left) * zoom;
      const sy = (c.y - top) * zoom;
      const inView = sx > 28 && sx < viewW - 28 && sy > 28 && sy < viewH - 28;
      if (inView) continue;

      const d = dist(c.x, c.y, left + (viewW * 0.5) / zoom, top + (viewH * 0.5) / zoom);
      if (d > 820) continue;

      const ang = Math.atan2(sy - viewH * 0.5, sx - viewW * 0.5);
      const ix = clamp(sx, pad, viewW - pad);
      const iy = clamp(sy, pad + 38, viewH - pad - 48);

      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(ang);
      ctx.fillStyle = c.type === 'salt_moth' ? `rgba(116, 226, 248, ${pulse})` : `rgba(244, 90, 72, ${pulse})`;
      ctx.strokeStyle = '#1b110d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-9, -10);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-9, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
