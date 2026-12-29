# Gameplay

How combat behaves now, and what the owner decided. Exact numbers live in `src/data`. F2 in the game opens a panel that
edits them live and copies the changes as text.

## Owner's decisions

- Modern Call of Duty movement plus momentum tech: slide hops chain up to a speed cap.
- Partial health regeneration plus armour plates.
- Crisp low-poly look by default. The pixel look is a setting.
- Plenty of feedback: hit markers, tracers, a ring with grey arcs for sounds and red arcs for hits taken, and a vignette
  that makes dying obvious.
- Gritty, not cartoony: deep shadows, muted colours, dark corners, dirty walls and floors. Made darker and grimmer at the
  owner's request.
- A lot of blood in the air, on the floor and on the walls. Less on the bodies, which soon looked painted: patches of red and
  dark red that leave skin and clothes visible until near death. Levers: `gore`, `goreDark` and `goreSize` in `fx.ts`.
- A frame counter in the top right corner, on by default. It can be switched off in the settings.
- Bullets draw short, fat, glowing streaks, as in Escape from Duckov.
- Enemies stand in the way. Being surrounded has to mean trouble.
- Better looks must not need better hardware.
- Guns must kick. The revolver and above all the shotgun jolt the whole view, and the SMG climbs hard, as in Modern
  Warfare (raised twice at the owner's request). The shotgun has to feel like the strongest gun up close.
- Sprint is a toggle: it runs until the player stops or presses again.
- Movement at Quake's pace, about 30% faster than at first, and climbing onto single-storey roofs.
- A wide shotgun pattern and a looser SMG. The minigun stays spammy. Fine balance can wait.
- **Sound will matter a lot:** guns and running draw enemies, walking doesn't.
- The forest is the favela's opposite: larger, emptier, with open trails and deep forest. It lies above the hilltop on
  the same map, about four times the favela's size, with a third way out, few but rich finds and a possible start. Its own
  threat comes later. Undergrowth hides the player and rustles.
- The forest's look is approved. It is built by hand in `mata.ts`, using blocks only where they help.
- Later: a dive.

## Movement

| Move | Behaviour |
|---|---|
| Walk, sprint, tac sprint | 6.2, 8.6 and 10.4 m/s. Shift toggles sprint, a quick double tap starts tac sprint for up to 2.5 s. No stamina. Holding instead is a setting |
| Slide | Crouch while sprinting. Starts at 11.6 m/s, lasts 0.9 s on the flat, gains speed downhill |
| Slide hop | Jump out of a slide keeps the speed, landing into another adds 0.8 m/s, up to 13.5 |
| Mantle | Move at a ledge 0.6 to 3.1 m high and jump, so a storey can be climbed. Ledges up to 1.1 m are vaulted at speed |

Tac sprint isn't available while reloading. Shooting and aiming interrupt sprint. It resumes 0.36 s after the last shot, so the
gun mostly stays up between shots, or at once when Shift is pressed again. A press only stops a sprint that is running.

## Weapons

| Weapon | Against 60 HP | Role |
|---|---|---|
| Machete | 2 swings or 1 charged chop | Quiet, 2.5 times the damage to an enemy that hasn't noticed. Right mouse guards |
| Revolver | 2 body, 1 head | Accurate, unlimited spare rounds |
| Shotgun | 1 shell within 7 m, 10 m aimed | Knocks down. Reloads shell by shell, firing interrupts it |
| SMG | 5 body, 3 head | Recoil follows a fixed pattern, so it can be learned |

- V swings the machete from any gun. E kicks: little damage, always knocks light enemies down.
- Kick has three parts. Recoil moves the aim: about 4 degrees for the revolver, 8 for the shotgun, 30 over an SMG
  magazine. The gun model rears up on springs. A camera punch (roll, push back, wider view) adds weight without moving
  the aim, and follows the motion setting.
- Recoil comes back by itself. What the player pulled down stays as their aim.
- Legs take 60% damage. Arms count as the body.
- **What looks like a hit is one.** Hitboxes follow the drawn body, arms and feet included. Shots at moving enemies are also
  tried where the enemy was up to 0.04 s ago, since the picture is always a little old, and grazes within 3.5 cm count.
- Every bullet blinks and lights up the spot it lands on, and the effects grow with distance. Every bullet
  and pellet draws a glowing streak, yellow for the player's and red for the enemies'. Hits are still decided at once: the
  streak only shows them, and the mark and the blood wait until it gets there. There is no smoke at the muzzle: beside the
  crosshair it read as a hit.
- Guarding with the machete lets 20% of a blow from the front through and staggers the attacker.

## Health

100 HP and three plates of 50 that absorb damage first. After 5 s without damage, health returns up to 50. X inserts a
plate in 1 s.

## Enemies

| Enemy | HP | Speed | Attack |
|---|---|---|---|
| Possessed | 60 | 3 to 4.4 m/s | Raises both arms, then claws for 12 |
| Sprinter | 120 | 7.6 to 8.3 m/s | Crouches and leaps from up to 6 m for 21, slashes for 14 each, hops away and circles |
| Electrician | 105 | 3.7 to 4.2 m/s | Throws volleys of 2 or 3 lightning balls for 14 each, runs to another spot. Up close he holds on and shocks |
| Bruiser | 260 | 2.6 to 2.9 m/s | Spins up a minigun for 0.6 s, then fires 48 rounds of 3 in 3.4 s. Kicks whoever comes close for 15 and throws them back |

- **Dodging:** attacks aim where the player is heading, then commit. Walking straight on gets hit, changing direction after
  the wind-up starts doesn't.
- **Crowd:** two enemies attack at once, with 0.4 s between blows. The rest surround the player and wait. One that attacks
  from out of view growls first.
- **In the way:** nobody walks through an enemy who is standing. Brushing past one slows the player to 3.4 m/s. Most can
  be shouldered aside at about 1 m/s, a Bruiser hardly at all. A Possessed waiting for a turn also steps into the path of a
  player who tries to leave. Getting 4 m out of a ring of three takes about 0.6 s, of five to seven 1 to 2 s, and running
  straight into one costs 2 s or more. A kick or a kill opens the way, and the ones lying down can be walked over. Levers:
  `yields` and `bars` for each enemy, `CROWD.leaves`, `MOVEMENT.bodies`.
- **Shooters:** at most two shoot at once, on top of the two who strike, and the second starts 0.9 s after the first. The
  charge and the barrels are heard from anywhere in range, so they don't growl.
- **Electrician:** the first ball goes where the player is, the second where they are heading. Changing direction dodges the
  volley. The balls light up their surroundings and are slow enough to see coming (18 m/s). Killed or knocked over while one
  grows in his hand, he goes off: 45 damage to every enemy within 3.2 m, 12 to the player.
- **Bruiser:** his aim follows at 5.2 m/s, so strafing takes some hits and sprinting outruns it. He keeps firing at the last
  spot for 0.8 s when the player takes cover, then rests about 2 s. Nothing throws him over: 56 leg damage, or half the
  knockdown chance of a shell or kick, puts him on one knee for 1.4 s, and then not again for 3.5 s. He doesn't climb and
  doesn't fit up the house stairs.
- **No way to the player:** Electricians and Bruisers look for a place to shoot from, such as across from a window. Deep inside
  the house's upper floor nothing reaches the player but the ones who fit up the stairs.
- **Bodies stop shots:** bullets and balls hit the first body in the way, friend or not. Whoever gets hit fights back.
- **Senses:** calm enemies see 24 m in a cone and hear shots, steps and impacts, less through walls. They come to look, search
  around the clue and calm down after 25 s. Crouching makes the player harder to spot. Shouts, deaths and bodies alert others.
- **Infighting:** one that hits another starts a fight between them for up to 8 s.
- **Reactions:** quick damage makes them flinch, but automatic fire can't hold them forever. Leg damage trips them. Kicks and
  close shotgun blasts knock them down and into their neighbours. The Possessed and the Sprinter both get up again.
- **Navigation:** they use stairs, drop off roofs and climb ledges up to 2.1 m. Only the Bruiser can't climb.

## Noise

Every sound the player makes has a radius in which enemies who don't know about them can hear it. Walls take about half.

| Sound | Metres in the open |
|---|---|
| Crouching, walking, sprinting, tac sprint | 2, 7, 22, 28 |
| Sliding, climbing, landing | 14, 6, 9 or more from high up |
| Machete, kick, bullet hitting a wall | 4, 8, 11 |
| SMG, revolver, shotgun | 60, 75, 100 |

- In undergrowth and in the stream the player's steps and slides carry 1.7 times as far: walking 12 m, sprinting 37.
- After a quiet sound they walk over to look. After a gunshot they run.
- The bar at the bottom of the screen shows how far the player is heard, and turns amber when somebody did.
- Shouts carry the player's position to others within 27 m, so one that notices brings its neighbours.
- Sounds behind walls reach the player duller and quieter.

## Raids

The title screen starts a raid in Morro do Sereno, the first district. Rules are in `src/data/raid.ts`, finds in `loot.ts`.

- **District:** 72 x 84 m, five levels climbing 12 m from the street to the football court, the boss's house and the water
  tower. Flat roofs continue the lane behind them. The forest lies above that. A raid begins at
  either end of the street or at the far end of the forest. `?start=1`, `2` or `3` always picks the same one, 3 is the forest.
- **Enemies:** 53, 15 of them in the forest, all calm. They stroll around where they were placed, so a quiet corner doesn't stay quiet.
- **Searching:** hold F in front of a container with a lit strip. It makes noise. The safes take 5 s, carry 26 m and
  hold the best finds. Some containers also hold ammo, a plate or a medkit. Pickups in the map don't come back during a raid.
- **Backpack:** 8 finds. When it is full a better find replaces the cheapest one, so there is no inventory screen.
- **Alarm:** gunshots fill it, running doesn't. Full, it brings a group that knows where the player is, larger each time.
- **Getting out:** the Kombi on the street, the water tower on the hilltop or the jeep at the far corner of the forest. F signals, then hold out 25 s in the zone while a
  horn calls everyone within 65 m and two groups arrive. Outside the zone the clock runs backwards.
- **The end:** getting out moves the backpack into the stash, which is saved in the browser. Dying, restarting or leaving
  loses it. Weapons and ammo are always given back in full.

Measured with a bot that loots level 1 without fighting: 3 to 8 enemies end up in the fight when it walks, 6 to 16 when it
sprints, 23 to 29 when it also fires a shotgun shell every 5 s.

## Forest

144 x 144 m between the last houses and a ridge 16 m higher. Three gaps in the top row of houses lead in. Layout in
`src/data/maps/mata.ts`, how plants behave in `flora.ts`.

- **Trails** are moonlit, quiet and open: the player is seen there as anywhere else. The main one runs from the start in the
  north-west over a clearing with a giant tree and across the stream to the middle gap.
- **Deep forest** hides. Ferns hide whoever crouches, bushes whoever stands, and it takes about a metre of leaves in
  between. Within 4 m nothing hides the player. Leaves stop no bullets.
- Leaves within 1.5 m of whoever is looking don't count, so nobody is blind inside a bush.
- Nobody sees farther than the mist lets the player see: about 39 m in the deep, 66 m on trails.
- **Places:** a chapel (west), a plane wreck away from every trail, a hunters' camp and a radio mast (north), and the jeep
  (north-east). Two or three containers each and nothing in between, with finds of their own: a gold nugget, a jaguar pelt.
- **Finding the way:** there is no flashlight. Warm light marks each place, the mast's red light shows over the trees, and the
  ground falls towards the favela.

Measured with a guard 12 m away looking at the player: standing on a trail 9 of 12 were noticed within half a second,
crouching in dense undergrowth 6 of 31.

## Drops

Kills drop SMG rounds, shells, plates or medkits: 70% of the Possessed, every Sprinter and Electrician, three from a Bruiser, and always after two kills without
one. What the player lacks is likelier. Drops vanish after 60 s. The ones placed in the arena return after 20 s.

## Waves

G starts them, with full health and plates, and also cuts a rest short. 0 stops them.

- Eight waves are listed in `src/data/waves.ts`. Each has every kind, so all can be tested from the first. After the eighth they go on growing, up to 24 alive at once.
- Enemies arrive in groups of 3 to 5 from one side, every 3 to 6 s, out of sight. The next group hurries when two or fewer
  are left, waits while the wave's limit is alive, and comes at half the pace while the player has under 35% of health and
  plates.
- From wave 4, three enemies strike at once instead of two.
- 15 s of rest between waves. What the map placed is back at once, and the practice turret is off throughout.
- 24 enemies at once cost about 3 ms per frame at 1080p on the owner's PC.

## Practice arena

Steel plates and dummies stand on the range. The turret in the back court fires only at players inside the striped area. A
few enemies who haven't noticed the player wait in and around the house. Number keys call more, who hunt at once:

| Key | Calls |
|---|---|
| 5, 6 | One Possessed, one Sprinter |
| 7, 8 | One Electrician, one Bruiser |
| 9 | Five Possessed, two Sprinters and an Electrician |
| 0 | Removes all of them |
