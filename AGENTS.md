# Agent guidelines for Husar Souls

These instructions apply throughout [OchotaDariusz/HusarzSouls](https://github.com/OchotaDariusz/HusarzSouls). The game is **Husar Souls**. Keep the repository spelling, npm package name `husar-souls` and Cloudflare project name `husarzsouls` distinct.

Husar Souls is a third-person dark fantasy action game for browsers and Electron. It uses PlayCanvas through a local rendering layer, a DOM interface and Web Audio. Players choose a knight, fight waves, practice combat or explore the open world. The game also includes a 3D asset editor and a spawn editor.

## 1. Start here

Check `git status --short --branch` and read the relevant tests before editing. Preserve unrelated work. Use **Node.js 24** to match `.github/workflows/ci.yml`. Run commands from the repository root.

| Task | Command |
| --- | --- |
| Clean web or CI install in a POSIX shell | `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` |
| Install for desktop development | `npm ci` with the skip variable unset |
| Start Vite on port 3000 | `npm run dev` |
| Run a focused test | `node --test tests/tower-road.test.js` |
| Run the full CI checks after installation | `node --test && npm run lint && npm run build` |
| Build and serve locally through Wrangler | `npm run preview` |
| Start the Electron development workflow | `npm run electron:dev` |
| Build and launch the packaged web files in Electron | `npm run electron:start` |
| Create an unpacked desktop distribution | `npm run electron:pack` |

`npm run lint` runs `tsc --noEmit`. The configuration targets ES2022, includes `src`, allows JavaScript and sets `checkJs: false`. A successful run gives limited coverage of JavaScript. Run the tests and exercise changed behavior. There is no `npm test` script or ESLint task.

## 2. Find the owner of a change

| Location | Responsibility |
| --- | --- |
| `index.html`, `src/main.js` | Page structure, initialization, input, simulation loop, camera, transitions and connections between systems |
| `src/engine/index.js`, `src/engine/pc*.js` | PlayCanvas facade, math, scene graph, geometry, materials, loaders, rendering and post-processing |
| `src/scene/` | Maps, arena geometry, character rigs, equipment, animation, enemies and boss profiles |
| `src/systems/` | Combat calculations, gear, run records, encounters, spawn rules, tower progression, gamepad input and effects budgets |
| `src/assets/` | Asset registration, rigging, level of detail, model checks, painting, history and archive export |
| `src/audio/` | Sound bank, combat mix, playback, cue paths and Thornwatch ambience |
| `src/ui/` | HUD, character and gear screens, field ledger, loading and editor controls |
| `public/assets/` | Shipped models, images, sounds, manifest and browser asset loader |
| `electron/` | Desktop entry point, preload bridge, icon and development launcher |
| `tests/`, `tools/` | Node test suites, headless fixtures and offline asset processing |

Keep orchestration in `main.js`. Put reusable rules in the owning module and pass dependencies through factory arguments or callbacks. Avoid importing the entry point from a subsystem. Keep code used by headless tests importable without a live browser, GPU or audio context.

## 3. Code and documentation

- Use ES modules with explicit relative file extensions. Keep the existing CommonJS boundary in `electron/main.cjs` and `electron/preload.cjs`.
- Follow nearby formatting. Game modules generally use two spaces, single quotes, semicolons and `const` or `let`. Use PascalCase for classes, camelCase for functions and UPPER_SNAKE_CASE for shared constants.
- Match local file conventions such as `CombatProfile.js`, `effectFiles.js` and `combat-profile.test.js`. Avoid unrelated renames or formatting changes.
- Document exported contracts with JSDoc where inputs, return values, units, ownership or side effects need explanation. Distinguish seconds, milliseconds, normalized clip progress and world coordinates. Explain why a timing or compatibility constraint exists.
- Keep stable identifiers for maps, equipment, model slots, saved settings and audio cues. Validate imported or persisted data, handle missing fields and test migrations before changing stored formats.

## 4. Gameplay and animation

- Use simulation time for combat, cooldowns and spawning. Respect pause, hit-stop, slow motion, death and reset. Avoid wall-clock callbacks that can survive a map or mode change.
- Check `CombatProfile.js`, `HeavyCombatCurve.js` and `ArmorySystem.js` when changing damage or equipment. Keep previews, stamina costs, actual damage and HUD feedback consistent.
- Trace a new enemy action through `CultistEnemyManager.js`, `EnemyAnimation.js` and the audio callbacks. Trigger damage and impact audio from the same contact event. A canceled windup must produce no strike. A dodge can still leave an audible swing.
- Preserve the distinction between wave, practice and open-world encounters. Check `SpawnZones.js` for current limits and validation. Match editor controls to the same rules as runtime spawning.
- Map IDs are `citadel`, `highlands`, `tower` and `volcano`. See `WorldMaps.js` for display names. Keep the open-world Thornwatch route, guard, tower door and interior encounter consistent.
- The Gilded Regent belongs to the throne room. Keep outdoor enemies suspended inside. Check the seated pose, approach trigger, rise, sweep, half-health transition, slam, death, exit and re-entry. Reset the encounter on a new run.

## 5. Rendering, assets and performance

Use `src/engine/index.js` for scene operations. The local `THREE` alias in game modules refers to the PlayCanvas facade. Check its actual implementation before relying on a method from another engine. The renderer wraps `pc.Application` and uses GLSL post-processing. Verify visual changes in a browser.

- Reuse vectors, matrices, buffers and pooled effects in hot loops. Keep decoding, network requests and expensive scene traversal out of per-frame input and combat paths. Profile before optimizing.
- Respect `VfxBudget.js`. Release owned meshes, materials, event listeners and audio nodes on teardown. Keep shared templates, geometry and textures available to other instances.
- For model changes, check `public/assets/asset-manifest.json`, `public/assets/external-asset-loader.js` and `src/assets/GameAssetManager.js` together. Verify scale, facing, grounding, textures, clip names, skeleton cloning and equipment sockets.
- Keep missing-asset fallbacks usable. Confirm editor previews and paint undo leave live rigs and other instances untouched. Test import, reset and export for affected model types.
- Use relative asset paths compatible with Vite's `base: './'` and Electron's `file:` loading. Commit required runtime assets. Keep intermediate generations, credentials and temporary download links out of the repository.

## 6. Sound and interface

Register sampled effects in `src/audio/effectFiles.js` with paths relative to `public/assets/audio/`. Use mono 44.1 kHz, 16-bit PCM WAV with headroom for the current sample bank. Keep source take IDs where available. Use `CombatMix.js` for gain and rate, `CombatAudio.js` for event playback and `SoundBank.js` for caching, variation and timing. Check both normal speed and slow motion. Verify ambience across the road, tower entrance and return trip.

Read [DESIGN.md](DESIGN.md) before UI work. Check the styles loaded by `index.html`, especially `src/style.css`, `src/ui/interface.css` and `src/ui/FieldLedger.css`. Keep enemy telegraphs visible, preserve keyboard and controller navigation, and test narrow layouts. Review [the editor audit](docs/3d-editor-audit.md) and [the audio audit](docs/audio-audit.md) as historical context. Verify current behavior in source and tests.

## 7. Tests and verification

Use `node:test` with `node:assert/strict`. Add regression coverage in `tests/*.test.js`. Prefer deterministic inputs, injected random functions and simulated time. Reuse `tests/headless-arena.js` for arena behavior. For example, a combat boundary test can use the actual exported threshold.

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { getHeavyChargeTier, HEAVY_SUNDER_THRESHOLD } from '../src/systems/HeavyCombatCurve.js';

test('a heavy attack becomes sunder at the threshold', () => {
  assert.equal(getHeavyChargeTier(HEAVY_SUNDER_THRESHOLD - 0.001), 'cleave');
  assert.equal(getHeavyChargeTier(HEAVY_SUNDER_THRESHOLD), 'sunder');
});
```

Run focused tests during development, then the full CI sequence. For visual or sound changes, check a real session and report what you observed. Distinguish scripted state changes from manual play. For desktop changes, also verify packaged asset loading and the affected preload actions.

## 8. Dependencies and delivery

The following versions are the direct resolutions at this update. Use `package.json` for allowed ranges and the lockfiles for exact installations.

| Group | Packages |
| --- | --- |
| Game and build dependencies | `playcanvas` 2.25.0, `vite` 8.4.6, `@dimforge/rapier3d-compat` 0.21.0, `react` and `react-dom` 19.3.1 |
| Compiler and types | `typescript` 7.1.2, `@types/node` 24.19.5, `@types/react` 19.3.4, `@types/react-dom` 19.3.0 |
| Desktop and deployment | `electron` 45.8.3, `electron-builder` 27.0.0-alpha.18, `wrangler` 4.177.0 |

- Prefer existing project utilities. Check actual imports before assuming a declared package drives gameplay or UI.
- CI installs from `package-lock.json`. The project also tracks `bun.lock` and its pre-scripts can fall back to Bun. Refresh both locks after dependency changes, review overrides and install-script permissions, then validate a clean npm install. Retain the pinned desktop builder unless testing a packaging change.
- Vite writes `dist/`. Electron Builder writes `release/`. Keep generated output, `node_modules/`, Wrangler state and local environment files out of commits.
- Keep Electron sandboxing and context isolation enabled, Node integration disabled and the preload bridge narrow.
- `wrangler.jsonc` serves `dist/` with single-page fallback. Preserve the `previews` configuration. `npm run preview` runs locally. `npm run deploy` publishes to Cloudflare and requires a deployment request.
- Review `git diff --check` and staged files. Keep commits focused. Describe player-visible changes, validation and remaining limitations in the PR. Report local checks and GitHub checks separately. Merge or publish only when requested.

## References

[Repository](https://github.com/OchotaDariusz/HusarzSouls) · [Issues](https://github.com/OchotaDariusz/HusarzSouls/issues) · [PlayCanvas API](https://api.playcanvas.com/engine/) · [Node test runner](https://nodejs.org/docs/latest-v24.x/api/test.html) · [Vite](https://vite.dev/guide/) · [Electron security](https://www.electronjs.org/docs/latest/tutorial/security)
