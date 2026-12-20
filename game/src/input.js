// Keyboard and mouse, folded into one small control state the flight model
// reads each frame. Keys held are levels; taps (drop, camera, pause) are
// queued as one-shot actions for the main loop to consume.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouseSteer = null;   // {x, y} in -1..1 while dragging
    this.wheelThrottle = 0;
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ') this.actions.push('drop');
        else if (k === 'c') this.actions.push('camera');
        else if (k === 'p' || k === 'escape') this.actions.push('pause');
        else if (k === 'm') this.actions.push('mute');
        else if (k === 'r') this.actions.push('restart');
        else if (k === 'enter') this.actions.push('confirm');
        else if (k >= '1' && k <= '9') this.actions.push('pick-' + k);
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseSteer = null; });

    let dragging = false;
    canvas.addEventListener('mousedown', (e) => {
      dragging = true;
      this.actions.push('click');
      this.updateMouse(e);
    });
    window.addEventListener('mousemove', (e) => { if (dragging) this.updateMouse(e); });
    window.addEventListener('mouseup', () => { dragging = false; this.mouseSteer = null; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.08 : -0.08;
    }, { passive: false });
  }

  updateMouse(e) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    this.mouseSteer = {
      x: Math.max(-1, Math.min(1, nx * 1.6)),
      y: Math.max(-1, Math.min(1, -ny * 1.6)),
    };
    this.clickPoint = { x: (e.clientX - r.left) / r.width * this.canvas.width,
                        y: (e.clientY - r.top) / r.height * this.canvas.height };
  }

  // Current stick position. Positive pitch = nose up, positive bank = right.
  controls() {
    const k = this.keys;
    let pitch = 0, bank = 0, throttleDelta = this.wheelThrottle;
    this.wheelThrottle = 0;
    if (k.has('s') || k.has('arrowdown')) pitch += 1;
    if (k.has('w') || k.has('arrowup')) pitch -= 1;
    if (k.has('d') || k.has('arrowright')) bank += 1;
    if (k.has('a') || k.has('arrowleft')) bank -= 1;
    if (k.has('shift')) throttleDelta += 0.55;
    if (k.has('control')) throttleDelta -= 0.55;
    if (this.mouseSteer) {
      bank = this.mouseSteer.x;
      pitch = this.mouseSteer.y;
    }
    return { pitch, bank, throttleDelta };
  }

  takeActions() {
    const a = this.actions;
    this.actions = [];
    return a;
  }
}
