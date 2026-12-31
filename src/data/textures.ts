import type { Surface } from '../core/events';

/**
 * Every wall, floor and ceiling texture in public/textures, by what it is made of. The surface picks impact effects
 * and sounds. To add one: drop the PNG in the folder and put its name here. A test keeps the two in step.
 */
const LIST: [Surface, string][] = [
  ['brick', 'favela_block favela_brick brick_red brick_dark'],
  ['concrete', `favela_blue favela_cement favela_coral favela_cream favela_concrete favela_drain favela_ochre favela_plaster
    favela_turquoise favela_wet favela_riser favela_ceiling favela_ceiling_lamp favela_breakers favela_meter favela_fan favela_lamp
    mata_rock concrete concrete_stripe asphalt wet_asphalt
    centro_office centro_sobrado centro_tags centro_rubble centro_shop centro_wave sidewalk ceiling ceiling_light_panel`],
  ['tile', `favela_basin favela_bath favela_ceramic favela_kitchen favela_mosaic favela_patio favela_red_cement favela_shower
    favela_sink favela_star_tile favela_stove favela_terrazzo tile_white tile_subway tile_subway_floor floor_tile`],
  ['dirt', 'mata_litter mata_earth mata_moss flora_leaves'],
  ['metal', `favela_ac favela_cooler favela_door favela_gate favela_shutter favela_tin lab_panel metal_shutter hazard_stripe
    chainlink_wall chainlink_fence centro_rust centro_metro centro_banco centro_posto centro_policia centro_cine centro_files centro_vault teleferico
    door_metal door_safe door_key_red door_key_blue door_key_yellow`],
  ['wood', `favela_boards favela_books favela_crates favela_curtains favela_flowers favela_groceries favela_laundry
    favela_pictures favela_rafters favela_tools favela_wood_door wood_crate flora_bark centro_till`],
  ['glass', 'favela_window favela_window_lit window_glass window_broken centro_glass'],
];
export const TEXTURES: Record<string, Surface> = Object.fromEntries(
  LIST.flatMap(([surface, names]) => names.split(/\s+/).map((n) => [n, surface] as const)),
);
/** Drawn with alpha test and from both sides. */
export const CUTOUT = new Set(['chainlink_fence', 'window_glass', 'window_broken']);
/** Floors that shine where a lamp or the moon hits them, and how much. */
export const GLOSSY: Record<string, number> = { favela_wet: 0.9, wet_asphalt: 0.9, favela_ceramic: 0.35, favela_patio: 0.2 };
/** Ground without joints: on floors, patches of it are turned and shifted, so the picture's puddles and stains don't line up. */
export const SCATTERED = new Set(['favela_wet', 'favela_cement', 'favela_concrete', 'concrete', 'asphalt', 'wet_asphalt']);
/** Parts of these glow at night. */
export const GLOWING = new Set(['favela_window_lit', 'favela_ceiling_lamp', 'ceiling_light_panel', 'favela_lamp', 'centro_metro', 'teleferico']);
/** 2048x512 panoramas, wrapping horizontally. */
export const SKIES = ['favela_sky', 'sky_night'];
