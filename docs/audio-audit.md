# HusarzSouls sound audit

Reviewed against main at `624a5d7`. The update adds 22 cues across six groups. The 24 mono WAVs total 2.29 MB. The game plays local files without an ElevenLabs account or network request to the provider.

## Findings and changes

| Area | Finding | Change |
| --- | --- | --- |
| Combat | Procedural effects handled attacks, defense and Soul Lance. | Separate swing, hit, parry, block, heavy release and lance sounds. The combo finisher also uses the heavy cue. Heavy hits use a lower pitch. |
| Characters | Movement had no footfall cue. | Steps follow distance traveled after collision resolution. Guard walking has a shorter stride. The knight also has a roll, pain grunt and flask sound. |
| Enemies | Windups had no distinct warning and deaths shared a centered sound. | Zombies, Hollow Elders and bosses signal the start of windup at their position. Boss phase two raises the warning pitch. Death uses the defeated enemy's position and a pitch based on type. Boss warnings and deaths alternate between two takes each. |
| NPCs | The sanctuary used synthesized voice-like sounds. | Halvar hums, Vespera exhales and Torin chuckles. Proximity, distance attenuation and cooldowns govern the greetings. |
| World | The base wind bypassed the spatial pause control. | Wind and the central bonfire fade with the spatial bus. The fire tracks distance to the hearth. Directional gusts and hazard crackle remain procedural. |
| Game UI | Equipping items and unlocking achievements sounded like spending money. | Menus, practice controls, equipment and achievements use a confirmation click. Buying and selling use coins. Target lock has a distinct metal snap. |

## Playback and source files

- [Cue manifest](../src/audio/effectFiles.js) lists the paths and ElevenLabs Sound Effects v2 generation IDs. The source batch yielded one take per cue plus two alternates. All files use 44.1 kHz, 16-bit mono PCM. One-shots have trimmed starts and short fades. Wind and fire use overlapping crossfades at the loop boundary.
- [SoundBank](../src/audio/SoundBank.js) loads up to four files concurrently and caches decoded buffers for the existing AudioContext. The browser uses fetch. Packaged Electron uses XMLHttpRequest for local files. The bank caps simultaneous sampled one-shots at 16, separate from the two loops and the existing per-frame event budget.
- [CombatAudio](../src/audio/CombatAudio.js) keeps existing synthesized cues available during loading or on a failed decode. Missing footsteps are skipped. A missing warning uses a spatial groan. No event is replayed when a late download finishes. The adaptive music and the other synthesized effects are unchanged.
- Mute stops sampled one-shots and fades the master. Pause and death fade spatial audio while menu feedback remains available. The first browser gesture unlocks audio.
- Seven vehicle WAVs in the root of `public/assets/audio` have no references in the game code reviewed. They were left in place.

## Verification and release checks

Run `node --test tests/*.test.js`, `npm run lint` and `npm run build`. The tests cover WAV headers and headroom, caching and failed loads, playback limits, panning, alternation, mute cleanup and a single warning per interrupted windup.

In Chromium, an instrumented Web Audio check exercised all 22 cues and verified spatial pause, mute and resume. A production build check loaded all 24 files and played confirmations on entering practice and selecting the Elder.

Before release, check the packaged Electron build, listen to a crowded wave on headphones and speakers, and verify attribution and commercial-use rights under the ElevenLabs plan used for generation. The game still has a shared mute control. The sampled voice cap does not cover every procedural effect.
