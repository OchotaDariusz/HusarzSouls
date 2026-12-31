# Design System: Husar Souls

Use this brief to generate screens for the dark-fantasy action RPG in **OchotaDariusz/HusarzSouls**. The visual reference is the interface merged in `089b9df`. The type pairing, split title composition and narrow-screen rules below are design directions for new Stitch screens. Keep the game’s existing names, actions and data.

## 1. Visual Theme & Atmosphere

Picture a field ledger opened beside a dying fire. A thin brass rule catches the light along the edge of a charcoal panel. Pale lettering, etched equipment silhouettes and aligned numbers do most of the work. Save the richest detail for the world beyond the interface.

- **Combat** — Density 4/10, variance 6/10, motion 3/10. The player should see an enemy start a swing even while checking stamina. Leave the central half of the arena clear.
- **Character and gear** — Density 8/10, variance 5/10, motion 2/10. Put the equipped kit on the left and the consequences of changing it on the right. Keep comparisons visible while browsing.
- **Title and sanctuary** — Density 4/10, variance 7/10, motion 4/10. Give one battleground silhouette or merchant emblem room to breathe. Use the same brass rules and ink surfaces throughout.

## 2. Color Palette & Roles

Use a single interactive accent. Restrict resource and rarity colors to game information. A rare item still uses the brass selection mark.

| Token | Color | Role |
| --- | --- | --- |
| Ash ground | `#0D0C11` | Full-screen backdrop and deepest recesses |
| Blackened steel | `#100F14` | Menu surface, meter track and primary button text |
| Raised iron | `#201F25` | Hovered row and recessed inspection panel |
| Etched line | `#CAA36254` | Decorative 1px rules only |
| Bone | `#EBE2D3` | Primary text and readable icon strokes |
| Worn silver | `#B8B2A6` | Secondary labels, units and inactive controls |
| Antique brass | `#EAC782` | Sole action accent, selection, focus and final totals |
| Bloodstone | `#FFADA2` | Vitality, damage taken and losses |
| Soul mist | `#9EE7EF` | Soul meter and active effect values |
| Sage | `#B0ECAD` | Stamina and positive comparison values |

The game currently uses `#F3CF85` for its accent. Use the more muted Antique brass above for new Stitch compositions. Keep the same hue for focus and selection. Use an opaque backing under text in bright lava scenes.

**Rarity** uses the armory’s exact data colors on a small icon rim and a written tier label. Common uses `#B8B2A6`, Uncommon `#5CE08E`, Rare `#56CFFF`, Epic `#C77DFF` and Mythic `#FFB838`. Never tint a whole panel by rarity. Include the rarity name, tier and equipped state even in grayscale.

## 3. Typography Rules

| Purpose | Typeface | Size / line height | Treatment |
| --- | --- | --- | --- |
| Title wordmark | Fraunces 650 | clamp(2rem, 5vw, 4rem) / 1.05 | Tight capitals, −0.02em tracking |
| Screen heading | Satoshi 700 | clamp(1.25rem, 2vw, 1.75rem) / 1.15 | Sentence case, −0.015em tracking |
| Item name and section heading | Satoshi 700 | 1rem (16px) / 1.25 | Bone, wrap long prefixes naturally |
| Body and tooltips | Satoshi 500 | 1rem (16px) / 1.5 | Maximum 65ch, minimum 14px on compact screens |
| Combat labels | Satoshi 700 | 0.875rem (14px) / 1.2 | Short uppercase labels, 0.04em tracking |
| Quantities, costs, timers and keycaps | JetBrains Mono 600 | 0.875rem (14px) / 1.3 | Tabular figures, right aligned, fixed unit spacing |

Reserve the display face for the game title. Use sans-serif headings in the ledger. Keep all dense numerical content monospaced. Preserve the precision of the gameplay value. Use a true minus sign for losses, a plus sign for gains and an em dash for unchanged modifiers.

## 4. Component Stylings

### Entry and navigation

- **Title** — Left-align HUSAR and SOULS with a small, type-height cropped helm emblem between the words. Put the selected battleground illustration in a separate right-hand region. List Ash Citadel, Highland Wilds and Caldera Depths as selectable rows with the existing map glyphs. The primary action uses the selected map’s entry label. Keep Practice Mode, Settings, Records and Deaths secondary.
- **Pause menu** — Keep the screen title, wave, spendable Souls and Close visible. Order tabs as Stats, Gear, Skills, Quests and Menu. Highlight the active tab with a brass underline. Records returns to its originating screen. Preserve the last focused control when closing a subview.
- **Actions** — Use 2px corners, a 1px keyline and 12px horizontal padding. Fill one primary action with brass. Use outline buttons for alternatives. Hover raises the surface one shade. Keyboard focus adds a 2px brass outline with a 2px gap. Press moves the label down 1px. Disabled actions show the reason alongside them.

### Combat HUD

- **Upper left** — Stack Vitality, Soul Meter and Stamina in that order. Use a 14px health track and 9px secondary tracks. Align current and maximum values. Mark the selected skill cost and roll threshold with narrow ticks. At or below one quarter health, show Critical. Show No roll only below the actual roll threshold.
- **Upper right** — Anchor the circular minimap above the wave objective. During preparation, replace the combat objective with the countdown and available bonfire actions. Show practice controls only during training.
- **Bottom edge** — Put Estus and charges on the left, four fixed skill slots in the center and spendable Souls on the right. Distinguish the Soul casting meter from the Souls purse in all labels and icons.
- **Skill slots** — Keep Soul Cleave, Quicksilver Rush, Aegis Bastion and Soul Lance in that order. Each 76 × 58px slot holds a 32px glyph, input hint and live cost. Mark selection with a brass top edge. Strike through an unaffordable cost while leaving the skill selectable. Show cast progress only during an actual cast. Show remaining buff time separately.
- **Combat feedback** — Show the latest hit, block or hazard loss beside health for 1.05s. Suppress the critical label while space is occupied. List active Rush, Bastion and Soul Shatter effects with remaining time. Reveal absorption only on gain. Reserve a separate 3.4s loot notice for boss or elite drops. Place boss health and stun above the skill strip and label the riposte window explicitly.

