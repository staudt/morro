import { expect, test } from '@playwright/test';

test('boots, moves, shoots a target down and logs no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/?test=1');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });

  const r = await page.evaluate(() => {
    const m = (window as any).__morro;
    const before = m.drive();
    m.setInput({ moveY: 1, sprint: true });
    const moved = m.step(1);
    m.setInput({ moveY: 0, sprint: false, slot2: true });
    m.step(0.1);
    m.setInput({ slot2: false });
    m.step(1);
    const alive = m.state().actors.filter((a: any) => a.kind === 'dummy');
    const at = m.state().player.pos;
    const target = alive.sort((a: any, b: any) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z) - Math.hypot(b.pos.x - at.x, b.pos.z - at.z))[0];
    for (let i = 0; i < 6 && m.state().kills === 0; i++) {
      m.aimAt({ x: target.pos.x, y: target.pos.y + 1.1, z: target.pos.z });
      m.setInput({ fire: true });
      m.step(0.05);
      m.setInput({ fire: false });
      m.step(0.45);
    }
    return { before, moved, after: m.state() };
  });
  expect(Math.hypot(r.moved.player.pos.x - r.before.player.pos.x, r.moved.player.pos.z - r.before.player.pos.z)).toBeGreaterThan(4);
  expect(r.after.weapon.id).toBe('revolver');
  expect(r.after.kills).toBe(1);
  expect(errors).toEqual([]);
});

test('enemies hunt, hurt, die and leave their bodies, without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/?test=1');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });

  const r = await page.evaluate(async () => {
    const m = (window as any).__morro;
    const frame = () => new Promise(requestAnimationFrame);
    m.drive();
    m.teleport({ x: -10, y: 0, z: 14 }, 0);
    const ids = [m.spawn('possessed', { x: -9, y: 0, z: 8 }), m.spawn('sprinter', { x: -13, y: 0, z: 5 })];
    // Standing still gets the player hurt.
    for (let i = 0; i < 20; i++) { m.step(0.25); await frame(); }
    const plates = m.state().plates.reduce((a: number, b: number) => a + b, 0) + m.state().health;
    m.game.sim.health.godMode = true;
    const mine = () => m.state().actors.filter((a: any) => ids.includes(a.id));
    for (let i = 0; i < 60 && mine().some((a: any) => a.alive); i++) {
      const at = m.state().player.pos;
      const near = mine().filter((a: any) => a.alive).sort((a: any, b: any) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z) - Math.hypot(b.pos.x - at.x, b.pos.z - at.z))[0];
      m.aimAt({ x: near.pos.x, y: near.pos.y + 1.1, z: near.pos.z });
      m.setInput({ fire: true });
      m.step(0.05);
      m.setInput({ fire: false });
      m.step(0.4);
      await frame();
    }
    return { plates, enemies: mine() };
  });
  expect(r.plates).toBeLessThan(250);
  expect(r.enemies.map((e: any) => e.alive)).toEqual([false, false]);
  expect(errors).toEqual([]);
});
