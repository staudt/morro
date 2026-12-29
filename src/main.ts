import './ui/ui.css';
import { Game } from './game';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;
const params = new URLSearchParams(location.search);

try {
  const game = new Game(canvas, ui);
  if (import.meta.env.DEV || params.has('test')) (await import('./debug/testApi')).installTestApi(game);
  (await import('./debug/tuning')).installTuning(() => document.exitPointerLock());
  await game.load();
  document.body.dataset.ready = 'true';
} catch (e) {
  console.error(e);
  ui.textContent = 'Morro could not start. It needs a browser with WebGL 2.';
  ui.style.cssText = 'color:#ffb347;font:18px sans-serif;padding:2rem';
}
