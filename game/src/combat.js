// Combat swings, ranged projectiles, gathering hits, pickups, floating numbers, and juicy feedback.

import { CREATURE_ARCHETYPES, ITEMS } from './config.js';
import { clamp, dist, intRange } from './rng.js';
import { RESOURCE_TYPES } from './world.js';

export class CombatSystem {
  constructor() {
    this.projectiles = [];
    this.pickups = [];
    this.floatingTexts = [];
    this.swingEffects = [];
    this.hitStopTimer = 0;
    this.cameraShake = 0;
    this.kills = 0;
    this.gatheredTotal = 0;
  }

  clear() {
    this.projectiles = [];
    this.pickups = [];
    this.floatingTexts = [];
    this.swingEffects = [];
    this.hitStopTimer = 0;
    this.cameraShake = 0;
    this.kills = 0;
    this.gatheredTotal = 0;
  }

  addCameraShake(amount) {
    this.cameraShake = Math.min(18, Math.max(this.cameraShake, amount));
  }

  spawnFloatingText(x, y, text, color = '#f6ecd4', scale = 1) {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  spawnPickup(x, y, itemId, qty = 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 55 + Math.random() * 55;
    this.pickups.push({
      itemId,
      qty,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      bobPhase: Math.random() * Math.PI * 2,
      life: 45,
      collectDelay: 0.22,
    });
  }

  spawnEnemySpore(x, y, angle, damage, warmthDrain) {
    this.projectiles.push({
      fromPlayer: false,
      kind: 'chill_spore',
      x,
      y,
      vx: Math.cos(angle) * 230,
      vy: Math.sin(angle) * 230,
      radius: 9,
      damage,
      warmthDrain,
      life: 2.2,
    });
  }

  performPrimaryAction(player, aimAngle, world, creatures, inventory, particles, audio, rng) {
    if (player.attackCooldown > 0) return false;
    const equipped = inventory.getSelectedItem();

    // If holding food or medicine, consume it directly on click
    if (equipped && (equipped.category === 'food' || equipped.category === 'medicine')) {
      return this.consumeItem(player, equipped.id, inventory, particles, audio);
    }

    // Ranged Flint Sling
    if (equipped && equipped.id === 'flint_sling') {
      if (inventory.getCount('stone') <= 0) {
        this.spawnFloatingText(player.x, player.y - 34, 'No Flint Ammo!', '#ff9678');
        player.attackCooldown = 0.3;
        return false;
      }
      inventory.remove('stone', 1);
      player.attackCooldown = equipped.cooldown;
      player.stamina = Math.max(0, player.stamina - equipped.staminaCost);
      player.swingAnim = 0.2;
      this.projectiles.push({
        fromPlayer: true,
        kind: 'flint_shot',
        x: player.x + Math.cos(aimAngle) * 22,
        y: player.y + Math.sin(aimAngle) * 22,
        vx: Math.cos(aimAngle) * 520,
        vy: Math.sin(aimAngle) * 520,
        radius: 7,
        damage: equipped.damage,
        life: 0.9,
      });
      audio.playSling();
      particles.spawnSpark(player.x + Math.cos(aimAngle) * 22, player.y + Math.sin(aimAngle) * 22, '#f0d8a8');
      return true;
    }

    // Melee tool / torch / barehand swing
    const tool = equipped && (equipped.category === 'tool' || equipped.category === 'light') ? equipped : ITEMS.flint_axe;
    const hasEquippedTool = equipped && (equipped.category === 'tool' || equipped.category === 'light');
    const damage = hasEquippedTool ? tool.damage : 12;
    const harvestPower = hasEquippedTool ? tool.harvestPower ?? 14 : 10;
    const range = hasEquippedTool ? tool.range : 64;
    const isFire = tool.id === 'resin_torch';

    player.attackCooldown = tool.cooldown ?? 0.35;
    player.stamina = Math.max(0, player.stamina - (tool.staminaCost ?? 7));
    player.swingAnim = 0.24;
    player.swingDir = aimAngle;

    this.swingEffects.push({
      x: player.x,
      y: player.y,
      angle: aimAngle,
      radius: range * 0.9,
      color: isFire ? '#ffae42' : tool.id === 'copper_cleaver' ? '#f5b06e' : '#e8dec8',
      life: 0.18,
      maxLife: 0.18,
    });
    audio.playSwing(isFire);

    let hitAnything = false;

    // 1. Check creatures inside the frontal 130-degree arc
    for (const c of creatures) {
      if (c.hp <= 0) continue;
      const d = dist(player.x, player.y, c.x, c.y);
      if (d > range + c.radius) continue;
      const angleTo = Math.atan2(c.y - player.y, c.x - player.x);
      let diff = angleTo - aimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 1.15) continue;

      const totalDmg = damage + (isFire && c.nocturnal ? tool.burnBonus : 0);
      c.hp -= totalDmg;
      c.hitFlash = 0.22;
      c.knockX = Math.cos(angleTo) * 240;
      c.knockY = Math.sin(angleTo) * 240;
      hitAnything = true;

      this.hitStopTimer = 0.032;
      this.addCameraShake(5.5);
      this.spawnFloatingText(c.x, c.y - c.radius - 10, `-${totalDmg}`, isFire ? '#ffb84d' : '#fff1d0', 1.15);
      particles.spawnHitBurst(c.x, c.y, isFire ? '#ff9d3b' : '#ffe3b3', 10);
      audio.playHit('flesh');
    }

    // 2. Check gatherable resource nodes in arc
    let bestNode = null;
    let bestNodeDist = range + 28;
    for (const n of world.nodes) {
      if (n.depleted) continue;
      const d = dist(player.x, player.y, n.x, n.y);
      if (d > range + n.radius) continue;
      const angleTo = Math.atan2(n.y - player.y, n.x - player.x);
      let diff = angleTo - aimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 1.05) continue;
      if (d < bestNodeDist) {
        bestNodeDist = d;
        bestNode = n;
      }
    }

