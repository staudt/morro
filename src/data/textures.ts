import type { Surface } from '../core/events';

/**
 * Every wall, floor and ceiling texture in public/textures, by what it is made of. The surface picks impact effects
 * and sounds. To add one: drop the PNG in the folder and put its name here. A test keeps the two in step.
 */
const LIST: [Surface, string][] = [
  ['concrete', 'aero_center aero_hold aero_rubber aero_limit aero_epoxy'],
  ['metal', 'aero_hangar aero_skin aero_fuel aero_check aero_louvre aero_belt'],
  ['tile', 'aero_terrazzo'],
  ['dirt', 'aero_infield'],
  ['concrete', 'cidade_precast cidade_stone cidade_calcada cidade_hex cidade_guide cidade_warning cidade_acoustic'],
  ['tile', 'cidade_pastilha cidade_marble'],
  ['glass', 'cidade_spandrel'],
  ['brick', 'cidade_hollow'],
  ['metal', 'cidade_steel cidade_plate'],
  ['wood', 'cidade_parquet cidade_walnut'],
  ['dirt', 'cidade_carpet'], // Soft impact until there is a fabric surface.
  ['dirt', 'praia_wet praia_shallows praia_surf'],
  ['concrete', 'praia_granite praia_algae'],
  ['metal', 'praia_rust praia_sheet'],
  ['wood', 'praia_deck praia_timber praia_canvas praia_thatch'],
  ['dirt', 'centro_dirt centro_gravel'],
  ['concrete', 'centro_setts centro_asphalt centro_rain centro_walk centro_render centro_limewash centro_shuttering'],
  ['concrete', 'favela_stone cidade_pavers aero_runway aero_taxi aero_threshold aero_apron road_double road_edge'],
  ['tile', 'favela_roof cidade_azulejo shopping_inlay'],
  ['metal', 'porto_blue porto_red porto_gold porto_doors aero_panel'],
  ['wood', 'plywood feira_red feira_green'],
  ['dirt', 'favela_clay praia_sand praia_sea estadio_turf estadio_track'],
  ['brick', 'favela_block favela_brick brick_red brick_dark'],
  ['concrete', `favela_blue favela_cement favela_coral favela_cream favela_concrete favela_drain favela_ochre favela_plaster
    favela_turquoise favela_wet favela_riser favela_ceiling favela_ceiling_lamp favela_breakers favela_meter favela_fan favela_lamp
    mata_rock concrete concrete_stripe asphalt wet_asphalt
    centro_office centro_sobrado centro_tags centro_rubble centro_shop centro_wave sidewalk ceiling ceiling_light_panel`],
  ['tile', `favela_basin favela_bath favela_ceramic favela_kitchen favela_mosaic favela_patio favela_red_cement favela_shower
    favela_sink favela_star_tile favela_stove favela_terrazzo tile_white tile_subway tile_subway_floor floor_tile`],
  ['dirt', 'mata_litter mata_earth mata_moss flora_leaves'],
  ['metal', `favela_ac favela_cooler favela_door favela_gate favela_shutter favela_tin lab_panel metal_shutter hazard_stripe
    chainlink_wall chainlink_fence centro_rust centro_metro centro_banco centro_posto centro_policia vila_pneus vila_mercado vila_bar vila_padaria vila_farmacia vila_ouro centro_cine centro_files centro_vault teleferico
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
export const GLOSSY: Record<string, number> = {
  favela_wet: 0.9, wet_asphalt: 0.9, centro_rain: 0.9, favela_ceramic: 0.35, favela_patio: 0.2,
  shopping_inlay: 0.45, praia_sea: 0.9, // Polished stone and wave crests catch the light.
  praia_wet: 0.35, praia_shallows: 0.9, praia_surf: 0.6, // Damp sand reflects less than open water.
  cidade_marble: 0.5, cidade_parquet: 0.2, // Polished lobby stone and worn varnish.
  aero_terrazzo: 0.4, aero_epoxy: 0.2, // Terminal polish and scuffed workshop finish.
};
/** Ground without joints: on floors, patches of it are turned and shifted, so the picture's puddles and stains don't line up. */
export const SCATTERED = new Set([
  'favela_wet', 'favela_cement', 'favela_concrete', 'concrete', 'asphalt', 'wet_asphalt',
  'praia_sand', 'praia_wet', 'estadio_turf', 'estadio_track',
  'centro_dirt', 'centro_gravel', 'centro_asphalt', 'centro_rain',
  'aero_infield', 'aero_epoxy', 'aero_terrazzo',
]);
/** Parts of these glow at night. */
export const GLOWING = new Set(['favela_window_lit', 'favela_ceiling_lamp', 'ceiling_light_panel', 'favela_lamp', 'centro_metro', 'teleferico']);
/** 2048x512 panoramas, wrapping horizontally. */
export const SKIES = ['favela_sky', 'sky_night', 'rio_day', 'rio_night'];
