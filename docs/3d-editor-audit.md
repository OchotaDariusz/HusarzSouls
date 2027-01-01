# Husar Souls 3D editor audit

Reviewed the studio, renderer, model handoff and vertex painter from `c1e4239`. Open **Developer Tools → 3D Editor** on the title screen to inspect the current slot.

## Findings and changes

| Priority | Observed behavior | Change |
| --- | --- | --- |
| High | Opening the editor synchronized focus while the dialog was still hidden. The editor could inherit the background's inert state. | Show the dialog before activating focus management. Keep gameplay shortcuts out of the editor. |
| High | Close, reload, proxy, import and target selection could drop a draft without warning. Several quick transforms also missed batch export. | Track unapplied transforms, names, imports, proxies and paint. Confirm before replacement and restore the target selector on cancellation. |
| High | A drag across parts captured just the first mesh. Multi-part fills and resets had no undo. | Store one undo entry per gesture, with pre-edit colors, material flags and related detail levels. Use **Ctrl/Cmd + Z** in the painter. |
| High | The picker intersected the rest pose while painting estimated a separate skinned pose. Nonuniform scale distorted the brush. | Pick and paint against rendered vertices. Measure brush distances in world space. A missed stroke leaves the model unchanged. |
| Medium | A stationary skeleton overlay stayed behind when the model moved. A narrow viewport distorted the camera. | Refresh helpers on transform changes and reframe when the viewport changes size. |
| Medium | Small inspector labels, short screens and narrow viewports made editing difficult. | Increase text and control sizes, keep the inspector scrollable and put the viewport first on narrow screens. |

## Boundaries and verification

- **Apply** changes a game slot in the running session. **Export** produces a separate copy. Bone posing is a preview and resets before export.
- Undo covers paint operations. Geometry and rig rebuilds clear paint history because they can replace the affected meshes. History retains up to 18 gestures with a 32 MiB target, allowing one larger gesture.
- Run `node --test tests/editor-imports.test.js tests/editor-paint.test.js` for model isolation, import validation, picking, paint and undo.
- For a visual regression check, move the knight on X with Bones enabled, cancel a target change, fill and undo the mesh, then resize the window. The skeleton should track the knight and the editor should remain operable without horizontal scrolling.
- Very large imported meshes still require a triangle scan for picking. Test representative production assets before setting size limits. Animation authoring and persistent mesh editing remain outside the model editor.

## Open World spawn zones

Choose a battleground on the title screen, then open **Developer Tools → 3D Editor → Spawn Zones**. The map uses metres with north along negative Z. Click to add a zone, drag its number to move it, or use the numbered list and coordinate fields. The 10 m grid shows the ward, loaded obstacles and the full map’s hazard layout. Shaded areas exclude these blockers and the wall margin. Runtime checks also account for nearby enemies and obstacles loaded later.

- Each map stores up to 24 circular zones on this device. Each zone has a radius, enabled flag, interval (1–300 game seconds) and living limit (1–24). Select one or more enemy types. Each spawn randomly picks one eligible type with equal probability. To replace the last type, check its replacement first.
- Types in the same zone share its timer and living limit. Overlap separate zones for independent rates. Moving enemies still count against their original map and zone. Existing single-type layouts work without editing.
- **Apply & save** restarts the timers. The first spawn waits for the full interval. The map limit (0–24) counts all living roamers. Lower limits prevent new arrivals and leave current fights intact. The ward pauses timers. Spawns need clear ground 15–50 m from the player and only one boss can be alive. While a boss is present, mixed zones can still spawn their non-boss types.
- On **Thornwatch Road**, keep an enabled boss-only zone centred inside the dashed guard ring. The closest eligible zone to (0, 68) supplies the gate guard. Selecting both boss types randomizes the guard. Adding a regular or elite type makes that zone ineligible to guard the gate.
- With custom zones enabled, a zero map limit or no enabled zones stops new spawns. Uncheck **Use custom zones** to restore random encounters without deleting zones. **Reset to defaults** clears the layout when saved. Neither mode affects waves or practice.
