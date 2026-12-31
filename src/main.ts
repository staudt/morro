import './ui/ui.css';
import { MAPS, type MapName } from './data/maps';
import { Game } from './game';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;
const params = new URLSearchParams(location.search);

try {
  const map = params.get('map');
  // Tests get the same raid every time.
  const seed = params.has('test') ? 1 : (Math.random() * 2 ** 32) >>> 0;
  // For playtests: ?start=2 always begins at the second start. On the old map 3 is the forest and 4 downtown.
  const start = params.has('start') ? Number(params.get('start')) - 1 : null;
  // Raids are by day or by night at random, unless ?sky=day or ?sky=night says which.
  const sky = params.get('sky');
  const game = new Game(canvas, ui, map && map in MAPS ? map as MapName : 'rio', seed, start, sky === 'day' || sky === 'night' ? sky : params.has('test') ? 'night' : null);
  if (import.meta.env.DEV || params.has('test')) (await import('./debug/testApi')).installTestApi(game);
  (await import('./debug/tuning')).installTuning(() => document.exitPointerLock());
  await game.load();
  document.body.dataset.ready = 'true';
} catch (e) {
  console.error(e);
  ui.textContent = 'Morro could not start. It needs a browser with WebGL 2.';
  ui.style.cssText = 'color:#ffb347;font:18px sans-serif;padding:2rem';
}
