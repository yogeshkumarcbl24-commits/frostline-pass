import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { SIM, TRACK, live, CAR } from './config.js';
import { makeTextures } from './textures.js';
import { Track } from './track.js';
import { buildCar } from './car.js';
import { Vehicle, autopilot, GROUND, SOLID } from './vehicle.js';
import { Stage } from './stage.js';
import { ChaseCam } from './camera.js';
import { Spray, Snowfall, TyreTracks, ContactShadow, wheelSpray, exhaust } from './effects.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { sunDir } from './shaders.js';
import { smooth } from './noise.js';
import { Hud } from './hud.js';
import { Story } from './story.js';

const $ = i => document.getElementById(i), tick = m => { $('msg').textContent = m; return new Promise(r => setTimeout(r, 30)); };
async function boot(saved) {
  Object.assign(live, saved?.live);
  await tick('Starting physics'); await RAPIER.init();
  await tick('Painting snow, rock and ice'); const tex = makeTextures();
  await tick('Raising the mountain'); const track = new Track(tex);
  await tick('Lighting the pass'); const stage = new Stage($('view')), { scene, camera } = stage; scene.add(track.group);
  const world = new RAPIER.World({ x: 0, y: SIM.gravity, z: 0 }); world.timestep = 1 / SIM.hz; const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()), CD = RAPIER.ColliderDesc, col = (d, g, f) => world.createCollider(d.setCollisionGroups(g).setFriction(f), fixed);
  col(CD.trimesh(track.roadGeo.attributes.position.array, new Uint32Array(track.roadGeo.index.array)), GROUND, .3); col(CD.trimesh(track.col.p, track.col.i), GROUND, .4);
  for (const [x, y, z, a] of track.barriers) col(CD.cuboid(.1, 1.5, 3.4).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }), SOLID, .06); for (const [x, y, z, r] of track.trees) col(CD.cylinder(2.5, r).setTranslation(x, y + 2, z), SOLID, .3);
  const car = buildCar(); scene.add(car.root); const v = new Vehicle(RAPIER, world, track); v.place(TRACK.startS); world.step();
  const cam = new ChaseCam(camera, track), spray = new Spray(scene), flakes = new Snowfall(scene), tracks = new TyreTracks(scene), blob = new ContactShadow(scene), sound = new Sound();
  const G = { v, rival: null, scene, track, stage, cam, world, demo: false, paused: false, lights: true, best: null, t: 0, lap: 0, lapT: 0, half: false, running: false }; try { G.best = +localStorage.getItem('frostline-best') || null; } catch {}
  let acc = 0; const reset = full => { const s = full ? TRACK.startS : v.where.s ?? TRACK.startS; v.place(s); cam.init = false; tracks.cut(); if (full) { G.running = false; G.lapT = 0; G.half = false; G.lap = 0; } acc = 0; };
  // Rival car: built the first time a race needs it, then parked out of the world.
  let rv = null, rcar = null, rblob = null, rstuck = 0;
  const rival = (on, s, lat) => { if (!on) { G.rival = null; if (rv) { rv.body.setEnabled(false); rcar.root.visible = false; rblob.o.visible = false; } return; }
    if (!rv) { rcar = buildCar({ color: 0x0d3f8c, number: '1', lamps: false }); scene.add(rcar.root); rv = new Vehicle(RAPIER, world, track); rblob = new ContactShadow(scene); } rv.body.setEnabled(true); rcar.root.visible = true; rv.place(s, lat); G.rival = rv; };
  const put = (o, s) => { const L = track.length, i = Math.floor(((s % L + L) % L) / track.step) % track.n; track.at(s, 0, o.position); o.rotation.y = Math.atan2(track.tx[i], track.tz[i]) + Math.PI; };
  const place = (s, lat = 0) => { reset(true); v.place(s, lat); track.query(v.pos.x, v.pos.z, v.where); };
  const act = { cam: () => cam.mode = (cam.mode + 1) % 3, reset: () => story.driving && reset(false), restart: () => story.driving && story.click('restart'), lights: () => G.lights = !G.lights, demo: () => { if (story.state !== 'free') return; G.demo = !G.demo; hud.sync(); }, pause: () => { story.pause(!G.paused); hud.sync(); }, mute: () => { sound.on = !sound.on; hud.sync(); }, panel: () => story.state === 'free' && hud.toggle() };
  const input = new Input({ KeyC: act.cam, KeyR: act.reset, KeyT: act.restart, KeyL: act.lights, KeyO: act.demo, KeyP: act.pause, Escape: act.pause, KeyM: act.mute, KeyH: act.panel }); G.sound = sound;
  const story = G.story = new Story(G, { scene, place, rival, put, chase: () => { cam.init = false; }, paint: c => car.paint.color.set(c), weather: () => { stage.setSun(live.sun); G.hud?.refresh(); } });
  const hud = G.hud = new Hud(G, act, k => { if (k === 'sun') stage.setSun(live.sun); });
  window.claude?.hot?.snapshot?.(() => ({ live: story.inStory ? story.free : { ...live } }));

  const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), fwd = new THREE.Vector3(), ex = new THREE.Vector3(), exs = {}, dt = 1 / SIM.hz; let mode = '', last = performance.now(), stuck = 0;
  function fixedStep() { const st = story.state, hold = { throttle: 0, brake: 0, steer: 0, hand: 1 }, i = st === 'menu' || st === 'won' ? autopilot(v, track, .62) : st === 'lost' || st === 'brief' || st === 'count' ? hold : G.demo ? autopilot(v, track) : input.read(); v.input = i; const s0 = v.where.s;
    if (G.rival) { rv.input = st === 'brief' || st === 'count' ? hold : autopilot(rv, track, story.pace(), Math.abs(v.pos.distanceTo(rv.pos)) < 14 ? 1.7 : .3); rv.step(dt, false); for (let k = 0; k < 4; k++) tracks.stamp(4 + k, rv.wheels[k]); rstuck = st === 'play' && rv.speed < .7 || Math.abs(rv.where.lat) > 16 ? rstuck + dt : 0; if (rstuck > 2.5) { rstuck = 0; rv.place(rv.where.s, 2); } }
    v.step(dt); for (let k = 0; k < 4; k++) tracks.stamp(k, v.wheels[k]); story.step(dt);
    const s = v.where.s, L = track.length, line = TRACK.startS + 9; if (!G.running && v.speed > 1.5) G.running = true; if (G.running) G.lapT += dt; if (Math.abs(s - (line + L / 2) % L) < 20) G.half = true;
    if (s0 !== undefined && s0 < line && s >= line && s - s0 < 20) { if (G.half) { G.lap++; if (story.state === 'free' && !G.demo && (!G.best || G.lapT < G.best)) { G.best = G.lapT; try { localStorage.setItem('frostline-best', G.best); } catch {} } G.lastLap = G.lapT; G.lapT = 0; G.half = false; } else if (G.lap === 0) G.lapT = 0; }
    stuck = v.up.y < .3 || Math.abs(v.where.lat) > 16 || ((G.demo || st === 'menu') && v.speed < .6) ? stuck + dt : 0; if (stuck > 2.2) { stuck = 0; reset(false); } }
  G.advance = sec => { for (let i = 0; i < sec / dt; i++) fixedStep(); };
  const compose = a => { // interpolate between the last two physics states
    pos.lerpVectors(v.prevPos, v.pos, a); rot.slerpQuaternions(v.prevRot, v.rot, a); car.root.position.copy(pos); car.root.quaternion.copy(rot); fwd.set(0, 0, 1).applyQuaternion(rot);
    wheels(car, v, a); if (G.rival) { rpos.lerpVectors(rv.prevPos, rv.pos, a); rcar.root.position.copy(rpos); rcar.root.quaternion.slerpQuaternions(rv.prevRot, rv.rot, a); wheels(rcar, rv, a); rfwd.set(0, 0, 1).applyQuaternion(rcar.root.quaternion); rblob.update(rv, rpos, rfwd); rcar.brakeM.emissiveIntensity = rv.br > .1 ? 11 : 1.6; } };
  const rpos = new THREE.Vector3(), rfwd = new THREE.Vector3(), wheels = (car, v, a) => car.wheels.forEach((w, i) => { const p = v.wheels[i]; w.hub.position.set(w.x, CAR.mountY - (p.prevLen + (p.len - p.prevLen) * a), w.z); w.hub.rotation.y = p.front ? v.steer : 0; w.spin.rotation.x = p.prevSpin + (p.spin - p.prevSpin) * a; });
  G.frame = rdt => {
    if (!G.paused) { acc += rdt; let n = 0; const p0 = performance.now(); while (acc >= dt && n < SIM.maxSubsteps) { fixedStep(); acc -= dt; n++; } if (n === SIM.maxSubsteps) acc = 0; G.phys = performance.now() - p0; G.t += rdt; }
    compose(Math.min(acc / dt, 1)); spray.m.uniforms.uT.value = G.t; spray.m.uniforms.uH.value = flakes.m.uniforms.uH.value = stage.px; const sunk = .45 + .6 * smooth(0, 25, live.sun); spray.m.uniforms.uL.value.setRGB(sunk, sunk, sunk);
    if (!G.paused) { wheelSpray(spray, v, rdt); if (G.rival) wheelSpray(spray, rv, rdt); ex.copy(car.exhaust).applyQuaternion(rot).add(pos); exhaust(spray, v, ex, rdt, exs); } spray.flush();
    car.brakeM.emissiveIntensity = v.br > .1 && v.speed > .5 || v.input.brake > .1 && v.gear > 0 ? 11 : 1.2; const on = G.lights, dusk = 1 - smooth(3, 20, live.sun); car.lampM.emissiveIntensity = on ? 7 : .15; car.beamM.uniforms.k.value = on ? .05 + .16 * dusk : 0; for (const s of car.spots) { s.intensity = on ? 40 + 300 * dusk : 0; s.shadow.autoUpdate = on && G.hq !== false; }
    cam.cine = story.state === 'menu' ? 'menu' : ['brief', 'won', 'lost'].includes(story.state) ? 'talk' : ''; if (!G.paused || !cam.init && !cam.cine) cam.update(v, pos, rot, fwd, rdt, G.t); flakes.update(G.t, camera.position); blob.update(v, pos, fwd); stage.follow(pos); sound.update(v, G.paused); stage.render(); hud.update(rdt, input.any && story.driving || G.demo); if (mode !== story.state) { if (story.state !== 'free') G.demo = false; mode = story.state; hud.sync(); } };
  function loop(now) { requestAnimationFrame(loop); const d = Math.min((now - last) / 1000, .1); last = now; if (d > 0 && !G.manual) G.frame(d); }
  addEventListener('resize', () => stage.resize()); document.addEventListener('visibilitychange', () => { last = performance.now(); });
  await tick('Compiling shaders'); window.__game = G; G.frame(1 / 60); $('load').classList.add('gone'); last = performance.now(); requestAnimationFrame(loop);
}
const run = d => boot(d).catch(e => { console.error(e); $('msg').textContent = 'This could not start: ' + e.message + '. It needs WebGL2 and WebAssembly, so try a current desktop browser with hardware acceleration on.'; });
window.claude?.hot?.ready ? window.claude.hot.ready(run) : run(window.claude?.hot?.data);
