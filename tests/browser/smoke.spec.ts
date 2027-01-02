import { expect, test, type Page } from '@playwright/test';
import { RAID } from '../../src/data/raid';
import { BONUS } from '../../src/data/economy';

/** The tests run on low graphics. One on each map doesn't, so that errors in the dear effects show. */
const fullGraphics = (page: Page) => page.addInitScript(() => localStorage.removeItem('morro.settings.v1'));

test('the trader, deployment and bank payout survive a reload and a failed second raid', async ({ page }) => {
  test.setTimeout(100_000);
  await page.addInitScript(() => {
    if (!localStorage.getItem('morro.stash')) localStorage.setItem('morro.stash', JSON.stringify({
      version: 1, raids: 3, out: 2, best: 500, items: { cash: 6, pelt: 1 },
    }));
  });
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('morro.stash')!));
  const action = (key: string) => page.locator(`[data-action="${key}"]:visible`).click();
  await page.goto('/?test=1&map=rio');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });
  await action('play:rio');
  expect((await save()).version).toBe(1);
  const details = page.locator('.prep-info');
  await expect(details).toBeHidden();
  await page.locator('[data-stored=pelt]').hover();
  await expect(details).toBeVisible();
  await page.locator('.prep-wallet').hover();
  await expect(details).toBeHidden();
  await page.locator('[data-stored=pelt]').focus();
  await expect(details).toBeVisible();
  await page.locator('[data-tab=trader]').click();
  await expect(details).toBeHidden();
  await action('trade:sell');
  await action('trade:rifle');
  await action('trade:medkit');
  await page.locator('[data-tab=all]').click();
  await page.locator('[data-stored=rifle]').click();
  await expect(page.locator('[data-slot=secondary]')).toHaveAttribute('data-id', 'rifle');
  await page.locator('[data-stored=medkit]').dragTo(page.locator('[data-slot="pack-3"]'));
  await expect(page.locator('[data-slot="pack-3"]')).toHaveAttribute('data-id', 'medkit');
  await page.locator('[data-slot="pack-3"]').dragTo(page.locator('[data-stash]'));
  await expect(page.locator('[data-stored=medkit]')).toBeVisible();
  const before = await save();
  expect(before).toMatchObject({ raids: 3, gear: { rifle: 1, medkit: 1 }, items: { pelt: 1 } });
  await action('quit');
  expect(await save()).toEqual(before);
  await action('play:rio');
  await page.locator('[data-tab=all]').click();
  await page.locator('[data-stored=rifle]').click();
  await expect(page.locator('[data-slot=secondary]')).toHaveAttribute('data-id', 'rifle');
  await page.locator('input[name=contract]').check();
  await expect(page.locator('input[name=contract]')).toBeChecked();
  await action('deploy');
  expect((await save()).gear).toEqual({ medkit: 1 });
  // Use the live save path. A driven session deliberately suppresses disk writes.
  await page.evaluate(({ dusk, departure, travel }) => {
    const m = (window as any).__morro;
    const sim = m.game.sim, { raid } = sim;
    sim.health.godMode = true;
    const c = raid.containers.find((box: any) => box.kind === 'vault');
    raid.time = dusk;
    m.teleport({ x: c.pos.x - Math.sin(c.yaw) * 1.2, y: c.pos.y, z: c.pos.z - Math.cos(c.yaw) * 1.2 });
    m.aimAt({ ...c.pos, y: c.pos.y + 0.6 });
    const step = (use: boolean, n: number) => {
      const input = { ...m.game.input.frame, use };
      for (let i = 0; i < n; i++) sim.step(input);
    };
    step(true, 650);
    if (!raid.logRecovered) throw new Error('Bank log not recovered');
    sim.inventory.close();
    const stop = raid.exits[0];
    raid.time = departure - 5;
    step(false, 3);
    m.teleport(stop.train);
    step(false, 3);
    if (raid.on !== stop || raid.aboard) throw new Error('Metro should wait with the player on it');
    step(false, Math.ceil(travel * 120));
    if (raid.state !== 'out') throw new Error('Boarding failed');
  }, { ...RAID.clock, travel: RAID.transport.countdown + RAID.transport.ride });
  await expect.poll(async () => (await save()).out).toBe(3);
  expect(await save()).toMatchObject({ raids: 4, credit: before.credit + BONUS, gear: { rifle: 1, medkit: 1 } });
  await page.reload();
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });
  await action('play:rio');
  await page.locator('[data-tab=all]').click();
  await page.locator('[data-stored=rifle]').click();
  await expect(page.locator('[data-slot=secondary]')).toHaveAttribute('data-id', 'rifle');
  await action('deploy');
  await page.evaluate((time) => {
    const { sim } = (window as any).__morro.game;
    sim.raid.time = time;
    sim.step(sim.input);
  }, RAID.clock.departure);
  await expect(page.locator('.m-menus[data-screen=expired]')).toBeVisible();
  const lost = await save();
  expect(lost).toMatchObject({ raids: 5, out: 3, credit: before.credit + BONUS, items: { pelt: 1 } });
  expect(lost.gear).toEqual({ medkit: 1 });
});

