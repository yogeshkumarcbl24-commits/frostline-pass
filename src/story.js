// Story mode: chapters, radio, checkpoints, rival, scoring and every menu screen.
// To add a chapter, append to CHAPTERS. Distances are metres along the road loop.
import * as THREE from 'three';
import { TRACK, live } from './config.js';
import { clamp } from './noise.js';
import { canvasTexture } from './textures.js';

const touch = matchMedia('(pointer:coarse)').matches, key = (k, t) => touch ? t : k;
const WHO = { mira: { name: 'Mira', role: 'Co-driver', bg: '#e08a1e' }, sol: { name: 'Dr. Sol', role: 'Pass clinic', bg: '#3f8f86' }, viktor: { name: 'Viktor', role: 'Local champion', bg: '#27548f' } };

export const CHAPTERS = [
  { name: 'First Snow', place: 'Valley to summit', start: 70, end: 1690, goal: 'Reach the summit',
    sky: { sun: 24, fog: .0008, grip: 1.05, snowfall: .15, exposure: 1.05 },
    intro: [['mira', 'Morning. The forecast changed overnight. A storm is coming, the biggest in thirty years.'], ['mira', 'Frostline Pass is the only road out of the valley. If we can keep it open, everyone gets out.'], ['mira', 'First, let us see how you handle snow. Take us to the summit. Smooth beats fast.']],
    radio: [[5, 'mira', key('Hold W for power. Steer with A and D, and be gentle with it.', 'Hold Gas for power. Steer with the arrows, and be gentle.')], [190, 'mira', key('Hairpin ahead. Brake with S before you turn, not during.', 'Hairpin ahead. Press Brake before you turn, not during.')], [470, 'mira', key('Next one, tap Space as you turn in. The tail swings round. Steer into the slide to catch it.', 'Next one, tap Drift as you turn in. The tail swings round. Steer into the slide to catch it.')], [800, 'mira', 'Dark, shiny patches are ice. Keep the wheel straight and coast across.'], [1150, 'mira', 'Halfway up. You are getting the feel of it.'], [1480, 'mira', 'I can see the summit hut. Bring it home.']],
    gold: 112, silver: 150, stars: ['Reach the summit', 'Finish in under 2:30', 'Finish in under 1:52'], score: r => r.time <= 112 ? 3 : r.time <= 150 ? 2 : 1,
    won: ['mira', 'That is a rally driver. Rest while you can. The clinic is calling already.'] },
  { name: 'Medicine Run', place: 'Over the top to the clinic', start: 960, end: 2700, goal: 'Reach the clinic with the medicine safe', limit: 140, cargo: 'Medicine',
    sky: { sun: 15, fog: .0019, grip: .95, snowfall: .8, exposure: 1.05 },
    intro: [['sol', 'This is Dr. Sol at the pass clinic. I have a patient who needs insulin tonight, and my supply truck turned back.'], ['mira', 'We have a box of it in the car. Glass vials, so every knock counts.'], ['sol', 'You have a little over two minutes. Please, hurry carefully.']],
    radio: [[20, 'mira', 'Keep off the guardrails. One big hit could break half the box.'], [420, 'sol', 'I am watching the clock. You are doing well.'], [800, 'mira', 'That is the top. From here it is downhill, so brake earlier than you think.'], [1300, 'mira', 'Fast bends now. Look through the corner, not at the rail.'], [1560, 'sol', 'I can see your headlights!']],
    stars: ['Deliver the medicine', 'Deliver with 50% or more intact', '80% intact and 15 seconds left'], score: r => r.health >= 80 && r.left >= 15 ? 3 : r.health >= 50 ? 2 : 1,
    won: ['sol', 'It is here, and it is safe. You saved a life tonight. Thank you, both of you.'] },
  { name: 'The Rival', place: 'Sunset race to the valley', start: 900, end: 79, rival: true, gantry: true, goal: 'Beat Viktor to the valley', cargo: 'Car',
    sky: { sun: 7, fog: .0012, grip: .86, snowfall: .25, exposure: 1.12 },
    intro: [['viktor', 'So you are the one everybody talks about. I have driven this pass for twenty winters.'], ['mira', 'Viktor, there is a storm coming. We need drivers, not races.'], ['viktor', 'Then beat me to the valley. Win, and my truck and I are yours. Lose, and I lead the convoy.']],
    radio: [[10, 'viktor', 'Try to keep my lights in sight.'], [420, 'mira', 'He brakes early for the hairpins. That is your chance.'], [900, 'viktor', 'Not bad. But the descent is mine.'], [1500, 'mira', 'Long fast corners. Hold the inside line!'], [1950, 'mira', 'Last stretch. Everything you have got!']],
    stars: ['Beat Viktor', 'Win with your car at 60% or better', 'Win by 25 metres or more'], score: r => 1 + (r.health >= 60) + (r.gap >= 25),
    won: ['viktor', 'Twenty winters, and nobody has done that. Fine. My truck is yours. Now look at that sky. It is starting.'] }
];
const SOON = ['Whiteout', 'Avalanche'];
const COLORS = [['Rally red', 0xb8140a, 0], ['Glacier white', 0xdfe6ec, 2], ['Signal yellow', 0xe0a000, 5], ['Pine green', 0x0b4a2c, 7], ['Midnight', 0x12151c, 9]];

