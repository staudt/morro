/** Every one-shot sound. src/audio synthesizes each of them; a test checks none is missing. */
export const SOUNDS = [
  'shotgun_fire', 'shotgun_pump', 'shell_insert', 'revolver_fire', 'smg_fire', 'dry_fire', 'weapon_switch',
  'revolver_open', 'revolver_load', 'revolver_close', 'smg_mag_out', 'smg_mag_in', 'smg_bolt', 'ads_in', 'ads_out',
  'rifle_fire', 'rifle_open', 'rifle_close', 'rifle_clip', 'rifle_press', 'rifle_round',
  'machete_swing', 'machete_hit', 'kick_swing', 'kick_hit',
  'impact_flesh', 'impact_wall', 'impact_metal', 'impact_wood', 'glass_break', 'hitmarker', 'headshot', 'kill',
  'footstep', 'sprint_step', 'step_earth', 'rustle', 'splash', 'jump', 'land', 'slide', 'mantle',
  'plate_insert', 'plate_hit', 'plate_break', 'player_hurt', 'player_death', 'pickup_health', 'pickup_ammo', 'pickup_armor',
  'search', 'loot', 'firework_launch', 'firework_burst', 'alarm', 'cable_bell', 'cable_run', 'cable_wheels',
  'target_hit',
  'enemy_groan', 'enemy_attack', 'enemy_hurt', 'enemy_death', 'enemy_alert',
  'brute_groan', 'brute_alert', 'brute_death',
  'human_mutter', 'human_alert', 'human_hurt', 'human_death', 'mask_breath',
  'electric_charge', 'electric_release', 'electric_impact', 'minigun_spin', 'minigun_fire',
  'ui_click',
] as const;
export type SoundName = (typeof SOUNDS)[number];
