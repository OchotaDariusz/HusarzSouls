# Husar Souls project audit

Baseline [ade9d50](https://github.com/OchotaDariusz/HusarzSouls/commit/ade9d502f7b2c2b4239292a90a2437fa392512d7) includes the Open World spawn editor, layout files and named presets. The review followed [AGENTS.md](../AGENTS.md) across the game, rendering layer, asset tools, interface, audio, storage, desktop shell and delivery configuration.

## Findings and fixes

| Area | Finding | Change |
| --- | --- | --- |
| Simulation and input | Menus left the simulation clock and scene renders running. Parry timing used wall time. | Poll menu input while paused. Freeze simulation and combat samples. Redraw on viewport, graphics, equipment or asset changes. Use simulation time for parries and wave breaks. |
| Encounters | A map change from inside the tower could keep the camera locked on a disposed Regent. Practice resets could leave an attack pending or keep phase two stats. | Clear locks, tethers and combat samples when replacing the roster. Preserve outdoor fights and their original zone IDs. Restore practice bosses to phase one and cancel strikes. |
| Combat feedback | The effects budget counted actors before checking how many rings they used. Any boss could earn Prelate Slayer. | Reserve the ring budget for attack and stagger cues before adding nearby auras. Track Prelate kills separately and honor previous unlocks. |
| Saves and terrain | Blocked storage could interrupt startup. Corrupt death entries could break the summary. Restored wave numbers drove work beyond the final terrain ring. | Fall back to session records, validate death history and Soul Echo data, and stop terrain and minimap loops at the map edge. Keep existing storage keys. |
| Rendering | Static transforms invalidated subtrees. Shared materials were synchronized repeatedly. Attribute replacements with the same version could leave stale data. | Compare transforms, update shared materials once per traversal, retain unchanged shader bindings, detect buffer replacements and retire unused layouts. |
| HUD and audio | The minimap repainted static scenery every frame. Spatial audio sorted all trees and fires to select a few emitters. | Cache terrain while redrawing actors, hazards and markers. Invalidate on layout or obstacle changes. Scan for the nearest wind source and reuse five fire slots. |
| Models and painting | The Regent was missing in two selectors. Texture filenames could pick the wrong target or channel. Preview shaders could stack or alter live materials. | Expose the Regent, fix filename matching, reject invalid manifest roots, isolate preview materials and retain original shader callbacks. Include parked patrols when editing inside the tower. |
| Spawn editor | Clearing a coordinate and pressing Tab silently removed the draft zone. | Restore invalid numeric fields, show the validation message and preserve the draft. Zero remains valid for the population limit. |
| Build and desktop | The environment template asked for unused credentials. | Document local asset loading and the Electron development URL. Retain the lockfiles, sandbox settings, relative Vite base, Cloudflare previews and CI workflow. |

## Measurements

These are component measurements on one Linux host. They do not predict frame rates on players' hardware.

| Workload | Baseline | Updated |
| --- | ---: | ---: |
| Full Ash Citadel scene synchronization, median CPU time | 9.13 ms | 1.01 ms |
| Unchanged transform setters per traversal | 3,663 | 0 |
| Standard material updates per traversal | 1,060 | 47 |
| Thornwatch minimap, median time per draw | 0.254 ms | 0.070 ms |
| Scene render requests over 40 idle paused frames | 40 | 0 |
| Visible rings for 24 elite windups | 72 | 24 |
| Visible attack warnings for those windups | 24 | 24 |

- Run `node tools/benchmark-scene.mjs` after installing dependencies. For comparison, copy the same script into the baseline checkout's `tools/` directory. It warms up 30 times, times 100 traversals, then counts calls separately. It uses real PlayCanvas transforms and a null graphics device with stub render components. GPU drawing and texture upload are excluded.
- The Chromium canvas sample used a 300 × 300 minimap with 209 obstacles including 138 trees. Seven alternating batches of 120 draws included a final pixel read per batch. A static frame comparison found channel differences of at most 5 on a 0–255 scale after compositing the cached layer.
- The scripted browser run counted calls to the compositor after the pause menu settled. Most draws were intercepted to isolate simulation behavior. A separate rendered tower frame showed the knight, throne room, door prompt and minimap. The elite roster case is covered by `tests/vfx-limits.test.js`.

## Verification and limits

- A clean Node 24 installation passed 115 tests, up from 94 on the baseline, plus `npm run lint`, `npm run build` and JavaScript syntax checks. The TypeScript configuration leaves `checkJs` off. `npm audit` reported zero known vulnerabilities.
- Scripted Chromium sessions exercised practice target selection, refill and reset, pause and resume, a narrow viewport resize, the guard, tower entry, the Regent's seated pose and approach, and switching to the Highlands while locked on. Placement and guard defeat were scripted. The camera released the Regent and four outdoor patrols remained. Web Audio was running and combat playback paused independently of menu sounds.
- The editor showed the Regent with 65 bones and 16 clips. Reimport, GLB export and reset restored the model with 16 clips. A separate browser fixture using the spawn editor and native storage retained all four zones after a cleared coordinate, preset save, edit, reload and apply.
- The unpacked Linux Electron build loaded the manifest and Regent GLB from the packaged app, reached 100% loading and toggled fullscreen through the preload bridge. The headless test launcher used a sandbox override. The shipped Electron settings remain unchanged.
- Manual combat balance, listening on physical speakers, physical controllers, GPU performance across devices and Windows and macOS packaging remain unverified. The optional remote font was unavailable during the browser run, so the interface used fallback fonts.
