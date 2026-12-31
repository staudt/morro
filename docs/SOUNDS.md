# Sounds

Which sounds are recordings and which are generated. A test compares both lists with `src/data/samples.ts`, so change them together. How it works is under Sound in
[ARCHITECTURE.md](ARCHITECTURE.md). `/tools/sounds.html` plays them all.

## Recorded

In `public/sounds`. The packs are named in brackets and listed in `art/build_sounds.py`, which also has the file behind every clip. All are CC0. Each has a generated
version too, which plays until the recording has loaded.

| Sound | Source | Owner |
|---|---|---|
| `shotgun_fire` | Winchester Model 12 and Benelli Nova, 12 gauge (firearm) | Approved |
| `shotgun_pump` | airsoft shotgun (airsoft) | Not judged yet |
| `shell_insert` | shells going in (shells) | Not judged yet |
| `revolver_fire` | Smith & Wesson 642, .38 Special (firearm) | Approved |
| `smg_fire` | Carl Gustav M45, 9 mm (firearm) | Approved |
| `dry_fire` | clicks | Not judged yet |
| `revolver_open` | clicks | Not judged yet |
| `revolver_close` | clicks | Not judged yet |
| `smg_mag_out` | airsoft rifle (airsoft) | Not judged yet |
| `smg_mag_in` | airsoft rifle (airsoft) | Not judged yet |
| `smg_bolt` | airsoft rifle (airsoft) | Not judged yet |
| `rifle_fire` | Mosin Nagant, 7.62 x 54 (firearm) | Approved |
| `rifle_open` | bolt action (clicks) | Not judged yet |
| `rifle_close` | bolt action (clicks) | Not judged yet |
| `rifle_clip` | clicks | Not judged yet |
| `rifle_round` | clicks | Not judged yet |
| `machete_hit` | flesh | Not judged yet |
| `kick_hit` | slams over a wet hit (impacts, flesh) | Not judged yet |
| `impact_flesh` | flesh, water | Not judged yet |
| `impact_wall` | slams, cut short (impacts) | Not judged yet |
| `impact_metal` | metal hits (metalwood) | Not judged yet |
| `impact_wood` | wood hits (metalwood) | Not judged yet |
| `step_earth` | mud (steps) | Not judged yet |
| `rustle` | leaves (steps) | Not judged yet |
| `splash` | splashes (water) | Not judged yet |
| `player_hurt` | yelling | Not judged yet |
| `enemy_groan` | zombies | Not judged yet |
| `enemy_attack` | zombies | Not judged yet |
| `enemy_hurt` | monster | Not judged yet |
| `enemy_death` | monster, zombies | Not judged yet |
| `enemy_alert` | zombies | Not judged yet |
| `brute_groan` | Beast Growls (beasts) | Not judged yet |
| `brute_alert` | Beast Growl, Yucky Beast (beasts) | Not judged yet |
| `brute_death` | Dieing Beast (beasts) | Not judged yet |
| `human_alert` | yelling | Not judged yet |
| `human_hurt` | yelling | Not judged yet |
| `human_death` | yelling | Not judged yet |
| `minigun_fire` | AK-47, single shots (firearm) | Approved |

Partly recorded: the background of the beach (waves, over a generated roar) and of the forest (crickets, over generated wind and frogs).

## Generated

Made by `src/audio/synth.ts`. So are the background sound of the city, the heartbeat and the echo.

| Sound | Note |
|---|---|
| `weapon_switch` | |
| `revolver_load` | |
| `ads_in` | |
| `ads_out` | |
| `rifle_press` | |
| `machete_swing` | The recorded swishes were dull thumps |
| `kick_swing` | The recorded swishes were dull thumps |
| `glass_break` | |
| `hitmarker` | |
| `headshot` | |
| `kill` | |
| `footstep` | Approved by the owner. Recording tried and dropped: it knocked |
| `sprint_step` | Approved by the owner. Recording tried and dropped: it knocked |
| `jump` | |
| `land` | |
| `slide` | |
| `mantle` | |
| `plate_insert` | |
| `plate_hit` | |
| `plate_break` | |
| `player_death` | |
| `pickup_health` | |
| `pickup_ammo` | |
| `pickup_armor` | |
| `search` | |
| `loot` | |
| `horn` | |
| `alarm` | |
| `cable_bell` | |
| `cable_run` | |
| `cable_wheels` | |
| `target_hit` | |
| `human_mutter` | No free recording found |
| `mask_breath` | No free recording found |
| `electric_charge` | |
| `electric_release` | |
| `electric_impact` | |
| `minigun_spin` | |
| `ui_click` | |
