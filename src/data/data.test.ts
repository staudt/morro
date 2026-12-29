import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SKIES, TEXTURES } from './textures';

test('the texture list matches public/textures', () => {
  const files = readdirSync('public/textures').filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
  expect([...Object.keys(TEXTURES), ...SKIES].sort()).toEqual(files.sort());
});
