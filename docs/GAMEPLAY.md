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

Tac sprint isn't available while reloading. Shooting and aiming interrupt sprint. It resumes 0.36 s after the last shot, so the
gun mostly stays up between shots, or at once when Shift is pressed again. A press only stops a sprint that is running.

## Weapons

| Weapon | Against 60 HP | Role |
|---|---|---|
| Machete | 2 swings or 1 charged chop | Quiet, 2.5 times the damage to an enemy that hasn't noticed. Right mouse guards |
| Revolver | 2 body, 1 head | Accurate, unlimited spare rounds |
| Shotgun | 1 shell within 10 m, 14 m aimed | Knocks down. Reloads shell by shell, firing interrupts it |
| SMG | 5 body, 3 head | Recoil follows a fixed pattern, so it can be learned |

- V swings the machete from any gun. E kicks: little damage, always knocks light enemies down.
- Kick has three parts. Recoil moves the aim: about 4 degrees for the revolver, 8 for the shotgun, 30 over an SMG
  magazine. The gun model rears up on springs. A camera punch (roll, push back, wider view) adds weight without moving
  the aim, and follows the motion setting.
- Recoil comes back by itself. What the player pulled down stays as their aim.
- Legs take 60% damage. Arms count as the body.
- **What looks like a hit is one.** Hitboxes follow the drawn body, arms and feet included. Shots at moving enemies are also
  tried where the enemy was up to 0.04 s ago, since the picture is always a little old, and grazes within 3.5 cm count.
- Every bullet blinks and lights up the spot it lands on, and the effects grow with distance. Tracers leave a line that
  fades in 0.3 s. There is no smoke at the muzzle: beside the crosshair it read as a hit.
- Guarding with the machete lets 20% of a blow from the front through and staggers the attacker.

## Health

100 HP and three plates of 50 that absorb damage first. After 5 s without damage, health returns up to 50. X inserts a
plate in 1 s.

## Enemies

| Enemy | HP | Speed | Attack |
|---|---|---|---|
| Possessed | 60 | 2.4 to 3.5 m/s | Raises both arms, then claws for 12 |
| Sprinter | 120 | 5.9 to 6.5 m/s | Crouches and leaps from up to 5 m, slashes for 8 each, hops away and circles |
| Electrician | 105 | 3 to 3.4 m/s | Throws volleys of 2 or 3 lightning balls for 14 each, runs to another spot. Up close he holds on and shocks |
| Bruiser | 260 | 2.1 to 2.3 m/s | Spins up a minigun for 0.6 s, then fires 48 rounds of 3 in 3.4 s. Kicks whoever comes close for 15 and throws them back |

- **Dodging:** attacks aim where the player is heading, then commit. Walking straight on gets hit, changing direction after
  the wind-up starts doesn't.
- **Crowd:** two enemies attack at once, with 0.4 s between blows. The rest surround the player and wait. One that attacks
  from out of view growls first.
- **Shooters:** at most two shoot at once, on top of the two who strike, and the second starts 0.9 s after the first. The
  charge and the barrels are heard from anywhere in range, so they don't growl.
- **Electrician:** the first ball goes where the player is, the second where they are heading. Changing direction dodges the
  volley. The balls light up their surroundings and are slow enough to see coming (15 m/s). Killed or knocked over while one
  grows in his hand, he goes off: 45 damage to every enemy within 3.2 m, 12 to the player.
- **Bruiser:** his aim follows at 4.1 m/s, so strafing takes some hits and sprinting outruns it. He keeps firing at the last
  spot for 0.8 s when the player takes cover, then rests about 2 s. Nothing throws him over: 56 leg damage, or half the
  knockdown chance of a shell or kick, puts him on one knee for 1.4 s, and then not again for 3.5 s. He doesn't climb and
  doesn't fit up the house stairs.
- **No way to the player:** Electricians and Bruisers look for a place to shoot from, such as across from a window. Deep inside
  the house's upper floor nothing reaches the player but the ones who fit up the stairs.
- **Bodies stop shots:** bullets and balls hit the first body in the way, friend or not. Whoever gets hit fights back.
- **Senses:** calm enemies see in a cone and hear shots, steps and impacts, less through walls. They come to look, search
  around the clue and calm down after 25 s. Crouching makes the player harder to spot. Shouts, deaths and bodies alert others.
- **Infighting:** one that hits another starts a fight between them for up to 8 s.
- **Reactions:** quick damage makes them flinch, but automatic fire can't hold them forever. Leg damage trips them. Kicks and
  close shotgun blasts knock them down and into their neighbours. The Possessed and the Sprinter both get up again.
- **Navigation:** they use stairs, drop off roofs and climb ledges.

## Drops

Kills drop SMG rounds, shells, plates or medkits: 70% of the Possessed, every Sprinter and Electrician, three from a Bruiser, and always after two kills without
one. What the player lacks is likelier. Drops vanish after 60 s. The ones placed in the map return after 20 s.

## Waves

G starts them, with full health and plates, and also cuts a rest short. 0 stops them.

- Eight waves are listed in `src/data/waves.ts`. Sprinters come from wave 2, Electricians from 3, Bruisers from 5. After
  the eighth they go on growing, up to 24 alive at once.
- Enemies arrive in groups of 3 to 5 from one side, every 3 to 6 s, out of sight. The next group hurries when two or fewer
  are left, waits while the wave's limit is alive, and comes at half the pace while the player has under 35% of health and
  plates.
- From wave 4, three enemies strike at once instead of two.
- 15 s of rest between waves. What the map placed is back at once, and the practice turret is off throughout.
- A test bot that aims well but never takes cover dies between waves 5 and 9, mostly to the minigun. Waves 1 to 3 cost it
  little.

## Practice arena

Steel plates and dummies stand on the range. The turret in the back court fires only at players inside the striped area. A
few enemies who haven't noticed the player wait in and around the house. Number keys call more, who hunt at once:

| Key | Calls |
|---|---|
| 5, 6 | One Possessed, one Sprinter |
| 7, 8 | One Electrician, one Bruiser |
| 9 | Five Possessed, two Sprinters and an Electrician |
| 0 | Removes all of them |
