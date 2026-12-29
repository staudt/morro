import { expect, test } from 'vitest';
import { HEALTH } from '../data/health';
import { Health } from './health';
import type { SimContext } from './types';

const ctx = { emit() {} } as unknown as SimContext;
const wait = (h: Health, seconds: number, insert = false) => {
  for (let i = 0; i < seconds * 120; i++) h.update(1 / 120, insert, ctx);
};

test('plates soak damage before health, and the rest carries over', () => {
  const h = new Health();
  h.hurt(140, null, 'enemy', ctx);
  expect([h.health, h.armor]).toEqual([100, 10]);
  h.hurt(30, null, 'enemy', ctx);
  expect([h.health, h.armor]).toEqual([80, 0]);
});

test('health regenerates only up to the cap, after the delay', () => {
  const h = new Health();
  h.hurt(h.armor + 80, null, 'enemy', ctx);
  wait(h, HEALTH.regenDelay - 0.1);
  expect(h.health).toBe(20);
  wait(h, 10);
  expect(h.health).toBe(HEALTH.regenCap);
  h.health = 75;
  wait(h, 10);
  expect(h.health).toBe(75);
});

test('a plate is used only when its insertion finishes', () => {
  const h = new Health();
  h.hurt(60, null, 'enemy', ctx);
  wait(h, HEALTH.insertTime * 0.8, true);
  wait(h, 0.1);
  expect([h.spare, h.armor]).toEqual([HEALTH.startSpare, 90]);
  wait(h, HEALTH.insertTime * 1.05, true);
  expect([h.spare, h.armor]).toEqual([HEALTH.startSpare - 1, 100]);
  wait(h, HEALTH.insertTime * 1.05, true);
  expect([h.spare, h.armor]).toEqual([HEALTH.startSpare - 2, 150]);
});
