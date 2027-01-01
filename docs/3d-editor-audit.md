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

- Each layout stores up to 24 circular zones. Each zone has a radius, enabled flag, interval (1–300 game seconds) and living limit (1–24). Select one or more enemy types. Each spawn randomly picks one eligible type with equal probability. To replace the last type, check its replacement first.
- Types in the same zone share its timer and living limit. Overlap separate zones for independent rates. Moving enemies still count against their original map and zone. Existing single-type layouts work without editing.
- **Apply & save** restarts the timers. The first spawn waits for the full interval. The map limit (0–24) counts all living roamers. Lower limits prevent new arrivals and leave current fights intact. The ward pauses timers. Spawns need clear ground 15–50 m from the player and only one boss can be alive. While a boss is present, mixed zones can still spawn their non-boss types.
- On **Thornwatch Road**, keep an enabled boss-only zone centred inside the dashed guard ring. The closest eligible zone to (0, 68) supplies the gate guard. Selecting both boss types randomizes the guard. Adding a regular or elite type makes that zone ineligible to guard the gate.
- With custom zones enabled, a zero map limit or no enabled zones stops new spawns. Uncheck **Use custom zones** to restore random encounters without deleting zones. These settings affect only Open World.

### Named presets

Choose **Save preset** to keep a copy of the current draft on this device. Enter a name of up to 40 characters. Names are unique within each map, ignoring case and extra spaces. You can use the same name on other maps.

Select a preset from **Map presets** to inspect its zone count and population rules. Selection alone leaves the draft unchanged.

| Action | Effect |
| --- | --- |
| **Load** | Opens the preset as a draft. Confirm before replacing unapplied edits. Choose **Apply & save** to activate it or **Save as default** to make it the map default. |
| **Update** | Replaces the selected preset with the current draft after confirmation. Use **Save preset** to keep both versions. |
| **Rename** | Changes the selected preset’s name and keeps its layout. |
| **Delete** | Removes only the selected preset after confirmation. The draft, applied layout and default stay intact. |

Presets survive ordinary saves and **Restore built-in**. To transfer a preset, load it and choose **Export layout**. On the other device, select the same map, import the file and choose **Save preset**. The JSON file contains a single layout and excludes the preset name and collection.

### All-map backups

**Export all maps** saves one JSON file with every map’s named presets and personal or built-in default, including maps with no presets. Save any draft as a preset first. Active encounters, the last applied layout and unapplied edits stay on the device.

**Import all maps** validates all four collections before opening a review. Choose a mode for each map independently.

- **Merge** adds new names. Resolve each duplicate and the map default separately using the controls below.
- **Replace entire collection** uses that map’s file contents, even if its preset list is empty.
- **Skip this map** leaves its saved presets and default alone.

Check the summary at the bottom, then select **Import**. Cancel or Escape discards every decision. The editor checks selected maps for changes since the review opened and attempts to roll back earlier writes if storage fails. To activate an imported setting, load the preset or default and choose **Apply & save**.

The version 1 format `husar-souls/all-map-presets` stores a `maps` array with exactly one entry per battleground. Each has a `mapId`, `presets` and `mapDefault`. The 16 MiB limit applies to the whole file. Device storage limits also apply.

### Collection backups

**Export collection** downloads every named preset and the map default to one JSON file. The draft and last applied layout are separate. Save a draft as a preset first to include it.

On the destination device, select the same battleground and choose **Import collection**. Review the counts and select an import mode. Cancel or press Escape to leave the map unchanged.

- **Merge** adds new names and keeps local presets missing from the file. Identical layouts under the same name appear only once. Matching ignores case, extra spaces and differences in Unicode normalization.
- For each name with different settings, expand **Compare settings**. Choose **Keep saved** (the initial choice), **Use imported** or **Keep both**. The preview shows the unique name of each imported copy. Rename it later if needed.
- If the defaults differ, choose **Keep saved** or **Use imported** separately for the map default. A built-in default removes a personal default when selected.
- **Replace entire collection** discards every local preset and uses the file’s default. Export a backup first if you need to keep those settings.

The draft and active encounters stay unchanged. Choose **Load default** or select a preset and choose **Load**, then **Apply & save** to activate it.

Collection files use `husar-souls/spawn-presets` version 1 with a `mapId`, a `presets` array of name and settings pairs, and `mapDefault` containing a layout or `null` for the built-in default. The file limit is 16 MiB. Device storage limits also apply.

### Layout files and map defaults

| Action | Effect |
| --- | --- |
| **Export layout** | Downloads the current draft, including unsaved edits and disabled zones. Leaves the active game and saved default unchanged. |
| **Import layout** | Validates the file for the selected battleground, then previews it as a draft. You can cancel replacement of unsaved edits. |
| **Apply & save** | Uses the draft for future spawns. The last applied layout loads when you return to this map. |
| **Save as default** | Applies the draft and keeps a separate personal default for this map on this device. Later ordinary saves preserve that default. |
| **Load default** | Previews the personal default, or the built-in layout if none is saved. Choose **Apply & save** to activate it. |
| **Restore built-in** | After confirmation, removes this map’s personal default and active edits. Restores the game’s original settings immediately, including Thornwatch’s patrols on approach. |

Each file covers one map. Select the same battleground on the destination device before importing. Personal defaults stay on the device. To copy one, load it, export it, then import it on the other device and choose **Save as default**.

Version 1 uses the map IDs `citadel`, `highlands`, `tower` and `volcano`. Files are limited to 64 KiB. For example, this Ash Citadel layout can spawn two living enemies in a single zone.

```json
{
  "format": "husar-souls/spawn-zones",
  "version": 1,
  "mapId": "citadel",
  "settings": {
    "custom": true,
    "limit": 2,
    "zones": [
      {
        "id": 1,
        "types": ["cultist", "eliteElder"],
        "enabled": true,
        "x": 26,
        "z": 0,
        "radius": 12,
        "interval": 10,
        "limit": 2
      }
    ]
  }
}
```

Use whole metres for coordinates and radii, and whole game seconds for intervals. The importer validates the entire file before replacing the draft. Unknown enemy types, duplicate zone IDs, invalid limits and coordinates outside the map cause an error. The file excludes living enemies, countdowns and other maps’ layouts.
