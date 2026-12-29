import { expect, test } from 'vitest';
import { SprintToggle } from './sprintToggle';

const DT = 1 / 120;
const rig = () => {
  const t = new SprintToggle(() => 0.35);
  const run = (seconds: number, forward = true, held = false) => {
    const out: boolean[] = [];
    for (let i = 0; i < Math.round(seconds / DT); i++) out.push(t.update(DT, forward, held));
    return out;
  };
  return { t, run };
};

test('one press runs until the player stops, and does not come back by itself', () => {
  const { t, run } = rig();
  t.press(true);
  expect(run(3).every(Boolean)).toBe(true);
  expect(run(0.1, false).some(Boolean)).toBe(false);
  expect(run(1).some(Boolean)).toBe(false);
});

test('a later press stops it, a quick one reaches the sim as a second press', () => {
  const { t, run } = rig();
  t.press(true);
  run(0.2);
  t.press(true);
  const again = run(1);
  expect(again[0]).toBe(false);
  expect(again.slice(1).every(Boolean)).toBe(true);
  t.press(true);
  expect(run(1).some(Boolean)).toBe(false);
});

test('a press while a shot keeps the player from running asks to run, it does not stop the sprint', () => {
  const { t, run } = rig();
  t.press(true);
  run(1);
  t.press(false);
  const again = run(1);
  expect(again[0]).toBe(false);
  expect(again.slice(1).every(Boolean)).toBe(true);
});

test('pressed while standing it waits for the first step, but not for long unless held', () => {
  const { t, run } = rig();
  t.press(true);
  run(0.2, false);
  expect(run(0.1).every(Boolean)).toBe(true);
  t.clear();
  t.press(true);
  run(1, false);
  expect(run(0.1).some(Boolean)).toBe(false);
  t.press(true);
  run(1, false, true);
  expect(run(0.1).every(Boolean)).toBe(true);
});
