# Gameplay

How combat behaves now, and what the owner decided. Exact numbers live in `src/data`. F2 in the game opens a panel that
edits them live and copies the changes as text.

## Owner's decisions

- Modern Call of Duty movement plus momentum tech: slide hops chain up to a speed cap.
- Partial health regeneration plus armour plates.
- Crisp low-poly look by default. The pixel look is a setting.
- Plenty of feedback: hit markers, tracers, a ring with grey arcs for sounds and red arcs for hits taken, and a vignette
  that makes dying obvious.
- Gritty, not cartoony: deep shadows, muted colours, dark corners.
- Guns must kick. The revolver and above all the shotgun jolt the whole view, and the SMG climbs hard, as in Modern
  Warfare (raised twice at the owner's request). The shotgun has to feel like the strongest gun up close.
- Sprint is a toggle: it runs until the player stops or presses again.
- Later: a dive.

## Movement

| Move | Behaviour |
|---|---|
| Walk, sprint, tac sprint | 4.8, 6.6 and 8.2 m/s. Shift toggles sprint, a quick double tap starts tac sprint for up to 2.5 s. No stamina. Holding instead is a setting |
| Slide | Crouch while sprinting. Starts at 9 m/s, lasts 0.9 s on the flat, gains speed downhill |
| Slide hop | Jump out of a slide keeps the speed, landing into another adds 0.6 m/s, up to 10.5 |
| Mantle | Move at a ledge 0.6 to 2.1 m high and jump. Ledges up to 1.1 m are vaulted at speed |

Tac sprint isn't available while reloading. Shooting and aiming interrupt sprint. It resumes 0.6 s after the last shot, so the gun
stays up between shots.

## Weapons

| Weapon | Against 60 HP | Role |
|---|---|---|
| Machete | 2 swings or 1 charged chop | Quiet. Right mouse guards |
| Revolver | 2 body, 1 head | Accurate, unlimited spare rounds |
| Shotgun | 1 shell within 10 m, 14 m aimed | Knocks down. Reloads shell by shell, firing interrupts it |
| SMG | 5 body, 3 head | Recoil follows a fixed pattern, so it can be learned |

- V swings the machete from any gun. E kicks: little damage, always knocks light enemies down.
- Kick has three parts. Recoil moves the aim: about 4 degrees for the revolver, 8 for the shotgun, 30 over an SMG
  magazine. The gun model rears up on springs. A camera punch (roll, push back, wider view) adds weight without moving
  the aim, and follows the motion setting.
- Recoil comes back by itself. What the player pulled down stays as their aim.
- Legs take 60% damage.

## Health

100 HP and three plates of 50 that absorb damage first. After 5 s without damage, health returns up to 50. X inserts a
plate in 1 s.

## Practice arena

Steel plates and dummies with a Possessed's body and health. The turret in the back court fires only at players inside the
striped area. Each kill returns some ammo and a plate, until real drops exist.
