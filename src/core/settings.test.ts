import { expect, test } from 'vitest';
import { SENSES } from '../data/enemies';
import { GRAPHICS, PRESETS } from '../data/graphics';
import { change, restore } from './settings';

test('a save from before the graphics rows keeps its quality', () => {
  expect(restore({ quality: 'low', volume: 0.3 })).toMatchObject({ ...PRESETS.low, quality: 'low', volume: 0.3 });
});

test('a preset sets every row, and changing a row makes it custom until it matches a preset again', () => {
  const s = restore({});
  change(s, 'quality', 'medium');
  expect(s).toMatchObject(PRESETS.medium);
  change(s, 'shadows', 'off');
  expect(s).toMatchObject({ ...PRESETS.medium, shadows: 'off', quality: 'custom' });
  expect(restore(JSON.parse(JSON.stringify(s)))).toEqual(s);
  change(s, 'shadows', PRESETS.medium.shadows);
  expect(s.quality).toBe('medium');
});

test('an option that no longer exists falls back', () => {
  expect(restore({ quality: 'custom', shadows: 'gone' as never, view: 'near' })).toMatchObject({ shadows: PRESETS.high.shadows, view: 'near' });
});

test('no view distance hides enemies who can fight', () => {
  expect(Math.min(...Object.values(GRAPHICS.view))).toBeGreaterThanOrEqual(SENSES.combatRange);
});
