// Weather atmosphere, embers, fireflies, rain ripples, hit bursts, and shockwave rings.

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.rain = [];
    this.ripples = [];
    this.fireflies = [];
    this.initialized = false;
  }

  clear() {
    this.particles = [];
    this.rings = [];
    this.ripples = [];
  }

  spawnEmber(x, y) {
    this.particles.push({
      kind: 'ember',
      x,
      y,
      vx: (Math.random() - 0.5) * 26,
      vy: -28 - Math.random() * 44,
      size: 1.8 + Math.random() * 2.4,
      color: Math.random() < 0.5 ? '#ffbe55' : '#ff7b33',
      life: 0.7 + Math.random() * 0.9,
      maxLife: 1.6,
    });
  }

  spawnSpark(x, y, color = '#ffe3a8') {
    const a = Math.random() * Math.PI * 2;
    const sp = 35 + Math.random() * 75;
    this.particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      size: 2.2 + Math.random() * 1.8,
      color,
      life: 0.25 + Math.random() * 0.25,
      maxLife: 0.5,
    });
  }

  spawnHitBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 165;
      this.particles.push({
        kind: 'chip',
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 25,
        size: 2.6 + Math.random() * 3.2,
        color,
        life: 0.32 + Math.random() * 0.28,
        maxLife: 0.6,
      });
    }
  }

  spawnStepPuff(x, y, inWater = false) {
    if (inWater) {
      this.rings.push({ x, y, r: 4, maxR: 22, color: 'rgba(186, 240, 245, 0.7)', life: 0.42, maxLife: 0.42 });
      return;
    }
    for (let i = 0; i < 3; i++) {
      this.particles.push({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 10,
        y: y + 6,
        vx: (Math.random() - 0.5) * 24,
        vy: -8 - Math.random() * 16,
        size: 3 + Math.random() * 3,
        color: '#b8a98a',
        life: 0.34,
        maxLife: 0.34,
      });
    }
  }

  spawnRing(x, y, maxR, color) {
    this.rings.push({ x, y, r: 8, maxR, color, life: 0.38, maxLife: 0.38 });
  }

  update(dt, camera, viewW, viewH, timeWeather) {
    const weather = timeWeather.getWeatherSpec();

    // Update general particles
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'chip') {
        p.vy += 260 * dt;
        p.vx *= Math.pow(0.15, dt);
      } else if (p.kind === 'ember') {
        p.vx += (weather.windX * 0.35 + Math.sin(p.life * 9) * 18) * dt;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    // Update shockwave & water rings
    for (const r of this.rings) {
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.r = 8 + (r.maxR - 8) * (1 - Math.pow(1 - t, 2));
    }
    this.rings = this.rings.filter((r) => r.life > 0);

    // Rain streaks & puddle ripples in viewport space
    if (weather.rainRate > 0) {
      const targetDrops = Math.floor(weather.rainRate * 0.65);
      while (this.rain.length < targetDrops) {
        this.rain.push({
          x: Math.random() * (viewW + 240) - 80,
          y: Math.random() * viewH,
          len: 14 + Math.random() * 16,
          speed: 520 + Math.random() * 240,
        });
      }
      for (const d of this.rain) {
        d.x += weather.windX * 1.45 * dt;
        d.y += d.speed * dt;
        if (d.y > viewH + 20 || d.x < -120) {
          d.x = Math.random() * (viewW + 280) - 40;
          d.y = -20 - Math.random() * 80;
        }
      }
      if (Math.random() < dt * (weather.rainRate * 0.12)) {
        this.ripples.push({
          x: camera.x + (Math.random() - 0.5) * viewW * 0.92,
          y: camera.y + (Math.random() - 0.5) * viewH * 0.92,
          r: 2,
          maxR: 12 + Math.random() * 10,
          life: 0.45,
          maxLife: 0.45,
        });
      }
    } else if (this.rain.length > 0) {
      this.rain.length = Math.max(0, this.rain.length - Math.ceil(dt * 120));
    }

    for (const rp of this.ripples) {
      rp.life -= dt;
      rp.r = 2 + (rp.maxR - 2) * (1 - rp.life / rp.maxLife);
    }
    this.ripples = this.ripples.filter((rp) => rp.life > 0);

    // Fireflies / daylight pollen motes around camera
    const targetMotes = 28;
    while (this.fireflies.length < targetMotes) {
      this.fireflies.push({
        x: camera.x + (Math.random() - 0.5) * viewW * 1.2,
        y: camera.y + (Math.random() - 0.5) * viewH * 1.2,
        phase: Math.random() * Math.PI * 2,
        speed: 14 + Math.random() * 22,
      });
    }
    for (const f of this.fireflies) {
      f.phase += dt * 1.8;
      f.x += (Math.cos(f.phase) * f.speed + weather.windX * 0.2) * dt;
      f.y += Math.sin(f.phase * 1.3) * f.speed * 0.7 * dt;
      if (Math.abs(f.x - camera.x) > viewW * 0.72) f.x = camera.x + (Math.random() - 0.5) * viewW;
      if (Math.abs(f.y - camera.y) > viewH * 0.72) f.y = camera.y + (Math.random() - 0.5) * viewH;
    }
  }
}
