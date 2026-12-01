// Base-building system: placement rules, Hearth fuel & stoking, traps, braziers, and ward auras.

import { STRUCTURES } from './config.js';
import { clamp, dist } from './rng.js';

export class BuildingManager {
  constructor() {
    this.structures = [];
    this.nextId = 1;
  }

  clear() {
    this.structures = [];
    this.nextId = 1;
  }

  canPlace(typeId, x, y, world, player, inventory, skipCost = false) {
    const spec = STRUCTURES[typeId];
    if (!spec) return { ok: false, reason: 'Unknown structure' };
    if (!skipCost && !inventory.has(spec.cost)) {
      return { ok: false, reason: 'Missing materials' };
    }
    if (!world.isDryLand(x, y)) {
      return { ok: false, reason: 'Must build on dry land' };
    }
    if (dist(x, y, player.x, player.y) > 250) {
      return { ok: false, reason: 'Too far to build' };
    }
    if (spec.blocks && dist(x, y, player.x, player.y) < spec.radius + player.radius + 6) {
      return { ok: false, reason: 'Too close to survivor' };
    }

    for (const s of this.structures) {
      if (s.hp <= 0) continue;
      if (dist(x, y, s.x, s.y) < s.radius + spec.radius + 4) {
        return { ok: false, reason: 'Blocked by structure' };
      }
    }
    for (const n of world.nodes) {
      if (n.depleted) continue;
      if (dist(x, y, n.x, n.y) < n.radius + spec.radius - 2) {
        return { ok: false, reason: 'Blocked by terrain' };
      }
    }
    return { ok: true, reason: '' };
  }

  place(typeId, x, y, world, player, inventory, skipCost = false) {
    const check = this.canPlace(typeId, x, y, world, player, inventory, skipCost);
    if (!check.ok) return null;
    const spec = STRUCTURES[typeId];
    if (!skipCost) inventory.spend(spec.cost);

    const structure = {
      id: `struct_${this.nextId++}`,
      type: typeId,
      x,
      y,
      radius: spec.radius,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      blocks: spec.blocks,
      fuel: spec.maxFuel ?? 0,
      maxFuel: spec.maxFuel ?? 0,
      hitFlash: 0,
      buildPop: 1,
      trapCooldown: 0,
      cureTimer: 26,
      pulsePhase: Math.random() * Math.PI * 2,
    };
    this.structures.push(structure);
    return structure;
  }

  getLightRadius(s, time) {
    const spec = STRUCTURES[s.type];
    if (!spec || !spec.lightRadius || s.hp <= 0) return 0;
    const flicker = 1 + Math.sin(time * 7.3 + s.pulsePhase) * 0.045 + Math.sin(time * 13.7 + s.pulsePhase) * 0.025;
    if (s.type === 'hearth') {
      if (s.fuel <= 0) return 0;
      const fuelRatio = clamp(s.fuel / s.maxFuel, 0.28, 1);
      return spec.lightRadius * (0.45 + 0.55 * fuelRatio) * flicker;
    }
    return spec.lightRadius * flicker;
  }

  getWarmthAt(x, y, time) {
    let warmthBonus = 0;
    for (const s of this.structures) {
      if (s.hp <= 0) continue;
      const spec = STRUCTURES[s.type];
      if (!spec.warmthRadius) continue;
      if (s.type === 'hearth' && s.fuel <= 0) continue;
      const scale = s.type === 'hearth' ? 0.5 + 0.5 * (s.fuel / s.maxFuel) : 1;
      const d = dist(x, y, s.x, s.y);
      const radius = spec.warmthRadius * scale;
      if (d < radius) {
        const strength = 1 - d / radius;
        warmthBonus += (s.type === 'hearth' ? 16 : 10) * (0.45 + 0.55 * strength);
      }
    }
    return warmthBonus;
  }

  isNearLitHearth(x, y, maxDist = 230) {
    for (const s of this.structures) {
      if (s.type === 'hearth' && s.hp > 0 && s.fuel > 0) {
        if (dist(x, y, s.x, s.y) <= maxDist) return true;
      }
    }
    return false;
  }

  isNearWardCairn(x, y) {
    for (const s of this.structures) {
      if (s.type === 'ward_cairn' && s.hp > 0) {
        if (dist(x, y, s.x, s.y) <= STRUCTURES.ward_cairn.auraRadius) return true;
      }
    }
    return false;
  }

