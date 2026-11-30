// The tutorial: a quiet practice game against a ship whose crew just stand there,
// with a checklist that ticks itself off as you do each thing.
import * as C from './config.js';

const STEPS = [
  { title: 'Walk and look', hint: 'Move the mouse to look around. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk, <kbd>Space</kbd> to jump.',
    done: (t, p) => t.walked > 6 },
  { title: 'Shoot a pirate', hint: 'Hold <b>right click</b> to aim down the sights, then <b>left click</b> to shoot a pirate on the Red ship. The musket has a scope.',
    done: (t, p) => p.stats.hits > t.start.hits },
  { title: 'Man a cannon', hint: 'Walk up to one of the big cannons along the side of your ship and press <kbd>E</kbd>.',
    done: (t, p) => !!p.manning },
  { title: 'Hit their ship', hint: 'Aim with the mouse (the dotted line shows where it lands) and <b>left click</b> to fire. Land a cannonball on the Red ship.',
    done: (t, p) => t.cannonHits > 0 },
  { title: 'Grab some planks', hint: 'Press <kbd>E</kbd> to leave the cannon. Go down the stairs into the hold and press <kbd>E</kbd> at a plank barrel.',
    done: (t, p) => p.planks > 0 || p.stats.planks > t.start.planks },
  { title: 'Patch your ship', hint: 'Some of your blocks are cracked. Look at one (it gets a green outline) and press <kbd>R</kbd> to fix it. You can also put a plank down anywhere to cover a hole.',
    done: (t, p) => p.stats.planks > t.start.planks },
  { title: 'Pick up your keg', hint: 'Every ship has one powder keg for the whole game. It starts in the hold, below deck: when you are next to it, the bottom of the screen says <kbd>E</kbd> pick up the keg.',
    done: (t, p) => !!p.keg || t.launched },
  { title: 'Get in the player cannon', hint: 'Carry the keg to the big brass player cannon at the front of your ship and press <kbd>E</kbd> to climb in.',
    done: (t, p) => !!p.inPC || t.launched },
  { title: 'Launch yourself', hint: 'Aim at the Red ship and <b>left click</b>. Wheee.',
    done: (t, p) => t.launched && !p.flying },
  { title: 'Light the keg', hint: 'Press <kbd>F</kbd> to light the keg. Then run! It goes off after 7 seconds. (Their crew can defuse it by holding <kbd>F</kbd> next to it.)',
    done: (t, p) => t.boomed },
];

export class Tutorial {
  constructor(game) {
    this.game = game;
    const m = game.match, p = game.local;
    this.step = 0; this.walked = 0; this.cannonHits = 0; this.launched = false; this.boomed = false;
    this.start = { hits: p.stats.hits, planks: p.stats.planks };
    this.last = null;
    // remember where the keg lives, so a lost one can be put back
    this.kegHome = p.home.keg.pos.clone();
    // crack a few blocks on our ship so there's something to fix
    const g = p.home.grid;
    let n = 0;
    for (const c of g.cells) if (g.counts(c) && g.type[c] !== 6 && Math.random() < 0.05) { g.hp[c] = Math.max(1, Math.round(g.maxHp(c) * 0.3)); n++; }
    g.version++;
    this.el = document.getElementById('tut');
    this.el.classList.remove('hidden');
    this.render();
  }

  event(e) {
    const p = this.game.local;
    if (e.type === 'impact' && e.by === p.id && e.ship !== p.home.id) this.cannonHits++;
    if (e.type === 'launch' && e.id === p.id) this.launched = true;
    if (e.type === 'kegBoom' && e.by === p.id) this.boomed = true;
  }

  update(dt) {
    const p = this.game.local;
    if (!p) return;
    if (p.alive && !p.manning && !p.inPC && !p.flying) {
      if (this.last && this.last.ship === p.ship) this.walked += Math.hypot(p.pos.x - this.last.x, p.pos.z - this.last.z);
      this.last = { ship: p.ship, x: p.pos.x, z: p.pos.z };
    }
    // the keg sank or blew up without counting (each ship only gets one): put a new one in the hold
    // and go back to the keg steps, so the tutorial can always be finished
    const k = p.home.keg;
    if (this.step >= 6 && !this.boomed && k.state === 'gone') {
      Object.assign(k, { state: 'stored', ship: p.home, carrier: null, fuse: 0, lighter: null });
      k.pos.copy(this.kegHome); k.vel.set(0, 0, 0);
      if (p.keg === k) p.keg = null;
      this.step = 6; this.launched = false;
      this.render(); this.game.toast('Lost the keg! A new one is waiting in the hold.');
      return;
    }
    let moved = false;
    while (this.step < STEPS.length && STEPS[this.step].done(this, p)) { this.step++; moved = true; }
    if (moved) { this.render(); this.game.toast(this.step >= STEPS.length ? 'Tutorial done!' : 'Nice!'); }
  }

  render() {
    const rows = STEPS.map((s, n) => `<li class="${n < this.step ? 'done' : n === this.step ? 'now' : ''}">${s.title}</li>`).join('');
    const cur = STEPS[this.step];
    this.el.innerHTML = `<h3>Tutorial</h3><ol>${rows}</ol>` + (cur
      ? `<p class="hint">${cur.hint}</p>`
      : `<p class="hint"><b>Boom!</b> That's everything. Real games have crews firing back, and up to six ships. Have fun!</p><div class="row"><button class="b small" id="tutDone">Back to the menu</button></div>`);
    if (!cur) { this.game.noLock = true; if (document.pointerLockElement) document.exitPointerLock(); }
    const b = document.getElementById('tutDone');
    if (b) b.onclick = () => this.game.finishTutorial();
  }

  close() { this.el.classList.add('hidden'); this.el.innerHTML = ''; }
}
export const TUTORIAL_STEPS = STEPS.length;