const face = w => ({
  mira: `<path d="M14 80c0-20 13-26 26-26s26 6 26 26z" fill="#27323f"/><path d="M23 30h34c1 14 0 22 5 31H18c5-9 4-17 5-31z" fill="#6e3b1f"/><path d="M33 46h14v13q-7 5-14 0z" fill="#b57a53"/><path d="M31 57q9 8 18 0l3 23H28z" fill="#27323f"/><ellipse cx="40" cy="36" rx="14" ry="17" fill="#c98d64"/><path d="M23 33c0-26 34-26 34 0-6-8-28-8-34 0z" fill="#d3200f"/><path d="M23 31h34v5H23z" fill="#fff"/><circle cx="40" cy="11" r="5" fill="#fff"/><path d="M35 45q5 4 10 0" stroke="#8c3b32" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  sol: `<path d="M12 80c0-20 13-25 28-25s28 5 28 25z" fill="#f2f5f7"/><path d="M34 54l6 12 6-12z" fill="#3f8f86"/><ellipse cx="40" cy="35" rx="14" ry="18" fill="#8a5a3c"/><path d="M25 32c-2-24 32-24 30 0-3-9-8-11-15-11s-12 2-15 11z" fill="#d8dde2"/><g fill="none" stroke="#1b232c" stroke-width="2"><circle cx="34" cy="36" r="5"/><circle cx="46" cy="36" r="5"/><path d="M39 36h2"/></g>`,
  viktor: `<path d="M10 80c0-20 13-25 30-25s30 5 30 25z" fill="#14181f"/><path d="M27 55h26v6H27z" fill="#e0a000"/><ellipse cx="40" cy="35" rx="15" ry="18" fill="#dba684"/><path d="M25 38c0 26 30 26 30 0-2 5-6 6-9 5-4-2-8-2-12 0-3 1-7 0-9-5z" fill="#6b4a2f"/><path d="M24 29c0-22 32-22 32 0z" fill="#39424e"/><path d="M20 27h40v5H20z" fill="#22282f"/>` }[w]).replace(/$/, w === 'sol' ? '' : `<circle cx="34.500" cy="37" r="1.900" fill="#1b1410"/><circle cx="45.500" cy="37" r="1.900" fill="#1b1410"/>`);
const portrait = w => `<svg viewBox="0 0 80 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="80" height="80" fill="${WHO[w].bg}"/>${face(w)}</svg>`;
const star = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7.500.600-5.700 5 1.800 7.400L12 18l-6.600 4 1.800-7.400-5.700-5L9 9z"/></svg>`;
const stars = n => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map(i => star(i < n)).join('')}</span>`;
const time = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const $ = i => document.getElementById(i);

export class Story {
  constructor(G, api) {
    this.G = G; this.api = api; this.state = 'menu'; this.i = 0; this.free = { ...live }; this.save = { stars: [], color: 0 };
    try { const s = JSON.parse(localStorage.getItem('frostline-story')); if (s && Array.isArray(s.stars)) this.save = { stars: s.stars.map(n => clamp(n | 0, 0, 3)), color: s.color | 0 }; } catch {}
    const banner = (txt, a, b) => canvasTexture(1024, 96, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.fillStyle = b; c.font = 'italic 800 70px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const x of [.2, .5, .8]) c.fillText(txt, w * x, h / 2 + 4); });
    const pole = new THREE.CylinderGeometry(.07, .07, 5.4, 10).translate(0, 2.7, 0), pm = new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: .5 });
    this.gates = [['CHECKPOINT', '#ff6a1a', '#fff'], ['FINISH', '#ffffff', '#101820']].map(b => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(12.6, .95, .06), new THREE.MeshStandardMaterial({ map: banner(...b), roughness: .7, emissive: 0xffffff, emissiveMap: banner(...b), emissiveIntensity: .25 })); m.position.y = 4.8; g.add(m); for (const x of [-6.35, 6.35]) { const p = new THREE.Mesh(pole, pm); p.position.x = x; g.add(p); } g.traverse(o => o.castShadow = true); g.visible = false; api.scene.add(g); return g; });
    $('scr').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) this.click(b.dataset.s, +b.dataset.n); });
    this.paint(); this.menu();
  }
  get c() { return CHAPTERS[this.i]; }
  get total() { return this.save.stars.reduce((a, b) => a + (b || 0), 0); }
  get driving() { return this.state === 'play' || this.state === 'free'; }
  get inStory() { return ['brief', 'count', 'play', 'won', 'lost'].includes(this.state); }
  store() { try { localStorage.setItem('frostline-story', JSON.stringify(this.save)); } catch {} }
  paint() { if (this.total < COLORS[this.save.color]?.[2] || !COLORS[this.save.color]) this.save.color = 0; this.api.paint(COLORS[this.save.color][1]); }
  screen(cls, html) { const s = $('scr'); s.className = cls; s.innerHTML = html; s.hidden = !html; document.body.dataset.mode = this.state; if (html && !touch) s.querySelector('.main')?.focus({ preventScroll: true }); }
  weather(w) { Object.assign(live, w); this.api.weather(); }
  click(a, n) {
    if (a === 'play') this.begin(n); else if (a === 'free') this.freeDrive(); else if (a === 'next') this.line(); else if (a === 'skip') { this.l = this.c.intro.length; this.line(); }
    else if (a === 'retry') this.begin(this.i, true); else if (a === 'menu') this.menu(); else if (a === 'resume') this.pause(false); else if (a === 'color') { this.save.color = n; this.store(); this.paint(); this.menu(); }
    else if (a === 'restart') { this.pause(false); this.inStory ? this.begin(this.i, true) : this.api.place(TRACK.startS, 0, true); }
  }
  hideRun() { this.gates.forEach(g => g.visible = false); $('radio').hidden = true; $('mission').hidden = true; $('count').textContent = ''; this.api.rival(false); }
  menu() {
    const was = this.state; this.state = 'menu'; this.G.paused = false; this.hideRun(); if (was !== 'menu') { this.weather(this.free); this.api.place(TRACK.startS); }
    const T = this.total, next = CHAPTERS.findIndex((c, i) => !this.save.stars[i]);
    this.screen('menu', `<div><h1>Frostline Pass</h1><p class="tag">The Last Road Open</p><div class="row"><button class="main big" data-s="play" data-n="${next < 0 ? 0 : next}">${T ? next < 0 ? 'Replay story' : 'Continue story' : 'Start story'}</button><button class="big" data-s="free">Free drive</button></div>
     <ol>${CHAPTERS.map((c, i) => { const open = i === 0 || this.save.stars[i - 1]; return `<li><button data-s="play" data-n="${i}" ${open ? '' : 'disabled'}><b>${c.name}</b><span>${open ? c.place : 'Finish the chapter before to unlock'}</span>${stars(this.save.stars[i] || 0)}</button></li>`; }).join('')}<li class="soon">Chapters 4 and 5, ${SOON.join(' and ')}, are not built yet</li></ol>
     <h2>Car colour <span>${T} of ${CHAPTERS.length * 3} stars</span></h2><div class="sw">${COLORS.map(([n, c, k], i) => `<button data-s="color" data-n="${i}" ${T < k ? 'disabled' : ''} aria-pressed="${i === this.save.color}" aria-label="${n}${T < k ? `, needs ${k} stars` : ''}"><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${T < k ? k + ' stars' : n.split(' ')[1] || n}</button>`).join('')}</div></div>`);
  }
  freeDrive() { this.hideRun(); this.weather(this.free); this.state = 'free'; this.screen('', ''); this.api.place(TRACK.startS, 0, true); }
  begin(i, quick) {
    if (this.state === 'free' || this.state === 'menu') this.free = { ...live }; this.i = i; const c = this.c, L = this.G.track.length; this.G.paused = false; this.hideRun(); this.weather(c.sky);
    this.len = ((c.end - c.start) % L + L) % L; this.prog = 0; this.time = 0; this.health = 100; this.rp = 0; this.said = 0; this.toast = 0; this.cp = 1; this.cps = Math.max(2, Math.round(this.len / 420)); this.api.place(c.start, c.rival ? -2 : 0); if (c.rival) this.api.rival(true, c.start, 2);
    this.lastS = this.G.v.where.s; this.rLast = c.start; this.G.v.crash = 0; this.gate(); this.l = quick ? c.intro.length : 0; this.state = 'brief'; this.line();
  }
  line() { const c = this.c; if (this.l >= c.intro.length) return this.countdown(); const [w, t] = c.intro[this.l++], end = this.l === c.intro.length;
    this.screen('talk', `<div class="card">${portrait(w)}<div><h2>${WHO[w].name} <span>${WHO[w].role}</span></h2><p>${t}</p></div></div><div class="foot"><p><b>Chapter ${this.i + 1}: ${c.name}</b><br>${c.goal}</p><div class="row">${end ? '' : '<button data-s="skip">Skip</button>'}<button class="main" data-s="next">${end ? 'Start driving' : 'Next'}</button></div></div>`); }
  countdown() { this.state = 'count'; this.t = 3; this.screen('', ''); $('mission').hidden = false; $('m-health').hidden = !this.c.cargo; $('m-name').textContent = this.c.cargo || ''; $('m-goal').textContent = this.c.goal; this.api.chase(); }
  gate() { const c = this.c, [a, b] = this.gates; b.visible = !c.gantry; this.api.put(b, c.start + this.len); a.visible = this.cp < this.cps; if (a.visible) this.api.put(a, c.start + this.len * this.cp / this.cps); }
  say(w, t, sec = 5.5) { $('radio').innerHTML = `${portrait(w)}<p><b>${WHO[w].name}</b>${t}</p>`; $('radio').hidden = false; this.toast = sec; this.G.sound.blip?.(); }
  pause(on) { if (!this.driving && this.state !== 'count') return; this.G.paused = on; if (on) this.screen('pause', `<h1>Paused</h1><div class="col"><button class="main big" data-s="resume">Resume</button><button class="big" data-s="restart">Restart</button><button class="big" data-s="menu">Main menu</button></div>`); else this.screen('', ''); }
  finish(won, why) {
    const c = this.c, r = { time: this.time, health: this.health, left: (c.limit || 0) - this.time, gap: this.prog - this.rp }; this.state = won ? 'won' : 'lost'; $('radio').hidden = true; $('mission').hidden = true; let n = 0;
    if (won) { n = c.score(r); this.save.stars[this.i] = Math.max(this.save.stars[this.i] || 0, n); for (let k = 0; k < this.i; k++) this.save.stars[k] ||= 0; this.store(); }
    const facts = [`Time ${time(r.time)}`, c.cargo && `${c.cargo} ${Math.round(r.health)}%`, won && c.rival && `Won by ${Math.round(r.gap)} m`].filter(Boolean).join('  ·  '), last = this.i === CHAPTERS.length - 1, [w, t] = won ? c.won : ['mira', why];
    this.screen('end', `<h1>${won ? c.name + ' complete' : 'Not this time'}</h1>${won ? stars(n).replace('stars"', 'stars huge"') : ''}<p class="facts">${facts}</p><div class="card">${portrait(w)}<div><h2>${WHO[w].name}</h2><p>${t}</p></div></div>
     ${won ? `<ul>${c.stars.map((s, i) => `<li>${star(i === 0 || (c.rival ? [1, r.health >= 60, r.gap >= 25][i] : n > i))}${s}</li>`).join('')}</ul>` : ''}<div class="row">${won && !last ? `<button class="main big" data-s="play" data-n="${this.i + 1}">Next chapter</button>` : ''}<button class="${won && !last ? '' : 'main '}big" data-s="retry">${won ? 'Play again' : 'Try again'}</button><button class="big" data-s="menu">Main menu</button></div>`);
  }
  pace() { return this.state === 'play' ? .97 - clamp((this.rp - this.prog) / 160, -.12, .17) : .55; } // rival eases off when ahead, pushes when behind
  step(dt) { // called once per physics step
    const L = this.G.track.length, wrap = d => ((d + L * 1.5) % L) - L / 2, v = this.G.v, R = this.G.rival;
    if (this.state === 'count') { this.t -= dt; const s = Math.ceil(this.t); if (this.t <= 0) { this.state = 'play'; this.G.v.crash = 0; this.go = 1; $('count').textContent = 'GO'; } else if ($('count').textContent !== '' + s) { $('count').textContent = s; this.G.sound.blip?.(520); } return; }
    if (this.state !== 'play') return; const c = this.c; this.time += dt; if (this.go > 0 && (this.go -= dt) <= 0) $('count').textContent = '';
    this.prog += wrap(v.where.s - this.lastS); this.lastS = v.where.s; if (R && c.rival) { this.rp += wrap((R.where.s ?? this.rLast) - this.rLast); this.rLast = R.where.s ?? this.rLast; }
    if (v.crash > 0) { if (c.cargo) { this.health = Math.max(0, this.health - v.crash * 3.2); if (v.crash > .7 && this.toast <= 0) this.say('mira', c.cargo === 'Medicine' ? 'I heard glass. Careful!' : 'That hurt. Keep it off the walls!', 2.5); } v.crash = 0; }
    if (this.toast > 0 && (this.toast -= dt) <= 0) $('radio').hidden = true;
    const m = c.radio[this.said]; if (m && this.prog >= m[0]) { this.said++; this.say(m[1], m[2]); }
    if (this.cp < this.cps && this.prog >= this.len * this.cp / this.cps) { this.cp++; this.gate(); this.G.sound.blip?.(880); }
    if (this.prog >= this.len) return this.finish(true); if (c.rival && this.rp >= this.len) return this.finish(false, 'He got there first. Brake earlier, get on the power sooner, and use the ice less. Again?');
    if (this.health <= 0) return this.finish(false, c.cargo === 'Medicine' ? 'The whole box is broken. We have one spare. Slower into the corners this time.' : 'The car is finished. Give the rails more room next time.'); if (c.limit && this.time >= c.limit) this.finish(false, 'We ran out of time. The straights are where you make it up. Try again?');
  }
  hud() { if (!this.inStory) return; const c = this.c; $('m-dist').textContent = `${Math.max(0, Math.round((this.len - this.prog) / 10) * 10)} m to go`; $('m-prog').style.width = clamp(this.prog / this.len, 0, 1) * 100 + '%'; if (c.cargo) { $('m-bar').style.width = this.health + '%'; $('m-bar').style.background = this.health < 40 ? '#ff4a26' : '#fff'; } const g = this.prog - this.rp; $('m-pos').textContent = c.rival ? `${g >= 0 ? '1st' : '2nd'}, ${Math.abs(Math.round(g))} m ${g >= 0 ? 'ahead' : 'behind'}` : ''; }
  clock() { return this.inStory ? this.c.limit ? Math.max(0, this.c.limit - this.time) : this.time : null; }
}
