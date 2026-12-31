/**
 * Plain data with typed arrays in it, as one block of bytes and back. The numbers are stored so that they compress well: each as
 * the difference from an earlier one, and first the lowest byte of all of them, then the next. That takes a third off the download.
 */

const KINDS = { i8: Int8Array, u8: Uint8Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array, f64: Float64Array };
type Kind = keyof typeof KINDS;
type Numbers = InstanceType<(typeof KINDS)[Kind]>;
/** In the data's place: what kind of array, where its bytes start, how many numbers, and how far back the earlier one is (0: stored as it is). */
interface Slot { $: Kind; at: number; n: number; back: number }
/** Coordinates come in twos and threes, the links of a path node in eights. */
const BACK = [0, 1, 2, 3, 8];

/** The array's numbers as whole numbers of the same size, two halves for the largest ones. */
function whole(a: Numbers): Uint8Array | Uint16Array | Uint32Array {
  const size = Math.min(4, a.BYTES_PER_ELEMENT), n = a.byteLength / size;
  return size === 1 ? new Uint8Array(a.buffer, a.byteOffset, n) : size === 2 ? new Uint16Array(a.buffer, a.byteOffset, n) : new Uint32Array(a.buffer, a.byteOffset, n);
}

function store(a: Numbers, back: number): Uint8Array {
  const from = whole(a), n = from.length, size = from.BYTES_PER_ELEMENT, out = new Uint8Array(n * size);
  for (let i = 0; i < n; i++) {
    const v = from[i] - (back && i >= back ? from[i - back] : 0);
    for (let k = 0; k < size; k++) out[k * n + i] = v >> (8 * k);
  }
  return out;
}

/** A guess at how badly it compresses: the more evenly each byte's values are spread, the worse. */
function unrest(bytes: Uint8Array, size: number) {
  const n = bytes.length / size, count = new Uint32Array(256);
  let bits = 0;
  for (let k = 0; k < size; k++) {
    count.fill(0);
    for (let i = k * n; i < (k + 1) * n; i++) count[bytes[i]]++;
    for (const c of count) if (c) bits -= c * Math.log2(c / n);
  }
  return bits;
}

export function pack(data: unknown): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const json = JSON.stringify(data, (_, v) => {
    if (!ArrayBuffer.isView(v)) return v;
    const $ = (Object.keys(KINDS) as Kind[]).find((k) => v instanceof KINDS[k]);
    if (!$) throw new Error('pack: unknown kind of array');
    const ways = BACK.map((back) => store(v as Numbers, back)), rest = ways.map((w) => unrest(w, Math.min(4, (v as Numbers).BYTES_PER_ELEMENT))), best = rest.indexOf(Math.min(...rest));
    const slot: Slot = { $, at: size, n: (v as Numbers).length, back: BACK[best] };
    parts.push(ways[best]);
    size += v.byteLength;
    return slot;
  });
  const head = new TextEncoder().encode(json), out = new Uint8Array(4 + head.length + size);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function unpack<T>(bytes: ArrayBuffer): T {
  const length = new DataView(bytes).getUint32(0, true), all = new Uint8Array(bytes), start = 4 + length;
  return JSON.parse(new TextDecoder().decode(all.subarray(4, start)), (_, v) => {
    if (!v || typeof v !== 'object' || !('$' in v)) return v;
    const slot = v as Slot, out = new KINDS[slot.$](slot.n), to = whole(out), n = to.length, size = to.BYTES_PER_ELEMENT;
    const { back } = slot, at = start + slot.at, b = at + n, c = b + n, d = c + n;
    // Apart by size, since this runs over some ten million bytes while the player waits.
    if (size === 1) for (let i = 0; i < n; i++) to[i] = all[at + i];
    else if (size === 2) for (let i = 0; i < n; i++) to[i] = all[at + i] | (all[b + i] << 8);
    else for (let i = 0; i < n; i++) to[i] = all[at + i] | (all[b + i] << 8) | (all[c + i] << 16) | (all[d + i] << 24);
    if (back) for (let i = back; i < n; i++) to[i] += to[i - back];
    return out;
  });
}
