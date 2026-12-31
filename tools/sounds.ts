/** Audition page for src/audio: npm run dev, then /tools/sounds.html. */
import { GameAudio } from '../src/audio/audio';
import { renderSound, variantCount } from '../src/audio/synth';
import { SOUNDS, type SoundName } from '../src/data/sounds';

const audio = new GameAudio();
addEventListener('pointerdown', () => audio.unlock(), { capture: true });
addEventListener('keydown', () => audio.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => audio.setHidden(document.hidden));

const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const value = (id: string) => Number(input(id).value);
for (const el of document.querySelectorAll('input')) {
  const show = () => { el.nextElementSibling!.textContent = el.value; };
  el.addEventListener('input', show);
  show();
}
input('volume').addEventListener('input', () => audio.setVolume(value('volume')));
input('ambience').addEventListener('input', () => audio.setAmbience({ city: value('ambience'), forest: 0, sea: 0 }));

function play(name: SoundName) {
  audio.unlock();
  const d = value('distance');
  const a = (value('bearing') * Math.PI) / 180;
  // The listener stays at the origin looking along -Z.
  audio.play(name, d > 0 ? { pos: { x: d * Math.sin(a), y: 0, z: -d * Math.cos(a) } } : {});
}

/** Peak and loudest 50 ms, so levels can be compared by eye. */
function levels(name: SoundName): string {
  const sr = 44100;
  const data = renderSound(name, 0, sr);
  const win = Math.round(sr * 0.05);
  let peak = 0;
  let sum = 0;
  let loudest = 0;
  data.forEach((s, i) => {
    peak = Math.max(peak, Math.abs(s));
    sum += s * s - (i >= win ? data[i - win] ** 2 : 0);
    loudest = Math.max(loudest, sum / win);
  });
  const db = (x: number) => (20 * Math.log10(x)).toFixed(0);
  return `peak ${db(peak)} / rms ${db(Math.sqrt(loudest))} dB, ${(data.length / sr).toFixed(2)} s, ${variantCount(name)}x`;
}

function button(parent: string, label: string, detail: string, onClick: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  if (detail) b.appendChild(document.createElement('small')).textContent = detail;
  b.addEventListener('click', onClick);
  document.getElementById(parent)!.appendChild(b);
}

/** Fire repeatedly at a weapon's cadence, to hear whether it stays articulate. */
function burst(name: SoundName, count: number, gapMs: number) {
  for (let i = 0; i < count; i++) setTimeout(() => play(name), i * gapMs);
}
button('tools', 'SMG burst (13/s)', '', () => burst('smg_fire', 20, 77));
button('tools', 'Minigun burst', '', () => burst('minigun_fire', 40, 45));
button('tools', 'Revolver x6', '', () => burst('revolver_fire', 6, 350));
button('tools', 'Walk', '', () => burst('footstep', 10, 380));
for (const name of SOUNDS) button('sounds', name, levels(name), () => play(name));
