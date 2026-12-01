// Day-night cycle, sky/lighting atmosphere curves, and dynamic coastal weather.

import { DAY_LENGTH_SECONDS, WEATHER_MODES } from './config.js';
import { clamp, lerp } from './rng.js';

export class TimeWeatherSystem {
  constructor() {
    this.day = 1;
    // Normalized time of day in [0, 1):
    // 0.00 - 0.16: Dawn, 0.16 - 0.56: Day, 0.56 - 0.72: Dusk, 0.72 - 1.00: Deep Night
    this.timeOfDay = 0.22; // Start in crisp morning light
    this.elapsed = 0;
    this.weather = 'clear';
    this.weatherTimer = 42;
    this.lightningFlash = 0;
    this.nextLightning = 6;
    this.lastPhase = this.getPhase().id;
  }

  setState(day, timeOfDay, weatherId) {
    this.day = day;
    this.timeOfDay = ((timeOfDay % 1) + 1) % 1;
    if (WEATHER_MODES[weatherId]) {
      this.weather = weatherId;
    }
    this.lastPhase = this.getPhase().id;
  }

  getWeatherSpec() {
    return WEATHER_MODES[this.weather] ?? WEATHER_MODES.clear;
  }

  getPhase() {
    const t = this.timeOfDay;
    if (t < 0.16) return { id: 'dawn', label: 'DAWN', hostile: false };
    if (t < 0.56) return { id: 'day', label: 'DAY', hostile: false };
    if (t < 0.72) return { id: 'dusk', label: 'DUSK', hostile: true };
    return { id: 'night', label: 'NIGHT', hostile: true };
  }

  isNightOrDusk() {
    return this.timeOfDay >= 0.58 || this.timeOfDay < 0.08;
  }

  isDeepNight() {
    return this.timeOfDay >= 0.71 || this.timeOfDay < 0.05;
  }

  // Returns darkness alpha in [0, 0.84] for the composited dynamic lightmap
  getDarknessAlpha() {
    const t = this.timeOfDay;
    let base = 0;
    if (t < 0.06) {
      base = lerp(0.8, 0.45, t / 0.06);
    } else if (t < 0.17) {
      base = lerp(0.45, 0.0, (t - 0.06) / 0.11);
    } else if (t < 0.54) {
      base = 0.0;
    } else if (t < 0.72) {
      base = lerp(0.0, 0.62, (t - 0.54) / 0.18);
    } else if (t < 0.82) {
      base = lerp(0.62, 0.83, (t - 0.72) / 0.1);
    } else {
      base = 0.83;
    }
    const weatherBoost = this.weather === 'storm' ? 0.12 : this.weather === 'squall' ? 0.07 : this.weather === 'mist' ? 0.04 : 0;
    const flashCut = this.lightningFlash * 0.55;
    return clamp(base + weatherBoost - flashCut, 0, 0.88);
  }

  // Atmospheric color tint for the darkness/sky wash
  getAmbientTint() {
    const t = this.timeOfDay;
    if (t < 0.16) {
      // Cool rose-amber dawn
      return { r: 28, g: 24, b: 44, warmGlow: 0.22 };
    }
    if (t < 0.54) {
      // Bright golden-teal daylight
      return { r: 18, g: 36, b: 46, warmGlow: 0.0 };
    }
    if (t < 0.72) {
      // Burnished copper-indigo dusk
      return { r: 26, g: 18, b: 42, warmGlow: 0.28 };
    }
    // Deep pelagic night
    return { r: 7, g: 13, b: 28, warmGlow: 0.04 };
  }

  // Ambient cold drain per second (higher at night and during storms)
  getColdDrainRate() {
    const t = this.timeOfDay;
    let base = 0.35;
    if (t >= 0.7 || t < 0.06) base = 2.6;
    else if (t >= 0.56 || t < 0.15) base = 1.35;
    return base * this.getWeatherSpec().warmthMultiplier;
  }

  update(dt, rng, onPhaseChange, onLightning) {
    this.elapsed += dt;
    this.timeOfDay += dt / DAY_LENGTH_SECONDS;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.day += 1;
    }

    const phase = this.getPhase();
    if (phase.id !== this.lastPhase) {
      this.lastPhase = phase.id;
      if (onPhaseChange) onPhaseChange(phase, this.day);
    }

    // Weather transitions
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const r = rng();
      if (this.isDeepNight() || this.day >= 2) {
        if (r < 0.26) this.weather = 'clear';
        else if (r < 0.52) this.weather = 'mist';
        else if (r < 0.78) this.weather = 'squall';
        else this.weather = 'storm';
      } else {
        if (r < 0.45) this.weather = 'clear';
        else if (r < 0.78) this.weather = 'mist';
        else this.weather = 'squall';
      }
      this.weatherTimer = 34 + rng() * 28;
    }

    // Lightning in storms
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.4);
    }
    if (this.weather === 'storm') {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightningFlash = 1;
        this.nextLightning = 4.5 + rng() * 7.5;
        if (onLightning) onLightning();
      }
    }
  }
}
