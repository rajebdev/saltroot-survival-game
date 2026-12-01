// Saltroot entry point for make.fun (Node 22, standard library only).
// Copies static browser game files (game/) and screenshots (screenshots/) to /output
// (or MAKEFUN_OUTPUT_DIR locally) and builds /output/dossier.json via vendor/makefun-game.ts.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function ensureWorldReadable(dirPath: string, isMountRoot = false): void {
  if (!isMountRoot) {
    chmodSync(dirPath, 0o755);
  }
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      ensureWorldReadable(full, false);
    } else if (statSync(full).isFile()) {
      chmodSync(full, 0o644);
    }
  }
}

function packageEntry(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  cpSync(join(ROOT, 'game'), join(OUTPUT_DIR, 'game'), { recursive: true });

  const shotsSrc = join(ROOT, 'screenshots');
  const shotsDst = join(OUTPUT_DIR, 'screenshots');
  mkdirSync(shotsDst, { recursive: true });
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsDst, { recursive: true });
  }

  try {
    const dossier = buildDossier(OUTPUT_DIR, GATE_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier, { mode: 0o644 });
    ensureWorldReadable(OUTPUT_DIR, true);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Saltroot dossier rejected: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

packageEntry();
