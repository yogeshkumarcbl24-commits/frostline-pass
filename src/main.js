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
  const G = { v, track, stage, cam, world, demo: false, paused: false, lights: true, best: null, t: 0, lap: 0, lapT: 0, half: false, running: false }; try { G.best = +localStorage.getItem('frostline-best') || null; } catch {}
  const reset = full => { const s = full ? TRACK.startS : v.where.s ?? TRACK.startS; v.place(s); cam.init = false; tracks.cut(); if (full) { G.running = false; G.lapT = 0; G.half = false; G.lap = 0; } acc = 0; };
  const act = { cam: () => cam.mode = (cam.mode + 1) % 3, reset: () => reset(false), restart: () => reset(true), lights: () => G.lights = !G.lights, demo: () => { G.demo = !G.demo; hud.sync(); }, pause: () => { G.paused = !G.paused; hud.sync(); }, mute: () => { sound.on = !sound.on; hud.sync(); }, panel: () => hud.toggle() };
  const input = new Input({ KeyC: act.cam, KeyR: act.reset, KeyT: act.restart, KeyL: act.lights, KeyO: act.demo, KeyP: act.pause, KeyM: act.mute, KeyH: act.panel }); G.sound = sound;
  const hud = new Hud(G, act, k => { if (k === 'sun') stage.setSun(live.sun); });
  window.claude?.hot?.snapshot?.(() => ({ live: { ...live } }));

  const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), fwd = new THREE.Vector3(), ex = new THREE.Vector3(), exs = {}, dt = 1 / SIM.hz; let acc = 0, last = performance.now(), stuck = 0;
  function fixedStep() { const i = G.demo ? autopilot(v, track) : input.read(); v.input = i; const s0 = v.where.s; v.step(dt); for (let k = 0; k < 4; k++) tracks.stamp(k, v.wheels[k]);
    const s = v.where.s, L = track.length, line = TRACK.startS + 9; if (!G.running && v.speed > 1.5) G.running = true; if (G.running) G.lapT += dt; if (Math.abs(s - (line + L / 2) % L) < 20) G.half = true;
    if (s0 !== undefined && s0 < line && s >= line && s - s0 < 20) { if (G.half) { G.lap++; if (!G.demo && (!G.best || G.lapT < G.best)) { G.best = G.lapT; try { localStorage.setItem('frostline-best', G.best); } catch {} } G.lastLap = G.lapT; G.lapT = 0; G.half = false; } else if (G.lap === 0) G.lapT = 0; }
    stuck = v.up.y < .3 || Math.abs(v.where.lat) > 16 || (G.demo && v.speed < .6) ? stuck + dt : 0; if (stuck > 2.2) { stuck = 0; reset(false); } }
  G.advance = sec => { for (let i = 0; i < sec / dt; i++) fixedStep(); };
  const compose = a => { // interpolate between the last two physics states
    pos.lerpVectors(v.prevPos, v.pos, a); rot.slerpQuaternions(v.prevRot, v.rot, a); car.root.position.copy(pos); car.root.quaternion.copy(rot); fwd.set(0, 0, 1).applyQuaternion(rot);
    car.wheels.forEach((w, i) => { const p = v.wheels[i]; w.hub.position.set(w.x, CAR.mountY - (p.prevLen + (p.len - p.prevLen) * a), w.z); w.hub.rotation.y = p.front ? v.steer : 0; w.spin.rotation.x = p.prevSpin + (p.spin - p.prevSpin) * a; }); };
  G.frame = rdt => {
    if (!G.paused) { acc += rdt; let n = 0; const p0 = performance.now(); while (acc >= dt && n < SIM.maxSubsteps) { fixedStep(); acc -= dt; n++; } if (n === SIM.maxSubsteps) acc = 0; G.phys = performance.now() - p0; G.t += rdt; }
    compose(Math.min(acc / dt, 1)); spray.m.uniforms.uT.value = G.t; spray.m.uniforms.uH.value = flakes.m.uniforms.uH.value = stage.px; const sunk = .45 + .6 * smooth(0, 25, live.sun); spray.m.uniforms.uL.value.setRGB(sunk, sunk, sunk);
    if (!G.paused) { wheelSpray(spray, v, rdt); ex.copy(car.exhaust).applyQuaternion(rot).add(pos); exhaust(spray, v, ex, rdt, exs); } spray.flush();
    car.brakeM.emissiveIntensity = v.br > .1 && v.speed > .5 || v.input.brake > .1 && v.gear > 0 ? 11 : 1.2; const on = G.lights, dusk = 1 - smooth(3, 20, live.sun); car.lampM.emissiveIntensity = on ? 7 : .15; car.beamM.uniforms.k.value = on ? .05 + .16 * dusk : 0; for (const s of car.spots) { s.intensity = on ? 40 + 300 * dusk : 0; s.shadow.autoUpdate = on && G.hq !== false; }
    if (!G.paused || !cam.init) cam.update(v, pos, rot, fwd, rdt, G.t); flakes.update(G.t, camera.position); blob.update(v, pos, fwd); stage.follow(pos); sound.update(v, G.paused); stage.render(); hud.update(rdt, input.any || G.demo); };
  function loop(now) { requestAnimationFrame(loop); const d = Math.min((now - last) / 1000, .1); last = now; if (d > 0 && !G.manual) G.frame(d); }
  addEventListener('resize', () => stage.resize()); document.addEventListener('visibilitychange', () => { last = performance.now(); });
  await tick('Compiling shaders'); window.__game = G; G.frame(1 / 60); $('load').classList.add('gone'); last = performance.now(); requestAnimationFrame(loop);
}
const run = d => boot(d).catch(e => { console.error(e); $('msg').textContent = 'This could not start: ' + e.message + '. It needs WebGL2 and WebAssembly, so try a current desktop browser with hardware acceleration on.'; });
window.claude?.hot?.ready ? window.claude.hot.ready(run) : run(window.claude?.hot?.data);