### Character, gear and merchants

- **Stats** — Show the six worn slots in order of main hand, helm, chest armor, shield, gauntlets and greaves. Each row has an etched glyph, slot, rarity, tier and full item name. Selecting it opens Gear on that item and filters to its slot. Existing saves always populate these slots.
- **Ledger** — Put current Vitality, Soul, Stamina and Estus above a table with Attribute, Base, Gear, Effects and Total. Align decimal places and emphasize Total. Gear and Effects show changes after caps. Identify percentage-point differences. Show First slash explicitly because damage varies across the combo. Include the active effects that explain temporary changes.
- **Inventory** — Keep Weapons and Armor filters, armor slot filters and Default, Tier, Rarity and Name sorting. Preserve selected item identity across sorts. Present rune, prefix and description in the inspection pane. Use Before and After columns with directional marks for changes. Inspecting the equipped item shows its attributes once.
- **Workshops** — Show the price, balance after purchase, success chance where applicable and any shortfall before confirmation. For merging, identify both the kept weapon and the permanently consumed sacrifice. Default focus to Cancel on destructive confirmation.
- **Tooltips** — Reuse item content on hover and focus. On touch, tapping selects and reveals the persistent detail pane. Equip requires a separate action. Keep actionable information out of hover-only surfaces.

### Shared states

Use thin dividers between related rows. Reserve a single shadow of 0 12px 32px in `#0D0C1180` for modal elevation. Keep the art behind it dim and recognizable. Give inputs a label above, the current value beside the control and an inline error below. Match loading skeletons to final layout dimensions. Use real progress for asset loading. When a filter is empty, name the filter and explain how to clear it. Show the merchant’s actual failure reason and retain the selection.

## 5. Layout Principles

Use CSS Grid and a 4px spacing unit. Separate icon and label by 8px, rows by 8px, groups by 16px and major sections by 24px. Use a minimum full-screen height of 100dvh and respect safe-area insets.

| View | Wide layout | Compact behavior |
| --- | --- | --- |
| Title | 5:7 split within 1200px | Stack the emblem, destination list and primary action below the title |
| Character | 34% loadout and remaining space for the ledger | Stack equipment above stats. Group each attribute with its four values if columns become crowded |
| Gear and workshops | 39% list and remaining space for inspection | Stack filters, bounded list, details and action. Keep confirmation reachable by scrolling |
| Skills, quests and records | Prioritize the selected skill or current objective | Use one ordered list. Expand details in place |

Cap pause panels at 1080 × 780px and 96vw × 94dvh. Anchor the HUD with clamp(14px, 1.5vw, 32px) edge spacing. Use a shared grid for HUD regions and keep text, artwork and controls in separate cells.

Below 768px, collapse every content grid to one column and replace desktop tabs with one section selector. Keep combat shortcuts in a single control strip and move the flask and purse to a separate row. At heights below 640px, reduce ornament and vertical padding first. Allow internal vertical scrolling. Never hide the selected item, its cost or the close action. Keep interactive targets at least 44 × 44px.

## 6. Motion & Interaction

- Use a spring with stiffness 100 and damping 20 for selection and panel entry. A CSS fallback uses 160ms ease-out with 3px vertical travel. Stagger the first six newly opened rows by 18ms each. Skip the cascade on sort, selection and live updates.
- Give active timed effects a looping 2.4s opacity change from 0.82 to 1 on the small marker only. Keep labels and meters steady. End the loop immediately on expiry.
- Animate only transforms and opacity. Reveal fills with scaleX from the left. Keep grain static on an isolated background layer. Avoid repeated layout work for unchanged values.
- Respect reduced motion by removing loops, travel and stagger. Show state changes immediately with the same labels and contrast.
- Support Left and Right for tabs, Home and End for the first and last tab, and Up and Down for item browsing. Enter activates the focused control. Escape backs out one layer. Keep focus inside the active dialog. Use the game’s current controller bindings and hide keyboard hints when PlayStation prompts are active.

## 7. Anti-Patterns (Banned)

- Never invent XP, levels, mana, cooldowns, character attributes, quest rewards or equipment slots. Separate boots, rings and amulets have no current gameplay backing.
- Never obscure the reticle, an enemy windup, the selected action or the damage value. Never rely on color alone.
- No emoji, neon glows, pure black, saturated decorative accents, gradient lettering, floating glass panels or custom cursors.
- No Inter, generic serif faces, oversized advertising headlines, centered hero compositions or rows of three equal feature cards.
- No fake percentages, placeholder names, stock marketing phrases, filler scrolling prompts, bouncing arrows, generic spinners or remote stock-image links. Reuse the game’s SVG glyphs and world artwork.

**Review before accepting a screen** — Check 1920 × 1080, 1280 × 720, 1024 × 600, 800 × 480 and 390 × 844. Test the longest enchanted item name, low stamina during a boss encounter, multiple buffs, an unaffordable purchase and a destructive merge. Require readable contrast of at least 4.5:1 for normal text and 3:1 for large text and meaningful control boundaries. Verify visible focus, no horizontal overflow and no motion-dependent information.
