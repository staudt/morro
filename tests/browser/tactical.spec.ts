import { expect, test } from '@playwright/test';

test('the tactical map toggles and shares a waypoint with the live raid', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?test=1&map=rio');
  await page.waitForSelector('body[data-ready=true]', { timeout: 45_000 });
  await page.evaluate(() => (window as any).__morro.drive());

  const tactical = page.locator('.m-tactical');
  const atlas = tactical.locator('canvas.m-atlas');
  const clear = tactical.locator('[data-clear-ping]');
  const waypoint = page.locator('.m-waypoint');

  await expect(page.locator('.m-mini')).toBeVisible();
  await expect(tactical).toBeHidden();
  await page.keyboard.press('KeyM');
  await expect(tactical).toBeVisible();
  await expect(clear).toBeDisabled();

  const elapsed = await page.evaluate(() => {
    const m = (window as any).__morro;
    const raid = m.game.sim.raid, before = raid.time;
    m.step(0.1);
    return raid.time - before;
  });
  expect(elapsed).toBeGreaterThan(0);

  await atlas.click({ button: 'middle' });
  await expect(clear).toBeEnabled();
  await atlas.click({ button: 'right' });
  await expect(clear).toBeDisabled();
  await atlas.click();
  await expect(clear).toBeEnabled();
  await page.keyboard.press('KeyM');
  await expect(tactical).toBeHidden();
  await expect(waypoint).toBeVisible();

  await page.keyboard.press('CapsLock');
  await expect(tactical).toBeVisible();
  await atlas.click({ button: 'right' });
  await expect(clear).toBeDisabled();
  await page.keyboard.press('CapsLock');
  await expect(tactical).toBeHidden();
  await expect(waypoint).toBeHidden();

  await page.evaluate(async () => {
    const m = (window as any).__morro;
    const { x, y, z } = m.state().player.pos;
    m.aimAt({ x, y: y - 1, z: z - 0.3 });
    m.step(0.05);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await page.locator('#view').click({ button: 'middle' });
  await expect(waypoint).toBeVisible();

  await page.keyboard.press('KeyM');
  await expect(tactical).toBeVisible();
  await expect(clear).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(tactical).toBeHidden();

  // Sample the solid gold waypoint on the minimap after each camera rotation.
  const pingDirection = () => page.locator('.m-mini canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    let x = 0, y = 0, count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] !== 255 || pixels[i + 1] !== 186 || pixels[i + 2] !== 64) continue;
      x += (i / 4) % width;
      y += Math.floor(i / 4 / width);
      count++;
    }
    if (!count) return null;
    const dx = x / count - width / 2, dy = y / count - height / 2;
    if (Math.abs(dx) < width / 8 && dy < -height / 8) return 'up';
    if (dx > width / 8 && Math.abs(dy) < height / 8) return 'right';
    return null;
  });
  await page.evaluate(() => {
    const m = (window as any).__morro;
    const north = m.game.sim.player.pos.clone();
    north.z -= 25;
    m.game.tactical.ping = north;
    m.setInput({ yaw: 0 });
    m.step(0.05);
  });
  await expect.poll(pingDirection).toBe('up');
  await page.evaluate(() => {
    const m = (window as any).__morro;
    m.setInput({ yaw: Math.PI / 2 });
    m.step(0.05);
  });
  await expect.poll(pingDirection).toBe('right');
  expect(errors).toEqual([]);
});
