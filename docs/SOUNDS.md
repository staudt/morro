# Sounds

Which sounds are recordings and which are generated. A test compares both lists with `src/data/samples.ts`, so change them together. How it works is under Sound in
[ARCHITECTURE.md](ARCHITECTURE.md). `/tools/sounds.html` plays them all.

## Recorded

In `public/sounds`. The packs are named in brackets and listed in `art/build_sounds.py`, which also has the file behind every clip. All are CC0. Each has a generated
version too, which plays until the recording has loaded.

| Sound | Source | Owner |
|---|---|---|
| `shotgun_fire` | Winchester Model 12 and Benelli Nova, 12 gauge (firearm) | Approved |
| `shotgun_pump` | airsoft shotgun (airsoft) | Approved |
| `shell_insert` | shells going in (shells) | Approved |
| `revolver_fire` | Smith & Wesson 642, .38 Special (firearm) | Approved |
| `smg_fire` | Carl Gustav M45, 9 mm (firearm) | Approved |
| `dry_fire` | clicks | Approved |
| `revolver_open` | clicks | Approved |
| `revolver_close` | clicks | Approved |
| `smg_mag_out` | airsoft rifle (airsoft) | Approved |
| `smg_mag_in` | airsoft rifle (airsoft) | Approved |
| `smg_bolt` | airsoft rifle (airsoft) | Approved |
| `rifle_fire` | Mosin Nagant, 7.62 x 54 (firearm) | Approved |
| `rifle_open` | bolt action (clicks) | Approved |
| `rifle_close` | bolt action (clicks) | Approved |
| `rifle_clip` | clicks | Approved |
| `rifle_round` | clicks | Approved |
| `machete_hit` | flesh | Approved |
| `kick_hit` | slams over a wet hit (impacts, flesh) | Approved |
| `impact_flesh` | flesh, water | Approved |
| `impact_wall` | slams, cut short (impacts) | Approved |
| `impact_metal` | metal hits (metalwood) | Approved |
| `impact_wood` | wood hits (metalwood) | Approved |
| `step_earth` | mud (steps) | Approved |
| `rustle` | leaves (steps) | Approved |
| `player_hurt` | yelling | Approved |
| `enemy_groan` | zombies | Approved |
| `enemy_attack` | zombies | Approved |
| `enemy_hurt` | monster | Approved |
| `enemy_death` | monster, zombies | Approved |
| `enemy_alert` | zombies | Approved |
| `brute_groan` | Beast Growls (beasts) | Approved |
| `brute_alert` | Beast Growl, Yucky Beast (beasts) | Approved |
| `brute_death` | Dieing Beast (beasts) | Approved |
| `human_alert` | yelling | Approved |
| `human_hurt` | yelling | Approved |
| `human_death` | yelling | Approved |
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
| `splash` | Recording tried and dropped: like breaking sticks |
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
| `firework_launch` | |
| `firework_burst` | |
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
