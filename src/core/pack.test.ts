import { expect, test } from 'vitest';
import { pack, unpack } from './pack';

test('packed data comes back exactly, whatever the kind of numbers', () => {
  const data = {
    name: 'praça', list: [{ n: 1.5 }, { n: -2 }], none: new Float32Array(0),
    i8: Int8Array.of(-128, 127, 0, -1), u8: Uint8Array.of(0, 255, 7), u16: Uint16Array.of(65535, 0, 300, 299),
    i32: Int32Array.of(-2147483648, 2147483647, -1, 5), u32: Uint32Array.of(4294967295, 0, 1),
    f32: Float32Array.of(-0, 0.1, 1e30, -7.25, Infinity), f64: Float64Array.of(Math.PI, -1e-300, 0.1 + 0.2, 4),
    // Threes, eights and a plain count, so that every way of storing them is used.
    xyz: Float32Array.from({ length: 300 }, (_, i) => (i % 3) * 100 + i), links: Int32Array.from({ length: 800 }, (_, i) => (i % 8) * 1000 + (i >> 3)),
  };
  expect(unpack(pack(data).buffer)).toEqual(data);
});
