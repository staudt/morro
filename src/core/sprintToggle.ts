/**
 * Turns presses of the sprint key into a latch: a press runs until the player stops moving forward or presses again.
 * A quick second press reaches the sim as a new press instead, which starts tactical sprint. So does one made while the
 * latch is on but something else, such as a shot, keeps the player from running: they are asking to run, not to stop.
 */
export class SprintToggle {
  private on = false;
  private moved = false;
  private gap = false;
  private since = Infinity;

  /** doubleTap: longest gap in seconds between the two presses of a double tap. */
  constructor(private readonly doubleTap: () => number, private readonly wait = 0.5) {}

  /** running: the player is sprinting right now. */
  press(running: boolean) {
    if (this.on && running && this.since >= this.doubleTap()) {
      this.on = false;
      return;
    }
    // Released for one step, so the sim sees a second press.
    this.gap = this.on;
    if (!this.on) this.moved = false;
    this.on = true;
    this.since = 0;
  }

  clear() {
    this.on = this.gap = false;
    this.since = Infinity;
  }

  /** Once per sim step. held: the key is down, so a press made while standing keeps waiting for the first step. */
  update(dt: number, forward: boolean, held: boolean): boolean {
    this.since += dt;
    if (forward) this.moved = true;
    else if (this.moved || (!held && this.since > this.wait)) this.on = false;
    if (this.gap) {
      this.gap = false;
      return false;
    }
    return this.on;
  }
}
