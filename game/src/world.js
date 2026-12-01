// Procedural tidal archipelago generator, resource nodes, and collision queries.

import { BIOMES, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { clamp, createRng, dist, fbm2D, intRange, range } from './rng.js';

export const RESOURCE_TYPES = {
  cedar: {
    id: 'cedar',
    label: 'Coastal Cedar',
    radius: 22,
    maxHp: 56,
    drops: [
      { item: 'timber', min: 3, max: 4 },
      { item: 'resin', min: 1, max: 2 },
    ],
    regrowSec: 110,
  },
  basalt: {
    id: 'basalt',
    label: 'Basalt Outcrop',
    radius: 25,
    maxHp: 68,
    drops: [
      { item: 'stone', min: 3, max: 4 },
      { item: 'copper', min: 0, max: 1 },
    ],
    regrowSec: 150,
  },
  copper_vein: {
    id: 'copper_vein',
    label: 'Copper Vein',
    radius: 24,
    maxHp: 78,
    drops: [
      { item: 'copper', min: 2, max: 3 },
      { item: 'stone', min: 2, max: 3 },
    ],
    regrowSec: 170,
  },
  sea_fig: {
    id: 'sea_fig',
    label: 'Sea-Fig Shrub',
    radius: 17,
    maxHp: 24,
    drops: [
      { item: 'berry', min: 2, max: 4 },
      { item: 'herb', min: 0, max: 1 },
    ],
    regrowSec: 70,
  },
  salt_herb: {
    id: 'salt_herb',
    label: 'Salt-Herb Cluster',
    radius: 13,
    maxHp: 16,
    drops: [{ item: 'herb', min: 2, max: 3 }],
    regrowSec: 80,
  },
  wreck_crate: {
    id: 'wreck_crate',
    label: 'Driftwood Crate',
    radius: 18,
    maxHp: 32,
    drops: [
      { item: 'timber', min: 2, max: 3 },
      { item: 'copper', min: 1, max: 1 },
      { item: 'resin', min: 1, max: 1 },
    ],
    regrowSec: 220,
  },
};

export class IslandWorld {
  constructor(seed = 20261201) {
    this.seed = seed;
    this.width = WORLD_WIDTH;
    this.height = WORLD_HEIGHT;
    this.centerX = WORLD_WIDTH * 0.5;
    this.centerY = WORLD_HEIGHT * 0.5;
    this.nodes = [];
    this.decor = [];
    this.tidePools = [];
    this.spawnPoint = { x: this.centerX + 36, y: this.centerY + 42 };
    this.generate();
  }

  sampleElevation(x, y) {
    const nx = (x - this.centerX) / (this.width * 0.45);
    const ny = (y - this.centerY) / (this.height * 0.45);
    const radial = Math.hypot(nx, ny);

    // Organic archipelago cove shaping
    const angle = Math.atan2(ny, nx);
    const coveWarp =
      0.11 * Math.sin(angle * 3 + 0.6) +
      0.07 * Math.cos(angle * 5 - 1.1) +
      0.05 * Math.sin(angle * 2 + 2.2);

    const n = fbm2D(x * 0.0024, y * 0.0024, this.seed, 4);
    const detail = fbm2D(x * 0.0075, y * 0.0075, this.seed + 313, 3);
    const base = 1.04 - radial + coveWarp + (n - 0.5) * 0.48 + (detail - 0.5) * 0.14;
    return clamp(base, 0, 1);
  }

  sampleMoisture(x, y) {
    return fbm2D(x * 0.0031 + 11.4, y * 0.0031 - 5.2, this.seed + 919, 3);
  }

  getBiomeAt(x, y) {
    const e = this.sampleElevation(x, y);
    if (e < 0.24) return BIOMES.DEEP_WATER;
    if (e < 0.34) return BIOMES.SHALLOW_WATER;
    if (e < 0.43) return BIOMES.SAND;

    // Keep the central camp basin a lush sunlit mossy meadow, with Basalt Highlands to the NE/NW ridge
    const dx = x - this.centerX;
    const dy = y - this.centerY;
    const campDist = Math.hypot(dx, dy);
    if (campDist < 230) return BIOMES.MEADOW;

    const ridgeNoise = fbm2D(x * 0.0028 + 3.2, y * 0.0028 - 2.1, this.seed + 421, 3);
    if ((dy < -140 && e > 0.57 && ridgeNoise > 0.46) || (e > 0.77 && ridgeNoise > 0.52)) {
      return BIOMES.BASALT_RIDGE;
    }

    const m = this.sampleMoisture(x, y);
    if (e > 0.5 && m > 0.45) return BIOMES.CEDAR_GROVE;
    return BIOMES.MEADOW;
  }

  isWalkable(x, y, margin = 12) {
    if (x < margin || y < margin || x > this.width - margin || y > this.height - margin) {
      return false;
    }
    const e = this.sampleElevation(x, y);
    return e >= 0.305; // Can wade ankle-deep into shoreline shallows, blocked by deep sea
  }

  isDryLand(x, y) {
    return this.sampleElevation(x, y) >= 0.36;
  }

  generate() {
    const rng = createRng(this.seed);
    this.nodes = [];
    this.decor = [];
    this.tidePools = [];

    // Locate a flat mossy clearing near center for the survivor camp
    this.spawnPoint = { x: this.centerX + 20, y: this.centerY + 45 };

    // Add reflective tide pools along sandy coves
    for (let i = 0; i < 24; i++) {
      const x = range(rng, 220, this.width - 220);
      const y = range(rng, 220, this.height - 220);
      const b = this.getBiomeAt(x, y);
      if (b === BIOMES.SAND && dist(x, y, this.spawnPoint.x, this.spawnPoint.y) > 220) {
        this.tidePools.push({
          x,
          y,
          rx: range(rng, 28, 56),
          ry: range(rng, 18, 34),
          rot: range(rng, -0.5, 0.5),
        });
      }
    }

    // Place atmospheric non-blocking ground details (wildflowers, ferns, pebbles, shells, flagstones)
    for (let i = 0; i < 480; i++) {
      const x = range(rng, 120, this.width - 120);
      const y = range(rng, 120, this.height - 120);
      const biome = this.getBiomeAt(x, y);
      if (biome === BIOMES.DEEP_WATER || biome === BIOMES.SHALLOW_WATER) continue;

      let kind = 'tuft';
      if (biome === BIOMES.SAND) {
        kind = rng() < 0.45 ? 'shell' : rng() < 0.78 ? 'pebble' : 'drift_twig';
      } else if (biome === BIOMES.BASALT_RIDGE) {
        kind = rng() < 0.65 ? 'slate' : 'lichen';
      } else if (biome === BIOMES.CEDAR_GROVE) {
        kind = rng() < 0.55 ? 'fern' : rng() < 0.85 ? 'mushroom' : 'tuft';
      } else {
        kind = rng() < 0.42 ? 'flower' : rng() < 0.75 ? 'tuft' : 'pebble';
      }

      this.decor.push({
        x,
        y,
        kind,
        scale: range(rng, 0.75, 1.35),
        hue: intRange(rng, 0, 3),
        swayOffset: range(rng, 0, Math.PI * 2),
      });
    }

    const placeNode = (typeId, x, y, scaleMod = 1) => {
      const spec = RESOURCE_TYPES[typeId];
      const radius = spec.radius * scaleMod;
      // Keep immediate camp clearing open for building
      if (dist(x, y, this.spawnPoint.x, this.spawnPoint.y) < 128) return false;
      for (const n of this.nodes) {
        if (dist(x, y, n.x, n.y) < n.radius + radius + 20) return false;
      }
      this.nodes.push({
        id: `node_${this.nodes.length + 1}`,
        type: typeId,
        x,
        y,
        radius,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        scale: scaleMod,
        variant: intRange(rng, 0, 2),
        swayPhase: range(rng, 0, Math.PI * 2),
        hitFlash: 0,
        shakeTime: 0,
        shakeDirX: 0,
        shakeDirY: 0,
        depleted: false,
        regrowTimer: 0,
      });
      return true;
    };

    // Guarantee rich starter resources near camp edge so first 30 seconds feel awesome
    const guaranteedRing = [
      { type: 'cedar', angle: -2.4, d: 180 },
      { type: 'cedar', angle: -1.65, d: 195 },
      { type: 'cedar', angle: -0.7, d: 215 },
      { type: 'sea_fig', angle: 0.45, d: 165 },
      { type: 'sea_fig', angle: 2.35, d: 185 },
      { type: 'basalt', angle: 1.4, d: 205 },
      { type: 'copper_vein', angle: -0.1, d: 245 },
      { type: 'salt_herb', angle: 2.85, d: 155 },
      { type: 'wreck_crate', angle: 0.95, d: 240 },
    ];
    for (const g of guaranteedRing) {
      const gx = this.spawnPoint.x + Math.cos(g.angle) * g.d;
      const gy = this.spawnPoint.y + Math.sin(g.angle) * g.d;
      if (this.isDryLand(gx, gy)) {
        placeNode(g.type, gx, gy, range(rng, 0.94, 1.12));
      }
    }

    // Populate the island naturally by biome
    for (let attempt = 0; attempt < 950; attempt++) {
      const x = range(rng, 140, this.width - 140);
      const y = range(rng, 140, this.height - 140);
      const biome = this.getBiomeAt(x, y);
      if (biome === BIOMES.DEEP_WATER || biome === BIOMES.SHALLOW_WATER) continue;

      const r = rng();
      if (biome === BIOMES.CEDAR_GROVE) {
        if (r < 0.72) placeNode('cedar', x, y, range(rng, 0.88, 1.24));
        else if (r < 0.88) placeNode('sea_fig', x, y, range(rng, 0.9, 1.15));
        else placeNode('salt_herb', x, y, range(rng, 0.9, 1.1));
      } else if (biome === BIOMES.BASALT_RIDGE) {
        if (r < 0.46) placeNode('basalt', x, y, range(rng, 0.9, 1.22));
        else if (r < 0.8) placeNode('copper_vein', x, y, range(rng, 0.92, 1.18));
        else placeNode('salt_herb', x, y, range(rng, 0.9, 1.1));
      } else if (biome === BIOMES.SAND) {
        if (r < 0.32) placeNode('wreck_crate', x, y, range(rng, 0.92, 1.1));
        else if (r < 0.56) placeNode('basalt', x, y, range(rng, 0.82, 1.04));
        else if (r < 0.8) placeNode('salt_herb', x, y, range(rng, 0.88, 1.12));
      } else {
        // Meadow
        if (r < 0.36) placeNode('cedar', x, y, range(rng, 0.86, 1.15));
        else if (r < 0.64) placeNode('sea_fig', x, y, range(rng, 0.9, 1.18));
        else if (r < 0.82) placeNode('basalt', x, y, range(rng, 0.88, 1.12));
        else if (r < 0.94) placeNode('salt_herb', x, y, range(rng, 0.9, 1.15));
        else placeNode('copper_vein', x, y, range(rng, 0.92, 1.1));
      }
    }
  }

  updateNodes(dt) {
    for (const node of this.nodes) {
      if (node.hitFlash > 0) node.hitFlash = Math.max(0, node.hitFlash - dt);
      if (node.shakeTime > 0) node.shakeTime = Math.max(0, node.shakeTime - dt);
      if (node.depleted) {
        node.regrowTimer -= dt;
        if (node.regrowTimer <= 0) {
          node.depleted = false;
          node.hp = node.maxHp;
        }
      }
    }
  }

  resolveMovement(entity, dx, dy, structures = []) {
    const stepX = entity.x + dx;
    const stepY = entity.y + dy;

    if (this.canStandAt(stepX, entity.y, entity.radius, structures, entity.flying)) {
      entity.x = stepX;
    }
    if (this.canStandAt(entity.x, stepY, entity.radius, structures, entity.flying)) {
      entity.y = stepY;
    }

    entity.x = clamp(entity.x, 40, this.width - 40);
    entity.y = clamp(entity.y, 40, this.height - 40);
  }

  canStandAt(x, y, radius, structures, flying = false) {
    if (!flying && !this.isWalkable(x, y, 20)) return false;

    if (!flying) {
      for (const n of this.nodes) {
        if (n.depleted) continue;
        // Herbs & sea-figs have tiny trunk collisions
        const solidR = n.type === 'salt_herb' ? 0 : n.type === 'sea_fig' ? n.radius * 0.45 : n.radius * 0.72;
        if (solidR <= 0) continue;
        const minDist = radius + solidR;
        const ddx = x - n.x;
        const ddy = y - n.y;
        if (ddx * ddx + ddy * ddy < minDist * minDist) return false;
      }

      for (const s of structures) {
        if (!s.blocks || s.hp <= 0) continue;
        const minDist = radius + s.radius * 0.78;
        const ddx = x - s.x;
        const ddy = y - s.y;
        if (ddx * ddx + ddy * ddy < minDist * minDist) return false;
      }
    }
    return true;
  }

  findRandomLandPoint(rng, minDistFromCenter = 240, maxDistFromCenter = 860, preferBiome = null) {
    for (let i = 0; i < 80; i++) {
      const a = rng() * Math.PI * 2;
      const d = range(rng, minDistFromCenter, maxDistFromCenter);
      const x = clamp(this.spawnPoint.x + Math.cos(a) * d, 120, this.width - 120);
      const y = clamp(this.spawnPoint.y + Math.sin(a) * d, 120, this.height - 120);
      const b = this.getBiomeAt(x, y);
      if (b === BIOMES.DEEP_WATER || b === BIOMES.SHALLOW_WATER) continue;
      if (preferBiome && b !== preferBiome) continue;
      return { x, y };
    }
    return { x: this.spawnPoint.x + 260, y: this.spawnPoint.y - 120 };
  }
}
