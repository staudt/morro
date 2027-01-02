/**
 * Player movement tuning, edited live by the debug panel. Metres, seconds and metres per second unless noted.
 * The feel to aim for: Quake's pace, near-instant response on the ground, momentum that slides and hops keep, no speed for free.
 */
export const MOVEMENT = {
  hull: {
    /** Half the width of the collision box. */
    halfWidth: 0.35,
    standHeight: 1.75,
    /** Crouched, sliding and mantling. */
    crouchHeight: 1.1,
    /** Highest ledge walked over without jumping. */
    step: 0.45,
    /** Steepest walkable slope in degrees. */
    maxSlope: 46,
  },

  eye: {
    stand: 1.62,
    crouch: 0.95,
    slide: 0.75,
    mantle: 1.2,
    /** How fast the eye follows stance changes, per second. */
    stanceRate: 15,
    /** How fast it catches up after a step up or down. Lower is smoother stairs but a floatier camera. */
    stepRate: 13,
    /** Landing dip: downward eye speed per m/s of impact, spring stiffness and damping, and the deepest dip. */
    dipPerSpeed: 0.3,
    dipSpring: 190,
    dipDamping: 19,
    dipMax: 0.35,
  },

  speed: {
    walk: 6.2,
    /** Walk and crouch multipliers when moving sideways and backwards. */
    strafeMul: 0.92,
    backMul: 0.85,
    sprint: 8.6,
    tacSprint: 10.4,
    crouch: 3.2,
    /** Hard limit on the player's own speed, whatever the trick. Shoves aren't limited. */
    cap: 13.5,
  },

  ground: {
    /** m/s gained per second: 56 reaches walking speed in 0.11 s. */
    accel: 56,
    /** Braking with no input. */
    stop: 60,
    /** Braking when faster than the current gait but still heading the same way, e.g. after a slide. */
    overspeed: 16,
    /** Braking of external shoves on the ground and in the air. */
    pushFriction: 22,
    pushAirFriction: 3,
  },

  /**
   * Enemies are in the way. Walking into one only goes as fast as it gives way (`yields` in enemies.ts), and rubbing past slows
   * down, so a crowd has to be shot, kicked or cut open.
   */
  bodies: {
    /** Contact begins this close to touching. */
    skin: 0.06,
    /** Pushed this deep into one that can't give way, it becomes a wall. */
    soft: 0.18,
    /** Top speed while in contact, and how fast anything above it is lost, per second. */
    brush: 3.4,
    grip: 14,
  },

  tac: {
    /** Longest gap between two Shift presses, or between sprinting and pressing it again. */
    doubleTap: 0.35,
    /** Seconds of tac sprint in a full charge, and to refill it. Machete swings and kicks spend the same charge: see MACHETE.stamina and KICK.stamina. */
    duration: 2.5,
    recharge: 4,
    /** Least charge that can start one, 0..1. */
    minCharge: 0.2,
  },

  slide: {
    /** Starting speed, unless already faster. */
    speed: 11.6,
    /** Slowest ground speed that can start one without sprinting. */
    minStart: 7,
    /** Sprinting starts one from this speed. */
    minStartSprint: 5,
    /** Below this it ends. */
    endSpeed: 3.8,
    /** Average braking on the flat over `wear` seconds: 11.6 to 3.8 m/s in 0.9 s. */
    friction: 8.67,
    /** Friction grows from half to one and a half times the average over this long, so it glides, then bites. Downhill winds it back. */
    wear: 0.9,
    /** Pull along slopes, as gravity. Slides gain speed on anything steeper than about 17 degrees. */
    gravity: 30,
    /** Turning limit in radians per second. */
    steer: 1.1,
    /** Within this long after a slide a new one keeps the current speed instead of getting the starting speed. */
    cooldown: 0.5,
    /** Speed added when landing from a slide hop straight into the next slide. */
    hopBoost: 0.8,
    /** After a slide-cancel tap, holding crouch this long crouches after all. */
    cancelHold: 0.25,
  },

  jump: {
    /** Apex above the ground. */
    height: 1,
    gravityUp: 20,
    gravityDown: 24,
    maxFall: 45,
    /** Still allowed this long after walking off an edge. */
    coyote: 0.1,
    /** A press this long before landing still counts. */
    buffer: 0.12,
    /** Upward speed carried over at most when jumping while running uphill. */
    slopeCarry: 2.5,
  },

  air: {
    /** Bends the path and brakes, m/s per second. Only adds speed up to walking speed. */
    accel: 20,
  },

  mantle: {
    /** Ledge height above the feet when starting from the ground. Also the limit above the last ground stood on. */
    min: 0.6,
    max: 3.1,
    /** How far ahead a ledge is grabbed, plus the distance covered in `reachTime` at the current speed. */
    reach: 0.4,
    reachTime: 0.08,
    /** Widest angle between the movement and the wall, degrees. */
    angle: 45,
    /** How far past the edge the body ends up. */
    depth: 0.45,
    /** Duration at `min` and at `max` height. */
    timeLow: 0.22,
    timeHigh: 0.75,
    /** Fraction of the time spent rising. The rest carries the body over the edge. */
    rise: 0.6,
    /** Ledges up to this height are vaulted at speed: always `timeLow`, keeping `vaultKeep` of the speed. */
    vaultMax: 1.1,
    vaultKeep: 0.95,
    /** Forward speed on top, normally and with sprint held. */
    exitSpeed: 4,
    exitSprint: 6.5,
    /** Pause after one that got blocked. */
    retry: 0.3,
  },

  land: {
    /** Slowest impact that counts as a landing. */
    minSpeed: 3,
    /** Impact of a jump on the spot. */
    usual: 7,
  },

  steps: {
    /** Distance between footfalls. */
    crouch: 1.2,
    walk: 1.9,
    sprint: 2.6,
    tacSprint: 2.9,
  },

  /**
   * How far enemies hear it, in the open. Walls take about half. Running is heard three times as far as walking, so speed
   * is what gives the player away. `land` is for a jump on the spot and grows with the impact up to `landMost`.
   */
  noise: { crouch: 2, walk: 7, sprint: 22, tacSprint: 28, slide: 14, mantle: 6, land: 9, landMost: 24 },

  camera: {
    /** Roll in degrees at full strafe speed, and while sliding. */
    strafeRoll: 0.6,
    slideRoll: 3.5,
    rollRate: 9,
    /** How fast bob fades in and out, per second. */
    bobRate: 8,
  },

  /** Below this height the player has left the map. */
  killY: -30,
};