    if (bestNode) {
      hitAnything = true;
      bestNode.hp -= harvestPower;
      bestNode.hitFlash = 0.16;
      bestNode.shakeTime = 0.22;
      bestNode.shakeDirX = Math.cos(aimAngle);
      bestNode.shakeDirY = Math.sin(aimAngle);
      this.addCameraShake(3.2);

      const isStone = bestNode.type === 'basalt' || bestNode.type === 'copper_vein';
      const isFoliage = bestNode.type === 'sea_fig' || bestNode.type === 'salt_herb';
      const chipColor = isStone ? '#b8c4c9' : isFoliage ? '#93c872' : '#c69358';
      particles.spawnHitBurst(bestNode.x, bestNode.y - 8, chipColor, 8);
      audio.playHit(isStone ? 'stone' : isFoliage ? 'leaf' : 'wood');

      if (bestNode.hp <= 0) {
        bestNode.depleted = true;
        const spec = RESOURCE_TYPES[bestNode.type];
        bestNode.regrowTimer = spec.regrowSec;
        for (const drop of spec.drops) {
          const qty = intRange(rng, drop.min, drop.max);
          if (qty > 0) {
            this.spawnPickup(bestNode.x, bestNode.y, drop.item, qty);
          }
        }
        particles.spawnHitBurst(bestNode.x, bestNode.y - 10, chipColor, 15);
      }
    }