test('a live raid darkens and the last departure ends it even with the backpack open', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await fullGraphics(page);
  await page.goto('/?map=rio&start=7');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });
  await page.keyboard.press('F2');
  await page.getByLabel('Raid clock speed').selectOption('15');
  await page.keyboard.press('F2');
  const samples = await page.evaluate(async ({ dusk, night, finalCall, departure }) => {
    const m = (window as any).__morro;
    m.drive();
    const { raid, health, inventory } = m.game.sim;
    health.godMode = true;
    const sample = async (time: number) => {
      raid.time = time;
      m.step(0.05);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return m.game.stage.sun.intensity;
    };
    const asleep = () => m.game.sim.enemies.list.filter((enemy: any) => enemy.dormant).length;
    const day = await sample(0), sleepers = asleep();
    const startHeight = m.game.sky.material.uniforms.sunDir.value.y;
    const elapsed = raid.time;
    await sample(dusk);
    const duskHeight = m.game.sky.material.uniforms.sunDir.value.y;
    const twilight = await sample((dusk + night) / 2), dark = await sample(night);
    const remaining = asleep();
    await sample(finalCall);
    const allCalled = raid.exits.every((e: any) => raid.isCalled(e));
    m.setInput({ bag: true });
    m.step(0.05);
    m.setInput({ bag: false });
    const opened = inventory.open;
    await sample(departure - 0.025);
    return { day, twilight, dark, sleepers, remaining, allCalled, opened, closed: !inventory.open, state: raid.state,
      elapsed, startHeight, duskHeight };
  }, RAID.clock);
  expect(samples.elapsed).toBeCloseTo(0.75);
  expect(samples.startHeight).toBeGreaterThan(samples.duskHeight);
  expect(samples.duskHeight).toBeGreaterThan(0);
  expect(samples.day).toBeGreaterThan(samples.twilight);
  expect(samples.sleepers).toBeGreaterThan(0);
  expect(samples.remaining).toBe(0);
  expect(samples.twilight).toBeGreaterThan(samples.dark);
  expect(samples).toMatchObject({ allCalled: true, opened: true, closed: true, state: 'expired' });
  await expect(page.locator('.m-menus[data-screen=expired]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('boots, moves, shoots a target down and logs no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await fullGraphics(page);
  await page.goto('/?test=1&map=laje');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });

  const r = await page.evaluate(() => {
    const m = (window as any).__morro;
    const before = m.drive();
    m.setInput({ moveY: 1, sprint: true });
    const moved = m.step(1);
    m.setInput({ moveY: 0, sprint: false, slot1: true });
    m.step(0.1);
    m.setInput({ slot1: false });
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
  await page.goto('/?test=1&map=laje');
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

test('a raid can be searched and left with what was found, without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/?test=1');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });

  const found = await page.evaluate(async () => {
    const m = (window as any).__morro;
    m.drive();
    const { raid, health } = m.game.sim;
    health.godMode = true;
    const [c] = raid.containers;
    m.teleport({ x: c.pos.x - Math.sin(c.yaw) * 1.2, y: c.pos.y + 0.05, z: c.pos.z - Math.cos(c.yaw) * 1.2 });
    m.aimAt({ x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z });
    m.step(0.1);
    m.setInput({ use: true });
    m.step(3);
    m.setInput({ use: false });
    // Money goes by itself, everything else takes a click.
    m.step(1);
    c.items.forEach((_: unknown, i: number) => m.game.sim.inventory.order({ do: 'quick', from: { at: 'box', i } }));
    m.step(0.1);
    const exit = raid.landing;
    if (raid.exits.length !== 3 || !exit) throw new Error('Expected one coastal landing, the Metro and the cargo plane');
    const there = () => m.teleport({ x: exit.pos.x, y: exit.pos.y + 0.05, z: Math.max(exit.pos.z, exit.boat.z - 3.8) });
    there();
    m.step(0.1);
    m.setInput({ use: true });
    m.step(0.1);
    m.setInput({ use: false });
    if (raid.called !== exit) throw new Error('The signal did not call the pickup');
    m.teleport({ x: c.pos.x, y: c.pos.y + 0.05, z: c.pos.z });
    m.step(raid.left + 0.1);
    if (!raid.boarding || raid.at === exit) throw new Error('The pickup did not arrive while away');
    there();
    m.step(0.1);
    if (raid.on) throw new Error('Standing beside the boat counted as being on it');
    const boardingHud = async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return {
        prompt: document.querySelector('.m-use span')!.textContent,
        width: document.querySelector('.m-use i')!.getBoundingClientRect().width,
      };
    };
    const arrived = await boardingHud();
    m.step(raid.left / 2);
    const waiting = await boardingHud();
    m.teleport({ x: exit.boat.x, y: exit.boat.y + 0.55, z: exit.boat.z - 2.8 });
    m.step(0.2);
    if (raid.on !== exit || raid.aboard) throw new Error('Expected to be on deck before departure');
    const onDeck = await boardingHud();
    if (!onDeck.prompt?.includes('LEAVING IN')) throw new Error('Missing passenger countdown');
    // The stay on board and the ride.
    m.step(28);
    const haul = m.game.sim.inventory.haul();
    // The driven fixture still starts with its test rifle and spare plates.
    return { finds: new Set(haul).size, plates: health.spare > 0, arrived, waiting };
  });
  expect(found.arrived.prompt).toContain('GET ON THE BOAT');
  expect(found.waiting.prompt).toContain('LEAVES IN');
  expect(found.waiting.width).toBeGreaterThan(0);
  expect(found.waiting.width).toBeLessThan(found.arrived.width);
  expect(found.finds).toBeGreaterThan(0);
  const rows = page.locator('.m-menus[data-screen=out] .m-loot:visible > div');
  await expect(rows.filter({ hasNotText: 'Stored' })).toHaveCount(found.finds);
  await expect(rows.filter({ hasText: 'Stored' }).first()).toBeVisible();
  if (found.plates) await expect(rows.filter({ hasText: 'Plate' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.getByRole('button', { name: 'Practice arena' })).toBeVisible();
  expect(errors).toEqual([]);
});
