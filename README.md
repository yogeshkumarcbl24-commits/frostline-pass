# Frostline Pass

Run: `npx serve .` in this folder (ES modules need a web server), then open the printed address. Three.js r170 and Rapier 0.14 load from jsDelivr.

| File | Job |
|---|---|
| `src/config.js` | every physics, tyre, camera, light, post and VFX constant, plus live slider values |
| `src/main.js` | boot, 120 Hz fixed-step loop, interpolation, laps |
| `src/vehicle.js` | Rapier body, ray suspension, tyre model, AWD drivetrain, assists, demo driver |
| `src/track.js` | road spline, terrain, surface mask, guardrails, instanced props |
| `src/story.js` | story mode: chapters, dialogue, checkpoints, rival, scoring, menus and saved progress |
| `src/shaders.js` | road, slope/triplanar terrain and pine shaders, height fog |
| `src/textures.js`, `src/noise.js` | generated PBR tiles and noise |
| `src/car.js` | procedural coupe, paint, glass, lamps, wheels |
| `src/stage.js` | renderer, sky, PMREM, sun shadows, bloom, god rays, FXAA |
| `src/effects.js` | pooled particles, snowfall, tyre tracks, contact shadow |
| `src/camera.js`, `src/input.js`, `src/audio.js`, `src/hud.js` | chase/hood/bumper camera, controls, sound, HUD and sliders |
