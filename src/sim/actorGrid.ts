interface Placed { readonly pos: { readonly x: number; readonly z: number } }

/** Side of the squares, metres. Larger than any distance asked for, so the squares around one are enough. */
const SIDE = 8;

/**
 * Finds who is near whom without comparing everybody with everybody. Filled again whenever they have moved. Allocates only when there are more
 * of them than ever before.
 */
export class ActorGrid {
  /** Results of `after`, as indices into the list, smallest first. */
  found = new Int32Array(64);
  private list: readonly Placed[] = [];
  /** First member of every bucket, and the next one of every member. -1 ends a chain. */
  private head = new Int32Array(64);
  private next = new Int32Array(64);
  private cellX = new Int32Array(64);
  private cellZ = new Int32Array(64);

  fill(list: readonly Placed[]) {
    this.list = list;
    if (list.length > this.next.length) {
      const room = 2 ** Math.ceil(Math.log2(list.length));
      this.head = new Int32Array(room);
      this.next = new Int32Array(room);
      this.cellX = new Int32Array(room);
      this.cellZ = new Int32Array(room);
      this.found = new Int32Array(room);
    }
    this.head.fill(-1);
    for (let i = 0; i < list.length; i++) {
      const { x, z } = list[i].pos;
      const cx = this.cellX[i] = Math.floor(x / SIDE), cz = this.cellZ[i] = Math.floor(z / SIDE), b = this.bucket(cx, cz);
      this.next[i] = this.head[b];
      this.head[b] = i;
    }
  }

  /** Collects everybody behind number `i` in the list within `reach` metres (at most SIDE) of them, and returns how many. Asking for each `i` meets every pair once. */
  after(i: number, reach: number): number {
    const { list, found, cellX, cellZ } = this, { x, z } = list[i].pos;
    let count = 0;
    for (let cz = cellZ[i] - 1; cz <= cellZ[i] + 1; cz++) {
      for (let cx = cellX[i] - 1; cx <= cellX[i] + 1; cx++) {
        // Chains run from the last in the list to the first.
        for (let j = this.head[this.bucket(cx, cz)]; j > i; j = this.next[j]) {
          // Different squares can share a bucket.
          if (cellX[j] !== cx || cellZ[j] !== cz) continue;
          const dx = list[j].pos.x - x, dz = list[j].pos.z - z;
          if (dx * dx + dz * dz > reach * reach) continue;
          let at = count++;
          // In order, so the outcome doesn't depend on where the squares lie.
          for (; at > 0 && found[at - 1] > j; at--) found[at] = found[at - 1];
          found[at] = j;
        }
      }
    }
    return count;
  }

  private bucket(cx: number, cz: number) { return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & (this.head.length - 1); }
}
