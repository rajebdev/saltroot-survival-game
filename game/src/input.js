// Keyboard and mouse input controller for responsive movement, aiming, building, and combat.

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseX = 640;
    this.mouseY = 400;
    this.mouseDown = false;
    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      const firstPress = !this.keys.has(code);
      this.keys.add(code);
      if (firstPress && this.callbacks.onKeyDown) {
        this.callbacks.onKeyDown(code, e);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width) * this.canvas.clientWidth;
      this.mouseY = ((e.clientY - rect.top) / rect.height) * this.canvas.clientHeight;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width) * this.canvas.clientWidth;
      this.mouseY = ((e.clientY - rect.top) / rect.height) * this.canvas.clientHeight;
      if (e.button === 0) {
        this.mouseDown = true;
        if (this.callbacks.onPrimaryDown) this.callbacks.onPrimaryDown(this.mouseX, this.mouseY);
      } else if (e.button === 2) {
        if (this.callbacks.onSecondaryDown) this.callbacks.onSecondaryDown(this.mouseX, this.mouseY);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.callbacks.onWheel) {
          this.callbacks.onWheel(e.deltaY > 0 ? 1 : -1);
        }
      },
      { passive: false }
    );
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }
}
