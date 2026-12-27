// Motions on one canvas: each is a function of 0 to 1 over some milliseconds, and frames are drawn only while one runs.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// `draw` draws a frame; `more` runs before it with the milliseconds since the last one and says whether it wants another.
export function motions(draw, more) {
  const moving = new Map();
  let last = 0;
  let asked = false;
  const self = { ready: false, away: false, wake, move, stop: (name) => moving.delete(name), settle };
  function wake() { if (!asked && self.ready && !self.away) { asked = true; requestAnimationFrame(frame); } }
  function move(name, ms, step, late = 0) {
    moving.get(name)?.done();
    if (calm.matches) { moving.delete(name); step(1); wake(); return Promise.resolve(); }
    return new Promise((done) => { moving.set(name, { ms, step, spent: -late, done }); wake(); });
  }
  // Ends a motion whose thing has been put in its place, so that who waits for it goes on; a stopped one leaves them.
  function settle(name) { moving.get(name)?.done(); moving.delete(name); }
  function frame(now) {
    asked = false;
    if (self.away) return;
    const spent = Math.min(now - last, 40);
    last = now;
    for (const [name, motion] of [...moving]) {
      if (moving.get(name) !== motion) continue;
      motion.spent += spent;
      const t = Math.max(0, Math.min(1, motion.spent / motion.ms));
      motion.step(1 - (1 - t) ** 3);
      if (t === 1) { moving.delete(name); motion.done(); }
    }
    if (more(spent)) wake();
    draw();
    if (moving.size) wake();
  }
  return self;
}