    return hitAnything;
  }

  consumeItem(player, itemId, inventory, particles, audio) {
    const spec = ITEMS[itemId];
    if (!spec || inventory.getCount(itemId) <= 0) return false;
    inventory.remove(itemId, 1);

    if (spec.hunger) player.hunger = clamp(player.hunger + spec.hunger, 0, player.maxHunger);
    if (spec.health) player.hp = clamp(player.hp + spec.health, 0, player.maxHp);
    if (spec.warmth) player.warmth = clamp(player.warmth + spec.warmth, 0, player.maxWarmth);

    const msg =
      spec.id === 'resin_salve'
        ? `+${spec.health} HEALTH`
        : spec.id === 'hearth_stew'
          ? `+${spec.hunger} FOOD · +${spec.warmth} WARMTH`
          : `+${spec.hunger} HUNGER`;
    this.spawnFloatingText(player.x, player.y - 36, msg, '#9ef0a8', 1.05);
    particles.spawnRing(player.x, player.y, 34, '#9ef0a8');
    audio.playConsume();
    return true;
  }

  damagePlayer(player, amount, sourceX, sourceY, particles, audio) {
    if (player.invulnTimer > 0 || player.hp <= 0) return false;
    player.hp = Math.max(0, player.hp - amount);
    player.invulnTimer = 0.55;
    player.hitFlash = 0.25;
    const away = Math.atan2(player.y - sourceY, player.x - sourceX);
    player.knockX = Math.cos(away) * 210;
    player.knockY = Math.sin(away) * 210;
    this.addCameraShake(9);
    this.hitStopTimer = 0.04;
    this.spawnFloatingText(player.x, player.y - 38, `-${amount}`, '#ff6c5c', 1.2);
    particles.spawnHitBurst(player.x, player.y, '#ff6c5c', 10);
    audio.playPlayerHurt();
    return true;
  }

  onCreatureKilled(c, particles, audio, rng) {
    const spec = CREATURE_ARCHETYPES[c.type];
    this.kills += 1;
    particles.spawnHitBurst(c.x, c.y, c.hostile ? '#7be0d6' : '#e8c499', 18);
    particles.spawnRing(c.x, c.y, c.radius * 2.1, c.hostile ? '#7be0d6' : '#f2d9a2');
    audio.playCreatureDeath();
    if (spec?.drops) {
      for (const drop of spec.drops) {
        const qty = intRange(rng, drop.min, drop.max);
        if (qty > 0) this.spawnPickup(c.x, c.y, drop.item, qty);
      }
    }
  }

  update(dt, player, creatures, buildings, inventory, particles, audio) {
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 28);
    }

    // Swing arcs
    for (const s of this.swingEffects) s.life -= dt;
    this.swingEffects = this.swingEffects.filter((s) => s.life > 0);

    // Projectiles
    const keptProj = [];
    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.kind === 'chill_spore' && Math.random() < dt * 18) {
        particles.spawnSpark(p.x, p.y, '#7be8ff');
      }

      let hit = false;
      if (p.fromPlayer) {
        for (const c of creatures) {
          if (c.hp <= 0) continue;
          if (dist(p.x, p.y, c.x, c.y) < p.radius + c.radius) {
            c.hp -= p.damage;
            c.hitFlash = 0.22;
            const ang = Math.atan2(p.vy, p.vx);
            c.knockX = Math.cos(ang) * 165;
            c.knockY = Math.sin(ang) * 165;
            this.spawnFloatingText(c.x, c.y - c.radius - 10, `-${p.damage}`, '#fff0c4', 1.1);
            particles.spawnHitBurst(p.x, p.y, '#ffe4a8', 9);
            audio.playHit('stone');
            hit = true;
            break;
          }
        }
      } else {
        if (dist(p.x, p.y, player.x, player.y) < p.radius + player.radius) {
          this.damagePlayer(player, p.damage, p.x, p.y, particles, audio);
          player.warmth = Math.max(0, player.warmth - (p.warmthDrain ?? 10));
          this.spawnFloatingText(player.x, player.y - 54, `-${p.warmthDrain} WARMTH`, '#7be8ff', 0.95);
          hit = true;
        } else {
          // Palisades & Braziers intercept Chill-Spores!
          for (const s of buildings.structures) {
            if (!s.blocks || s.hp <= 0) continue;
            if (dist(p.x, p.y, s.x, s.y) < p.radius + s.radius) {
              s.hp = Math.max(0, s.hp - 10);
              s.hitFlash = 0.16;
              particles.spawnHitBurst(p.x, p.y, '#7be8ff', 6);
              hit = true;
              break;
            }
          }
        }
      }
      if (!hit) keptProj.push(p);
    }
    this.projectiles = keptProj;

    // Grounded magnetic pickups
    const keptPickups = [];
    for (const pk of this.pickups) {
      pk.life -= dt;
      if (pk.life <= 0) continue;
      pk.collectDelay = Math.max(0, pk.collectDelay - dt);
      pk.bobPhase += dt * 4.5;
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= Math.pow(0.015, dt);
      pk.vy *= Math.pow(0.015, dt);

      const d = dist(pk.x, pk.y, player.x, player.y);
      if (pk.collectDelay <= 0 && d < 115) {
        const pull = (1 - d / 115) * 440 + 130;
        const ang = Math.atan2(player.y - pk.y, player.x - pk.x);
        pk.x += Math.cos(ang) * pull * dt;
        pk.y += Math.sin(ang) * pull * dt;
      }

      if (pk.collectDelay <= 0 && d < 28) {
        inventory.add(pk.itemId, pk.qty);
        this.gatheredTotal += pk.qty;
        const spec = ITEMS[pk.itemId];
        this.spawnFloatingText(player.x, player.y - 34, `+${pk.qty} ${spec?.short ?? pk.itemId}`, '#f7dfa0', 0.95);
        audio.playPickup();
        continue;
      }
      keptPickups.push(pk);
    }
    this.pickups = keptPickups;

    // Floating combat & pickup texts
    for (const ft of this.floatingTexts) {
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }
}