  findInteractable(player) {
    let best = null;
    let bestDist = 92;
    for (const s of this.structures) {
      if (s.hp <= 0) continue;
      const d = dist(player.x, player.y, s.x, s.y);
      if (d < bestDist) {
        if (s.type === 'hearth' && s.fuel < s.maxFuel - 4) {
          best = { structure: s, action: 'stoke', label: 'Stoke Hearth (-2 Timber)' };
          bestDist = d;
        } else if (s.hp < s.maxHp) {
          best = { structure: s, action: 'repair', label: 'Repair (-1 Timber)' };
          bestDist = d;
        }
      }
    }
    return best;
  }

  interact(player, inventory, combat) {
    const target = this.findInteractable(player);
    if (!target) return false;
    const s = target.structure;
    if (target.action === 'stoke') {
      if (!inventory.spend(STRUCTURES.hearth.stokeCost)) {
        combat.spawnFloatingText(s.x, s.y - 36, 'Need 2 Timber!', '#ff8b70');
        return false;
      }
      s.fuel = clamp(s.fuel + 45, 0, s.maxFuel);
      s.hp = clamp(s.hp + 25, 0, s.maxHp);
      combat.spawnFloatingText(s.x, s.y - 40, 'HEARTH STOKED!', '#ffd479');
      return 'stoke';
    }
    if (target.action === 'repair') {
      if (!inventory.remove('timber', 1)) {
        combat.spawnFloatingText(s.x, s.y - 34, 'Need 1 Timber!', '#ff8b70');
        return false;
      }
      s.hp = clamp(s.hp + 65, 0, s.maxHp);
      combat.spawnFloatingText(s.x, s.y - 34, 'REPAIRED +65', '#9ee8a6');
      return 'repair';
    }
    return false;
  }

  update(dt, timeWeather, creatures, particles, combat, inventory) {
    const weather = timeWeather.getWeatherSpec();
    const burnRate = 0.65 * (weather.rainRate > 0 ? 1.45 : 1.0);

    for (const s of this.structures) {
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
      if (s.buildPop > 0) s.buildPop = Math.max(0, s.buildPop - dt * 3.5);
      if (s.trapCooldown > 0) s.trapCooldown = Math.max(0, s.trapCooldown - dt);

      if (s.hp <= 0) continue;

      if (s.type === 'hearth' && s.fuel > 0) {
        s.fuel = Math.max(0, s.fuel - burnRate * dt);
        if (Math.random() < dt * (7 + s.fuel * 0.08)) {
          particles.spawnEmber(s.x + (Math.random() - 0.5) * 20, s.y - 8);
        }
      }

      if (s.type === 'brazier') {
        if (Math.random() < dt * 6) {
          particles.spawnEmber(s.x + (Math.random() - 0.5) * 12, s.y - 18);
        }
        // Copper Brazier burns Salt-Moths that get too close
        for (const c of creatures) {
          if (c.hp <= 0 || c.type !== 'salt_moth') continue;
          if (dist(s.x, s.y, c.x, c.y) < 165) {
            c.hp -= 14 * dt;
            c.hitFlash = Math.max(c.hitFlash, 0.08);
            if (Math.random() < dt * 6) {
              particles.spawnSpark(c.x, c.y, '#ffb65c');
            }
          }
        }
      }

      if (s.type === 'cook_rack') {
        s.cureTimer -= dt;
        if (s.cureTimer <= 0) {
          s.cureTimer = 32;
          if (inventory.getCount('berry') >= 1) {
            combat.spawnPickup(s.x + (Math.random() - 0.5) * 24, s.y + 18, 'hearth_stew', 1);
            combat.spawnFloatingText(s.x, s.y - 34, 'CURED RATION!', '#f6d186');
          }
        }
      }

      if (s.type === 'spike_trap' && s.trapCooldown <= 0) {
        for (const c of creatures) {
          if (c.hp <= 0 || !c.hostile || c.flying) continue;
          if (dist(s.x, s.y, c.x, c.y) < s.radius + c.radius * 0.85) {
            c.hp -= STRUCTURES.spike_trap.damage;
            c.hitFlash = 0.22;
            c.slowTimer = 1.6;
            s.trapCooldown = 0.85;
            s.hp = Math.max(0, s.hp - 12);
            combat.spawnFloatingText(c.x, c.y - 28, `-${STRUCTURES.spike_trap.damage}`, '#ffd185');
            particles.spawnHitBurst(c.x, c.y, '#ff9c66', 7);
            break;
          }
        }
      }
    }

    // Remove destroyed structures cleanly
    this.structures = this.structures.filter((s) => s.hp > 0);
  }
}
