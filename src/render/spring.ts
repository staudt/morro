/** A damped spring that chases a target. Fixed substeps keep it the same at any frame rate. */
export class Spring {
  x = 0;
  v = 0;
  constructor(private readonly rate: number, private readonly damping: number) {}
  update(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.rate * this.rate - 2 * this.damping * this.rate * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}
