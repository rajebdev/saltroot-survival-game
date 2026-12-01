// Main Saltroot game simulation loop, survival vitals, building/crafting actions, and state machine.

import { SoundEngine } from './audio.js';
import { BuildingManager } from './building.js';
import { CombatSystem } from './combat.js';
import { BIOMES, ITEMS, STRUCTURES, STRUCTURE_ORDER } from './config.js';
import { CreatureManager } from './creatures.js';
import { HudRenderer } from './hud.js';
import { InputController } from './input.js';
import { Inventory } from './inventory.js';
import { ParticleSystem } from './particles.js';
import { WorldRenderer } from './renderer.js';
import { clamp, createRng } from './rng.js';
import { TimeWeatherSystem } from './timeWeather.js';
import { IslandWorld } from './world.js';

export class SaltrootGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.viewW = 1280;
    this.viewH = 800;

    this.rng = createRng(20261201);
    this.world = new IslandWorld(20261201);
    this.renderer = new WorldRenderer(this.world);
    this.hud = new HudRenderer();
    this.audio = new SoundEngine();
    this.inventory = new Inventory();
    this.buildings = new BuildingManager();
    this.creatures = new CreatureManager();
    this.combat = new CombatSystem();
    this.particles = new ParticleSystem();
    this.timeWeather = new TimeWeatherSystem();

    this.mode = 'title'; // title | playing | gameover
    this.paused = false;
    this.time = 0;
    this.buildMode = false;
    this.buildType = 'hearth';
    this.craftOpen = false;
    this.toast = '';
    this.toastTimer = 0;
    this.deathCause = '';
    this.stepTimer = 0;

    this.player = this.createPlayer();
    this.setupTitleBackdrop();

    this.input = new InputController(canvas, {
      onKeyDown: (code) => this.handleKeyDown(code),
      onPrimaryDown: (sx, sy) => this.handlePrimaryClick(sx, sy),
      onSecondaryDown: () => this.handleSecondaryClick(),
      onWheel: (delta) => this.inventory.cycleSlot(delta),
    });

    // Expose read/test hooks for local play-testing verification
    window.__saltroot = this;
  }

  createPlayer() {
    return {
      x: this.world.spawnPoint.x,
      y: this.world.spawnPoint.y + 34,
      vx: 0,
      vy: 0,
      radius: 15,
      speed: 205,
      hp: 100,
      maxHp: 100,
      hunger: 92,
      maxHunger: 100,
      warmth: 90,
      maxWarmth: 100,
      stamina: 100,
      maxStamina: 100,
      aimAngle: -0.4,
      attackCooldown: 0,
      swingAnim: 0,
      swingDir: 0,
      dodgeTimer: 0,
      dodgeCooldown: 0,
      dodgeDirX: 1,
      dodgeDirY: 0,
      invulnTimer: 0,
      hitFlash: 0,
      knockX: 0,
      knockY: 0,
    };
  }

  setupTitleBackdrop() {
    this.buildings.clear();
    this.creatures.clear();
    this.timeWeather.setState(1, 0.62, 'mist'); // Atmospheric dusk over the archipelago
    this.buildings.place('hearth', this.world.spawnPoint.x, this.world.spawnPoint.y - 16, this.world, this.player, this.inventory, true);
    this.creatures.populateInitialWildlife(this.world, this.rng);
    this.renderer.camera.x = this.player.x;
    this.renderer.camera.y = this.player.y - 10;
  }

  startNewGame() {
    this.audio.unlock();
    this.rng = createRng(20261201);
    this.world = new IslandWorld(20261201);
    this.renderer = new WorldRenderer(this.world);
    this.inventory = new Inventory();
    this.buildings.clear();
    this.creatures.clear();
    this.combat.clear();
    this.particles.clear();
    this.timeWeather = new TimeWeatherSystem();
    this.player = this.createPlayer();
    this.buildMode = false;
    this.buildType = 'hearth';
    this.craftOpen = false;
    this.deathCause = '';
    this.paused = false;
    this.mode = 'playing';

    // Start with a modest smoldering camp hearth so player immediately sees how fire & shelter work
    const starterHearth = this.buildings.place(
      'hearth',
      this.world.spawnPoint.x,
      this.world.spawnPoint.y - 24,
      this.world,
      this.player,
      this.inventory,
      true
    );
    if (starterHearth) starterHearth.fuel = 68;

    this.creatures.populateInitialWildlife(this.world, this.rng);
    this.renderer.updateCamera(0.016, this.player, this.input, this.viewW, this.viewH, true);
    this.showToast('DAY 1 · Gather Cedar, Flint & Sea-Figs before Dusk!');
  }

  showToast(text, duration = 4.2) {
    this.toast = text;
    this.toastTimer = duration;
  }

  resize(width, height) {
    this.viewW = Math.max(640, Math.round(width));
    this.viewH = Math.max(480, Math.round(height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  handleKeyDown(code) {
    this.audio.unlock();
    if (this.mode === 'title') {
      if (code === 'Enter' || code === 'Space') this.startNewGame();
      return;
    }
    if (this.mode === 'gameover') {
      if (code === 'KeyR' || code === 'Enter') this.startNewGame();
      return;
    }

    // Hotbar slots 1-7
    if (code.startsWith('Digit')) {
      const idx = Number(code.slice(5)) - 1;
      if (idx >= 0 && idx < 7) {
        if (this.buildMode && idx < STRUCTURE_ORDER.length) {
          this.buildType = STRUCTURE_ORDER[idx];
        } else {
          this.inventory.selectSlot(idx);
        }
      }
      return;
    }

    if (code === 'KeyB') {
      this.buildMode = !this.buildMode;
      if (this.buildMode) this.craftOpen = false;
    } else if (code === 'KeyC' || code === 'Tab') {
      this.craftOpen = !this.craftOpen;
      if (this.craftOpen) this.buildMode = false;
    } else if (code === 'Escape') {
      this.buildMode = false;
      this.craftOpen = false;
    } else if (code === 'KeyE') {
      const res = this.buildings.interact(this.player, this.inventory, this.combat);
      if (res === 'stoke') {
        this.audio.playBuild();
        this.particles.spawnHitBurst(this.player.x, this.player.y - 10, '#ffba52', 12);
      } else if (res === 'repair') {
        this.audio.playBuild();
      }
    } else if (code === 'KeyF') {
      const best = this.inventory.findBestConsumable(this.player);
      if (best) {
        this.combat.consumeItem(this.player, best, this.inventory, this.particles, this.audio);
      } else {
        this.showToast('No food or salve — forage Sea-Figs or brew Resin Salve!', 2.4);
      }
    } else if (code === 'Space') {
      this.triggerDodge();
    } else if (code === 'KeyM') {
      const muted = this.audio.toggleMute();
      this.showToast(muted ? 'Audio Muted' : 'Audio On', 1.8);
    } else if (code === 'KeyP') {
      this.paused = !this.paused;
      this.showToast(this.paused ? 'PAUSED — Press [P] to Resume' : 'RESUMED', 1.6);
    }
  }

  handlePrimaryClick(sx, sy) {
    this.audio.unlock();
    const hit = this.hud.hitTest(sx, sy);
    if (hit) {
      if (hit.type === 'start_game' || hit.type === 'restart_game') {
        this.startNewGame();
      } else if (hit.type === 'hotbar') {
        this.buildMode = false;
        this.inventory.selectSlot(hit.index);
      } else if (hit.type === 'toggle_craft') {
        this.craftOpen = !this.craftOpen;
        if (this.craftOpen) this.buildMode = false;
      } else if (hit.type === 'toggle_build') {
        this.buildMode = !this.buildMode;
        if (this.buildMode) this.craftOpen = false;
      } else if (hit.type === 'select_build') {
        this.buildType = hit.buildId;
      } else if (hit.type === 'craft') {
        const nearFire = this.buildings.isNearLitHearth(this.player.x, this.player.y, 240);
        const recipe = this.inventory.craft(hit.recipeId, nearFire);
        if (recipe) {
          this.audio.playCraft();
          const outSpec = ITEMS[recipe.output];
          this.combat.spawnFloatingText(this.player.x, this.player.y - 40, `CRAFTED ${outSpec.short.toUpperCase()}!`, '#ffe299', 1.05);
          this.particles.spawnRing(this.player.x, this.player.y, 38, '#ffe299');
        }
      }
      return;
    }

    if (this.mode !== 'playing') return;

    const worldPt = this.renderer.screenToWorld(sx, sy, this.viewW, this.viewH);
    if (this.buildMode) {
      const placed = this.buildings.place(this.buildType, worldPt.x, worldPt.y, this.world, this.player, this.inventory);
      if (placed) {
        this.audio.playBuild();
        this.particles.spawnHitBurst(worldPt.x, worldPt.y, '#e3be7d', 12);
        this.combat.spawnFloatingText(worldPt.x, worldPt.y - 32, `BUILT ${STRUCTURES[this.buildType].short.toUpperCase()}`, '#ffe099');
      } else {
        this.combat.spawnFloatingText(worldPt.x, worldPt.y - 22, 'Cannot build here', '#ff8b78', 0.9);
      }
      return;
    }

    const aim = Math.atan2(worldPt.y - this.player.y, worldPt.x - this.player.x);
    this.player.aimAngle = aim;
    this.combat.performPrimaryAction(
      this.player,
      aim,
      this.world,
      this.creatures.creatures,
      this.inventory,
      this.particles,
      this.audio,
      this.rng
    );
  }

  handleSecondaryClick() {
    if (this.mode !== 'playing') return;
    if (this.buildMode) {
      this.buildMode = false;
      return;
    }
    this.triggerDodge();
  }

  triggerDodge() {
    const p = this.player;
    if (p.dodgeTimer > 0 || p.dodgeCooldown > 0 || p.stamina < 22) return;
    const mv = this.input.getMoveVector();
    const dx = mv.x !== 0 || mv.y !== 0 ? mv.x : Math.cos(p.aimAngle);
    const dy = mv.x !== 0 || mv.y !== 0 ? mv.y : Math.sin(p.aimAngle);
    p.dodgeDirX = dx;
    p.dodgeDirY = dy;
    p.dodgeTimer = 0.22;
    p.dodgeCooldown = 0.72;
    p.invulnTimer = Math.max(p.invulnTimer, 0.28);
    p.stamina = Math.max(0, p.stamina - 22);
    this.audio.playDodge();
    this.particles.spawnStepPuff(p.x, p.y, false);
  }

  update(dt) {
    if (this.paused) return;
    this.time += dt;
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);

    if (this.mode === 'title') {
      // Gentle living world animation behind title overlay
      this.particles.update(dt, this.renderer.camera, this.viewW, this.viewH, this.timeWeather);
      this.buildings.update(dt, this.timeWeather, this.creatures.creatures, this.particles, this.combat, this.inventory);
      return;
    }

    if (this.mode === 'gameover') {
      this.particles.update(dt, this.renderer.camera, this.viewW, this.viewH, this.timeWeather);
      return;
    }

    // Brief hit-stop micro-freeze for crunchy melee impact
    if (this.combat.hitStopTimer > 0) {
      this.combat.hitStopTimer = Math.max(0, this.combat.hitStopTimer - dt);
      return;
    }

    const p = this.player;
    const worldMouse = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY, this.viewW, this.viewH);
    p.aimAngle = Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x);

    // Cooldowns
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.swingAnim > 0) p.swingAnim = Math.max(0, p.swingAnim - dt);
    if (p.dodgeCooldown > 0) p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

    // Hold LMB for smooth continuous chopping/swinging
    if (this.input.mouseDown && !this.buildMode && !this.hud.hitTest(this.input.mouseX, this.input.mouseY)) {
      this.combat.performPrimaryAction(
        p,
        p.aimAngle,
        this.world,
        this.creatures.creatures,
        this.inventory,
        this.particles,
        this.audio,
        this.rng
      );
    }

    // Player movement & dodge roll
    const biome = this.world.getBiomeAt(p.x, p.y);
    const inShallows = biome === BIOMES.SHALLOW_WATER;
    const terrainMult = inShallows ? 0.72 : 1.0;

    if (p.dodgeTimer > 0) {
      p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
      p.vx = p.dodgeDirX * 450;
      p.vy = p.dodgeDirY * 450;
    } else {
      const mv = this.input.getMoveVector();
      const tiredMult = p.hunger <= 0 ? 0.75 : 1.0;
      p.vx = mv.x * p.speed * terrainMult * tiredMult;
      p.vy = mv.y * p.speed * terrainMult * tiredMult;
    }

    // Apply knockback + movement
    this.world.resolveMovement(p, (p.vx + p.knockX) * dt, (p.vy + p.knockY) * dt, this.buildings.structures);
    p.knockX *= Math.pow(0.001, dt);
    p.knockY *= Math.pow(0.001, dt);

    // Footstep ripples/dust
    if (Math.hypot(p.vx, p.vy) > 30) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = inShallows ? 0.24 : 0.34;
        this.particles.spawnStepPuff(p.x, p.y + 8, inShallows);
      }
    }

    // Survival vitals: Hunger, Warmth, Stamina, Health regen/drain
    const activeDrain = Math.hypot(p.vx, p.vy) > 20 ? 0.72 : 0.42;
    p.hunger = clamp(p.hunger - activeDrain * dt, 0, p.maxHunger);

    const coldDrain = this.timeWeather.getColdDrainRate() * (inShallows ? 1.5 : 1.0);
    const hearthWarmth = this.buildings.getWarmthAt(p.x, p.y, this.time);
    const torchWarmth = this.inventory.getSelectedItem()?.id === 'resin_torch' ? 7.5 : 0;
    const netWarmth = hearthWarmth + torchWarmth - coldDrain;
    p.warmth = clamp(p.warmth + netWarmth * dt, 0, p.maxWarmth);

    // Stamina regen (boosted by Ward Cairn and full belly)
    const wardBoost = this.buildings.isNearWardCairn(p.x, p.y) ? 1.6 : 1.0;
    const stamRate = (p.hunger > 25 ? 24 : 11) * wardBoost;
    p.stamina = clamp(p.stamina + stamRate * dt, 0, p.maxStamina);

    // Health changes: freezing or starving drains HP; warm & well-fed slowly mends HP
    if (p.warmth <= 0) {
      p.hp = Math.max(0, p.hp - 4.2 * dt);
      if (p.hp <= 0) this.triggerGameOver('Frozen in the coastal squall.');
    } else if (p.hunger <= 0) {
      p.hp = Math.max(0, p.hp - 3.2 * dt);
      if (p.hp <= 0) this.triggerGameOver('Succumbed to starvation on the archipelago.');
    } else if (p.hunger > 65 && p.warmth > 55 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 1.8 * dt);
    }

    if (p.hp <= 0 && this.mode === 'playing') {
      this.triggerGameOver('Overwhelmed by the island’s nocturnal beasts.');
    }

    // Update all subsystems
    this.timeWeather.update(
      dt,
      this.rng,
      (phase, day) => {
        if (phase.id === 'dusk') {
          this.showToast(`DAY ${day} · DUSK FALLS — Stoke the Hearth & brace for threats!`, 5);
        } else if (phase.id === 'night') {
          this.showToast(`NIGHT ${day} · Tide-Stalkers & Salt-Moths emerge from the sea mist!`, 5);
        } else if (phase.id === 'dawn') {
          this.showToast(`DAWN OF DAY ${day} · The storm breaks — forage and rebuild!`, 4.5);
        }
      },
      () => this.audio.playThunder()
    );

    this.world.updateNodes(dt);
    this.buildings.update(dt, this.timeWeather, this.creatures.creatures, this.particles, this.combat, this.inventory);
    this.creatures.update(dt, this.world, p, this.timeWeather, this.buildings, this.combat, this.particles, this.audio, this.rng);
    this.combat.update(dt, p, this.creatures.creatures, this.buildings, this.inventory, this.particles, this.audio);
    this.renderer.updateCamera(dt, p, this.input, this.viewW, this.viewH);
    this.particles.update(dt, this.renderer.camera, this.viewW, this.viewH, this.timeWeather);
  }

  triggerGameOver(cause) {
    this.mode = 'gameover';
    this.deathCause = cause;
    this.buildMode = false;
    this.craftOpen = false;
  }

  render() {
    const mouseWorld = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY, this.viewW, this.viewH);
    const state = {
      mode: this.mode,
      world: this.world,
      player: this.player,
      inventory: this.inventory,
      buildings: this.buildings,
      creatures: this.creatures,
      combat: this.combat,
      particles: this.particles,
      timeWeather: this.timeWeather,
      buildMode: this.buildMode,
      buildType: this.buildType,
      craftOpen: this.craftOpen,
      toast: this.toast,
      toastTimer: this.toastTimer,
      deathCause: this.deathCause,
      mouseWorld,
      time: this.time,
      terrainCanvas: this.renderer.terrainCanvas,
    };

    this.renderer.render(this.ctx, this.viewW, this.viewH, state);
    this.hud.render(this.ctx, this.viewW, this.viewH, state);
  }
}
