// Inventory, hotbar management, crafting logic, and consumable actions.

import { CRAFT_RECIPES, ITEMS } from './config.js';

export const HOTBAR_SIZE = 7;

export class Inventory {
  constructor() {
    this.counts = new Map();
    this.hotbar = new Array(HOTBAR_SIZE).fill(null);
    this.selectedSlot = 0;
    this.resetStarterGear();
  }

  resetStarterGear() {
    this.counts.clear();
    this.hotbar.fill(null);
    this.add('flint_axe', 1);
    this.add('timber', 5);
    this.add('stone', 3);
    this.add('berry', 3);
    this.add('resin', 1);
    this.selectedSlot = 0;
  }

  getCount(itemId) {
    return this.counts.get(itemId) ?? 0;
  }

  has(costMap) {
    for (const [id, qty] of Object.entries(costMap)) {
      if (this.getCount(id) < qty) return false;
    }
    return true;
  }

  add(itemId, amount = 1) {
    if (!ITEMS[itemId] || amount <= 0) return 0;
    const spec = ITEMS[itemId];
    const current = this.getCount(itemId);
    const next = spec.stackable ? current + amount : 1;
    this.counts.set(itemId, next);

    // Ensure tools, weapons, food, medicine, and key resources appear in the hotbar
    if (!this.hotbar.includes(itemId)) {
      const empty = this.hotbar.indexOf(null);
      if (empty !== -1) {
        this.hotbar[empty] = itemId;
      } else if (spec.category === 'tool' || spec.category === 'ranged' || spec.category === 'light' || spec.category === 'medicine') {
        // Prefer replacing a basic resource slot with gear/consumables
        const replaceable = this.hotbar.findIndex((id) => id && ITEMS[id]?.category === 'resource');
        if (replaceable !== -1) this.hotbar[replaceable] = itemId;
      }
    }
    return next - current;
  }

  remove(itemId, amount = 1) {
    const current = this.getCount(itemId);
    if (current < amount) return false;
    const next = current - amount;
    if (next <= 0) {
      this.counts.delete(itemId);
      const slot = this.hotbar.indexOf(itemId);
      if (slot !== -1) this.hotbar[slot] = null;
    } else {
      this.counts.set(itemId, next);
    }
    return true;
  }

  spend(costMap) {
    if (!this.has(costMap)) return false;
    for (const [id, qty] of Object.entries(costMap)) {
      this.remove(id, qty);
    }
    return true;
  }

  getSelectedItem() {
    const id = this.hotbar[this.selectedSlot];
    return id ? ITEMS[id] : null;
  }

  selectSlot(index) {
    if (index >= 0 && index < HOTBAR_SIZE) {
      this.selectedSlot = index;
    }
  }

  cycleSlot(delta) {
    this.selectedSlot = (this.selectedSlot + delta + HOTBAR_SIZE) % HOTBAR_SIZE;
  }

  canCraft(recipe, nearLitHearth) {
    if (recipe.needsHearth && !nearLitHearth) return false;
    const outSpec = ITEMS[recipe.output];
    if (!outSpec.stackable && this.getCount(recipe.output) > 0) return false;
    return this.has(recipe.cost);
  }

  craft(recipeId, nearLitHearth) {
    const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe || !this.canCraft(recipe, nearLitHearth)) return null;
    this.spend(recipe.cost);
    this.add(recipe.output, recipe.qty);
    return recipe;
  }

  // Finds best food or medicine for quick-consume hotkey (F)
  findBestConsumable(player) {
    if (player.hp < player.maxHp * 0.65 && this.getCount('resin_salve') > 0) return 'resin_salve';
    if (this.getCount('hearth_stew') > 0) return 'hearth_stew';
    if (this.getCount('meat') > 0) return 'meat';
    if (this.getCount('berry') > 0) return 'berry';
    if (this.getCount('resin_salve') > 0 && player.hp < player.maxHp) return 'resin_salve';
    return null;
  }

  getSummaryResources() {
    return [
      { id: 'timber', count: this.getCount('timber') },
      { id: 'stone', count: this.getCount('stone') },
      { id: 'copper', count: this.getCount('copper') },
      { id: 'resin', count: this.getCount('resin') },
      { id: 'berry', count: this.getCount('berry') },
      { id: 'meat', count: this.getCount('meat') },
      { id: 'herb', count: this.getCount('herb') },
    ];
  }
}
