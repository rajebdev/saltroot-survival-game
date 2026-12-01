// Wildlife and nocturnal threats: distinct silhouettes, steering AI, telegraphed lunges & siege attacks.

import { BIOMES, CREATURE_ARCHETYPES, STRUCTURES } from './config.js';
import { clamp, dist, range } from './rng.js';

export class CreatureManager {
  constructor() {
    this.creatures = [];
    this.nextId = 1;
    this.spawnTimer = 2;
  }

  clear() {
    this.creatures = [];
    this.nextId = 1;
  }

  spawn(typeId, x, y) {
    const spec = CREATURE_ARCHETYPES[typeId];
    if (!spec) return null;
    const creature = {
      id: `cr_${this.nextId++}`,
      type: typeId,
      name: spec.name,
      hostile: spec.hostile,
      nocturnal: spec.nocturnal,
      flying: Boolean(spec.flying),
      x,
      y,
      vx: 0,
      vy: 0,
      radius: spec.radius,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      facing: 0,
      animPhase: Math.random() * Math.PI * 2,
      state: 'wander', // wander | chase | telegraph | lunge | slam | flee
      stateTimer: 1.5 + Math.random() * 2,
      attackCooldown: 0.6 + Math.random() * 0.8,
      telegraphX: x,
      telegraphY: y,
      telegraphDir: 0,
      telegraphProgress: 0,
      hitFlash: 0,
      slowTimer: 0,
      knockX: 0,
      knockY: 0,
      wanderAngle: Math.random() * Math.PI * 2,
    };
    this.creatures.push(creature);
    return creature;
  }

  populateInitialWildlife(world, rng) {
    for (let i = 0; i < 6; i++) {
      const p = world.findRandomLandPoint(rng, 220, 720, BIOMES.MEADOW);
      this.spawn('drift_stag', p.x, p.y);
    }
    for (let i = 0; i < 7; i++) {
      const p = world.findRandomLandPoint(rng, 260, 820, BIOMES.SAND);
      this.spawn('tide_crab', p.x, p.y);
    }
  }

  update(dt, world, player, timeWeather, buildings, combat, particles, audio, rng) {
    const isDangerous = timeWeather.isNightOrDusk();
    const isDeepNight = timeWeather.isDeepNight();

    // Maintain wildlife & nocturnal wave pressure
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = isDeepNight ? 5.2 : isDangerous ? 7.0 : 9.5;
      const hostileCount = this.creatures.filter((c) => c.hostile).length;
      const wildlifeCount = this.creatures.filter((c) => !c.hostile).length;

      if (wildlifeCount < 10 && !isDeepNight) {
        const type = rng() < 0.5 ? 'drift_stag' : 'tide_crab';
        const pt = world.findRandomLandPoint(rng, 320, 860, type === 'tide_crab' ? BIOMES.SAND : BIOMES.MEADOW);
        this.spawn(type, pt.x, pt.y);
      }

      const maxHostiles = isDeepNight ? 5 + Math.min(4, timeWeather.day) : isDangerous ? 3 : 0;
      if (hostileCount < maxHostiles) {
        // Spawn from shoreline/mist just outside immediate view so player sees warning chevrons first!
        const angle = rng() * Math.PI * 2;
        const spawnDist = range(rng, 520, 680);
        const sx = clamp(player.x + Math.cos(angle) * spawnDist, 120, world.width - 120);
        const sy = clamp(player.y + Math.sin(angle) * spawnDist, 120, world.height - 120);
        if (world.isWalkable(sx, sy)) {
          const r = rng();
          let enemyType = 'tide_stalker';
          if (isDeepNight && r > 0.68) enemyType = 'barnacle_hulk';
          else if (r > 0.44) enemyType = 'salt_moth';
          this.spawn(enemyType, sx, sy);
        }
      }
    }

