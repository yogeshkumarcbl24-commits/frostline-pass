const MAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand' };
export class Input {
  constructor(actions) { this.k = {}; this.s = 0;
    addEventListener('keydown', e => { if (e.target.type === 'range' && e.code.startsWith('Arrow')) return; const m = MAP[e.code]; if (m) { this.k[m] = 1; e.preventDefault(); this.any = true; } else if (!e.repeat && !e.ctrlKey && !e.metaKey && actions[e.code]) actions[e.code](); });
    addEventListener('keyup', e => { const m = MAP[e.code]; if (m) this.k[m] = 0; }); addEventListener('blur', () => this.k = {});
    for (const b of document.querySelectorAll('[data-k]')) { const f = v => e => { e.preventDefault(); this.k[b.dataset.k] = v; b.classList.toggle('on', !!v); if (v) { this.any = true; try { b.setPointerCapture(e.pointerId); } catch {} } }; b.addEventListener('pointerdown', f(1)); for (const x of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(x, f(0)); b.addEventListener('contextmenu', e => e.preventDefault()); } }
  read() { const k = this.k, o = { throttle: +!!k.up, brake: +!!k.down, steer: +!!k.left - +!!k.right, hand: +!!k.hand };
    let g; try { g = [...(navigator.getGamepads?.() || [])].find(Boolean); } catch {} if (g) { const x = g.axes[0] || 0; if (Math.abs(x) > .1) o.steer = -Math.sign(x) * ((Math.abs(x) - .1) / .9) ** 1.4; o.throttle = Math.max(o.throttle, g.buttons[7]?.value || 0); o.brake = Math.max(o.brake, g.buttons[6]?.value || 0); if (g.buttons[0]?.pressed) o.hand = 1; }
    if (o.throttle || o.steer) this.any = true; return o; }
}