    const alive = [];
    for (const c of this.creatures) {
      if (c.hp <= 0) {
        combat.onCreatureKilled(c, particles, audio, rng);
        continue;
      }

      const spec = CREATURE_ARCHETYPES[c.type];
      c.animPhase += dt * (c.state === 'chase' || c.state === 'lunge' ? 11 : 5.5);
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
      if (c.slowTimer > 0) c.slowTimer = Math.max(0, c.slowTimer - dt);
      if (c.attackCooldown > 0) c.attackCooldown = Math.max(0, c.attackCooldown - dt);

      // Apply knockback smoothly
      if (Math.hypot(c.knockX, c.knockY) > 4) {
        world.resolveMovement(c, c.knockX * dt, c.knockY * dt, buildings.structures);
        c.knockX *= Math.pow(0.002, dt);
        c.knockY *= Math.pow(0.002, dt);
      }

      // Ward cairn chilling aura slows hostiles
      let speedMult = c.slowTimer > 0 ? 0.48 : 1.0;
      if (c.hostile && buildings.isNearWardCairn(c.x, c.y)) {
        speedMult *= 0.65;
      }

      // Nocturnal monsters retreat into the sea mist at full daylight
      if (c.nocturnal && !isDangerous && timeWeather.timeOfDay > 0.14 && timeWeather.timeOfDay < 0.56) {
        const outAngle = Math.atan2(c.y - world.centerY, c.x - world.centerX);
        c.facing = outAngle;
        world.resolveMovement(c, Math.cos(outAngle) * spec.speed * dt, Math.sin(outAngle) * spec.speed * dt, buildings.structures);
        c.hp -= 12 * dt;
        alive.push(c);
        continue;
      }

      const dPlayer = dist(c.x, c.y, player.x, player.y);

      if (!c.hostile) {
        this.updateWildlife(c, spec, dt, dPlayer, player, world, buildings, combat, particles, audio, rng);
      } else {
        this.updateHostile(c, spec, dt, dPlayer, speedMult, player, world, buildings, combat, particles, audio);
      }

      alive.push(c);
    }

    this.creatures = alive;
  }

  updateWildlife(c, spec, dt, dPlayer, player, world, buildings, combat, particles, audio, rng) {
    if (c.type === 'drift_stag') {
      if (dPlayer < spec.fleeRange) {
        c.state = 'flee';
        const away = Math.atan2(c.y - player.y, c.x - player.x);
        c.facing = away;
        world.resolveMovement(c, Math.cos(away) * spec.speed * dt, Math.sin(away) * spec.speed * dt, buildings.structures);
      } else {
        c.state = 'wander';
        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          c.wanderAngle += range(rng, -1.5, 1.5);
          c.stateTimer = range(rng, 2.2, 4.5);
        }
        c.facing = c.wanderAngle;
        world.resolveMovement(
          c,
          Math.cos(c.wanderAngle) * spec.wanderSpeed * 0.65 * dt,
          Math.sin(c.wanderAngle) * spec.wanderSpeed * 0.65 * dt,
          buildings.structures
        );
      }
      return;
    }

    // Tide-Crab: scuttles near beaches, pinches if provoked
    if (c.hitFlash > 0 || (dPlayer < spec.aggroRange && c.hp < c.maxHp)) {
      const toP = Math.atan2(player.y - c.y, player.x - c.x);
      c.facing = toP;
      if (dPlayer > c.radius + player.radius + 6) {
        world.resolveMovement(c, Math.cos(toP) * spec.speed * dt, Math.sin(toP) * spec.speed * dt, buildings.structures);
      } else if (c.attackCooldown <= 0) {
        c.attackCooldown = 1.4;
        combat.damagePlayer(player, spec.damage, c.x, c.y, particles, audio);
      }
    } else {
      c.stateTimer -= dt;
      if (c.stateTimer <= 0) {
        c.wanderAngle = rng() * Math.PI * 2;
        c.stateTimer = range(rng, 1.5, 3.5);
      }
      c.facing = c.wanderAngle;
      world.resolveMovement(
        c,
        Math.cos(c.wanderAngle) * spec.wanderSpeed * dt,
        Math.sin(c.wanderAngle) * spec.wanderSpeed * dt,
        buildings.structures
      );
    }
  }

  updateHostile(c, spec, dt, dPlayer, speedMult, player, world, buildings, combat, particles, audio) {
    // Target selection: Hulks prioritize barricades/hearth in their path; Stalkers & Moths hunt player
    let targetX = player.x;
    let targetY = player.y;
    let targetStruct = null;

    if (c.type === 'barnacle_hulk') {
      let closestStructDist = dPlayer * 0.85;
      for (const s of buildings.structures) {
        if (!s.blocks || s.hp <= 0) continue;
        const ds = dist(c.x, c.y, s.x, s.y);
        if (ds < closestStructDist) {
          closestStructDist = ds;
          targetStruct = s;
          targetX = s.x;
          targetY = s.y;
        }
      }
    }

    const dTarget = dist(c.x, c.y, targetX, targetY);
    const toTarget = Math.atan2(targetY - c.y, targetX - c.x);

    // Handle active telegraph / attack states
    if (c.state === 'telegraph') {
      c.stateTimer -= dt;
      c.telegraphProgress = clamp(1 - c.stateTimer / spec.telegraphDuration, 0, 1);
      if (c.stateTimer <= 0) {
        if (c.type === 'tide_stalker') {
          c.state = 'lunge';
          c.stateTimer = spec.lungeDuration;
          audio.playCreatureAttack('lunge');
        } else if (c.type === 'barnacle_hulk') {
          // Shockwave slam impact
          c.state = 'chase';
          c.attackCooldown = spec.cooldown;
          audio.playCreatureAttack('slam');
          particles.spawnRing(c.telegraphX, c.telegraphY, 82, '#ffae63');
          particles.spawnHitBurst(c.telegraphX, c.telegraphY, '#d99e62', 14);
          combat.addCameraShake(9);
          if (dist(player.x, player.y, c.telegraphX, c.telegraphY) < 82) {
            combat.damagePlayer(player, spec.damage, c.x, c.y, particles, audio);
          }
          for (const s of buildings.structures) {
            if (s.hp <= 0) continue;
            if (dist(s.x, s.y, c.telegraphX, c.telegraphY) < 82 + s.radius) {
              s.hp = Math.max(0, s.hp - spec.structureDamage);
              s.hitFlash = 0.25;
              combat.spawnFloatingText(s.x, s.y - 26, `-${spec.structureDamage}`, '#ff7e66');
            }
          }
        } else if (c.type === 'salt_moth') {
          // Fire spectral chill-spore orb toward player
          c.state = 'chase';
          c.attackCooldown = spec.cooldown;
          audio.playCreatureAttack('spore');
          combat.spawnEnemySpore(c.x, c.y, toTarget, spec.damage, spec.warmthDrain);
        }
      }
      return;
    }

    if (c.state === 'lunge') {
      c.stateTimer -= dt;
      const lx = Math.cos(c.telegraphDir) * spec.lungeSpeed * speedMult * dt;
      const ly = Math.sin(c.telegraphDir) * spec.lungeSpeed * speedMult * dt;
      world.resolveMovement(c, lx, ly, buildings.structures);
      if (dist(c.x, c.y, player.x, player.y) < c.radius + player.radius + 8) {
        combat.damagePlayer(player, spec.damage, c.x, c.y, particles, audio);
        c.state = 'chase';
        c.attackCooldown = spec.cooldown;
        return;
      }
      // Also scratch palisades blocking the lunge
      for (const s of buildings.structures) {
        if (!s.blocks || s.hp <= 0) continue;
        if (dist(c.x, c.y, s.x, s.y) < c.radius + s.radius + 6) {
          s.hp = Math.max(0, s.hp - 14);
          s.hitFlash = 0.2;
          combat.spawnFloatingText(s.x, s.y - 22, '-14', '#ff8b70');
          c.state = 'chase';
          c.attackCooldown = spec.cooldown;
          return;
        }
      }
      if (c.stateTimer <= 0) {
        c.state = 'chase';
        c.attackCooldown = spec.cooldown;
      }
      return;
    }

    // Chase & enter telegraph when in range
    c.state = 'chase';
    c.facing = toTarget;

    if (dTarget <= spec.attackRange && c.attackCooldown <= 0) {
      c.state = 'telegraph';
      c.stateTimer = spec.telegraphDuration;
      c.telegraphProgress = 0;
      c.telegraphDir = toTarget;
      c.telegraphX = c.type === 'barnacle_hulk' ? c.x + Math.cos(toTarget) * 44 : targetX;
      c.telegraphY = c.type === 'barnacle_hulk' ? c.y + Math.sin(toTarget) * 44 : targetY;
      return;
    }

    // Salt-Moth hovers at medium range and orbits gently
    if (c.type === 'salt_moth' && dTarget < 190) {
      const orbitAngle = toTarget + Math.PI * 0.55;
      world.resolveMovement(
        c,
        Math.cos(orbitAngle) * spec.speed * 0.8 * speedMult * dt,
        Math.sin(orbitAngle) * spec.speed * 0.8 * speedMult * dt,
        buildings.structures
      );
      return;
    }

    // Move toward target
    const mx = Math.cos(toTarget) * spec.speed * speedMult * dt;
    const my = Math.sin(toTarget) * spec.speed * speedMult * dt;
    const prevX = c.x;
    const prevY = c.y;
    world.resolveMovement(c, mx, my, buildings.structures);

    // If blocked by a structure while chasing, attack that structure directly
    if (Math.hypot(c.x - prevX, c.y - prevY) < 0.25 && c.attackCooldown <= 0) {
      for (const s of buildings.structures) {
        if (!s.blocks || s.hp <= 0) continue;
        if (dist(c.x, c.y, s.x, s.y) < c.radius + s.radius + 18) {
          c.attackCooldown = 1.25;
          const dmg = c.type === 'barnacle_hulk' ? 30 : 12;
          s.hp = Math.max(0, s.hp - dmg);
          s.hitFlash = 0.22;
          combat.spawnFloatingText(s.x, s.y - 24, `-${dmg}`, '#ff8b70');
          particles.spawnHitBurst(s.x, s.y, '#c9975a', 6);
          break;
        }
      }
    }
  }
}
