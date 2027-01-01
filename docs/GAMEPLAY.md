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
- Downtown is the ruins of a city, with roads, buildings and more open ground. The favela is a hill, so downtown joins it at
  the bottom, on the side away from the forest.
- **Two human factions** who aren't possessed: Scavengers and Gangsters. Everybody attacks members of the other factions on sight, the
  possessed included. Gangsters avoid setting the possessed off and fight them when they are a threat. Scavengers avoid fights with
  anybody: they run, take a lot of damage before they die, and attack only at an advantage, such as shooting first, or when they
  can't avoid it. Later they throw a smoke grenade when they run. Gangs hold the top of the hill, Scavengers roam alone below and in the
  forest, and they took the place of some possessed rather than adding to them. Scavengers really empty containers.
- A third human faction, **the Militia**, dressed like the special police, with armour and military weapons. They have to be more organized than the
  others: they take cover and fight as a unit.
- A cable car goes from downtown over the favela to the forest, two cabins in opposite directions that meet in the middle, all the way and back.
  It is there to jump out of, anywhere. The map will grow and the line will move, so its route is worked out from the stations.
- **The final map starts at the beach**, inspired by Rio: sea, promenade, avenue, city. It grows north from there and replaces Morro do Sereno, which stays for testing.
- **Day and night:** each raid is one or the other, at random, and stays that way until it ends.
- The sea can be waded to about the waist, slower and slower, and no farther.
- **Looting works as in Call of Duty's DMZ:** Tab opens the backpack, a searched container opens beside it, and things are dragged, clicked or dropped with
  the right mouse button. Money, ammo and armour are collected without asking, and are always seen on their way. Everything else on the ground takes F.
- **Two guns and a blade.** A raid begins with the revolver, 18 rounds in all, and the marksman rifle, which is there for testing. Later the player chooses from the stash.
- **The same things share a slot:** 4 coffees, 2 medkits. A container fills up a started slot without asking.
- Later: a dive. Vests that hold plates, and other things to wear.

## Movement

| Move | Behaviour |
|---|---|
| Walk, sprint, tac sprint | 6.2, 8.6 and 10.4 m/s. Shift toggles sprint, a quick double tap starts tac sprint for up to 2.5 s. No stamina. Holding instead is a setting |
| Slide | Crouch while sprinting. Starts at 11.6 m/s, lasts 0.9 s on the flat, gains speed downhill |
| Slide hop | Jump out of a slide keeps the speed, landing into another adds 0.8 m/s, up to 13.5 |
| Mantle | Move at a ledge 0.6 to 3.1 m high and jump, so a storey can be climbed. Ledges up to 1.1 m are vaulted at speed |

In the sea everybody slows down with the depth, to 42% of their speed at 0.9 m. Jumps get lower, slides end or don't start, and steps splash and carry 1.5 times as far.
Levers: `WADE` in `src/data/sea.ts`.

Inside a cabin or under a balcony the ledge below the ceiling is climbed, not the roof above it.

Tac sprint isn't available while reloading. Shooting and aiming interrupt sprint. It resumes 0.36 s after the last shot, so the
gun mostly stays up between shots, or at once when Shift is pressed again. A press only stops a sprint that is running.

## Weapons

| Weapon | Against 60 HP | Role |
|---|---|---|
| Machete | 2 swings or 1 charged chop | Quiet, 2.5 times the damage to an enemy that hasn't noticed. Right mouse guards |
| Revolver | 2 body, 1 head | Accurate. Starts with three loads of 6, the one in the gun included, and carries 36 spare |
| Shotgun | 1 shell within 7 m, 10 m aimed | Knocks down. Reloads shell by shell, firing interrupts it |
| SMG | 5 body, 3 head | Recoil follows a fixed pattern, so it can be learned |
| Marksman rifle | 1 body, 1 head | One headshot for anybody, exact when aimed and hopeless from the hip. A shot every 1.2 s, the bolt in between |

- The marksman rifle loads like a Kar98k. Empty, five rounds go in at once from a stripper clip, in 2.4 s. The last case stays in
  until that reload opens the bolt. With rounds left, or fewer than five spare, they go in one by one, and a click closes the
  bolt (0.6 s) and then fires. Working the bolt doesn't end the aim. It holds 5 and 40 spare, 20 at the start.
- Two guns are carried, on keys 1 and 2, and the machete on 3, which can't be dropped. A gun keeps its rounds wherever it is put. Spare rounds belong to the kind of
  gun and stay with the player.
- V swings the machete from any gun. E kicks: little damage, always knocks light enemies down.
- A kick shows the player's left leg, after death-grid's. The weapon drops out of view and can fire again after 0.72 s, with a
  click in between kept. It stops a reload, aiming, a machete swing and the guard. Rounds already loaded stay in, an empty gun
  starts over by itself, and any other gun waits for R. Levers: `KICK` and `VIEW.kickLower` in `weapons.ts`.
- Kick has three parts. Recoil moves the aim: about 4 degrees for the revolver, 8 for the shotgun, 5 for the rifle when aimed, 30 over an SMG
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

A medkit restores 35, past the 50 below. It is carried in the backpack and used with 4 or by clicking it.

100 HP and three plates of 50 that absorb damage first. After 5 s without damage, health returns up to 50. X inserts a
plate in 1 s.

## Enemies

| Enemy | HP | Speed | Attack |
|---|---|---|---|
| Possessed | 60 | 3 to 4.4 m/s | Raises both arms, then claws for 12 |
| Sprinter | 120 | 7.6 to 8.3 m/s | Crouches and leaps from up to 6 m for 21, slashes for 14 each, hops away and circles |
| Electrician | 105 | 3.7 to 4.2 m/s | Throws volleys of 2 or 3 lightning balls for 14 each, runs to another spot. Up close he holds on and shocks |
| Bruiser | 260 | 2.6 to 2.9 m/s | Spins up a minigun for 0.6 s, then fires 48 rounds of 3 in 3.4 s. Kicks whoever comes close for 15 and throws them back |

| Gangster | 90 | 4.3 to 5 m/s | Mostly a shotgun, 48 up close. In gangs of three |
| Militia | 140 | 4.9 to 5.3 m/s | Military guns from cover, as a squad of three or four |
| Scavenger | 200 | 7.2 to 7.6 m/s | One marksman rifle shot of 45, from hiding or in the back. Runs when found, and is hard to stop |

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
  around the clue and calm down after 25 s. More than 140 m from the player calm ones stand still, except Scavengers, until the player comes closer or they hear something. Crouching makes the player harder to spot. Shouts, deaths and bodies alert others.
- **Infighting:** a possessed that hits another starts a fight between them for up to 8 s.
- **Reactions:** quick damage makes them flinch, but automatic fire can't hold them forever. Leg damage trips them. Kicks and
  close shotgun blasts knock them down and into their neighbours. The Possessed and the Sprinter both get up again.
- **Navigation:** they use stairs, drop off roofs and climb ledges up to 2.1 m. Only the Bruiser can't climb.

## Factions

Tuning is in `src/data/humans.ts`.

- **Guns:** Gangsters carry an SMG (6 rounds of 6), a shotgun (8 pellets of 6) or a revolver (2 rounds of 17), Scavengers always the marksman rifle
  (one round of 45, on the owner's request). They hit other enemies about twice as hard. Every
  attack starts with the sound of the gun being readied and 0.6 s of aiming. Just before the shotgun, the revolver and the rifle fire their aim stops
  following, so changing direction then dodges it. They share the shooters' limit of two at once.
- **Gangsters** shout when they see the player, and those within 27 m come running. They close in, shoot, and run sideways between
  shots. They hold fire when a friend is in the way, and a stray bullet doesn't split a gang. They leave the possessed alone
  unless one comes within 5 m, or is after somebody within 14 m.
- **Scavengers** walk from container to container and empty up to three each, never the safes. They are heard searching from 9 m, and an emptied
  one no longer glows when aimed at. A Scavenger who notices the player makes no sound. He hides out of sight, waits and creeps
  closer. He shoots only at an advantage: when somebody who hasn't found him comes within 16 m of his hiding place, or
  looks the other way within 30 m. The owner wanted these distances to suit the rifle. After one attack he runs to hide somewhere else.
- **Running:** a Scavenger who is hit, or whom the player has had in view for 0.7 s, runs out of sight, away from them, and tries
  no ambush for 20 s unless they come to him. He outruns a walking player and most possessed, but not a sprinting player or a Sprinter. He fights when he
  can't avoid it: somebody stays within 3.5 m for 0.8 s, keeps him in sight for 4 s without falling behind, or there is nowhere to go. Then he
  shoots once and runs again. After each shot he stands there for 0.85 s, working the bolt. Hits barely slow him and rarely knock him down.
- His breathing through the mask can be heard within 9 m, and his bolt 0.8 s before the shot, on the awareness ring from 32 m.
- He is hard to notice for others as well while he isn't running: from 6 m instead of 17. He hides from possessed within 15 m, and
  runs from those who are after him, or fights when he can't.
- **The Militia** patrols in formation, each man watching another side, and kneels when the leader stops. What one of them sees or hears they all know. Each
  man of a squad has his own gun: carbine (4 rounds of 7), machine gun (14 of 5, scattered and slow to follow), battle rifle (2 of 19, and changing
  direction just before the shot dodges it), and the fourth a pistol (3 of 10).
  - **Cover:** each looks for a place where he is hidden on one knee and can shoot standing up, or by a step around the corner. He comes up when it is his
    turn, shoots and goes down again. Hit or seen behind his cover he runs to another one. Without any cover he fights in the open.
  - **As a unit:** at most half of them run at once, after a shout, while the others shoot. The healthiest man but the leader goes around the side, to 65
    degrees from the rest. When the player hides, they keep shooting at the spot while somebody runs, and close in on it. After 9 s without
    seeing them they go and search. Badly wounded men fall back.
  - At most two shoot at the player at once, as for all shooters. They hold fire when a friend is in the way, also in the middle of a burst.
  - They shoot Gangsters and Scavengers on sight, and possessed who come within 9 m or are after somebody. Within 4.5 m of the player they leave
    their cover and shoot. Levers: `SQUAD` in `humans.ts`.
- **Who they fight:** the nearest one in sight. An enemy that is after the player turns to somebody else only if they are clearly
  closer, and hitting it gets its attention back.
- The factions only notice each other within 45 m of the player. Otherwise they would wipe each other out before
  anybody gets there. Lever: `FOES.nearPlayer`.
- **What they carry:** their gun with some rounds in it, ammo for it, and their finds, all lying around the body. The Militia's guns can't be taken yet. Every Scavenger has at least one, and what
  he took from containers. 40% of the Gangsters have cash, a phone or a gold chain, half of the Militia a radio, a watch, cash or a police file, and often a plate. Only money, ammo and plates vanish.

## Noise

Every sound the player makes has a radius in which enemies who don't know about them can hear it. Walls take about half.

| Sound | Metres in the open |
|---|---|
| Crouching, walking, sprinting, tac sprint | 2, 7, 22, 28 |
| Sliding, climbing, landing | 14, 6, 9 or more from high up |
| Machete, kick, bullet hitting a wall | 4, 8, 11 |
| SMG, revolver, shotgun, rifle | 60, 75, 100, 110 |

- In undergrowth and in the stream the player's steps and slides carry 1.7 times as far: walking 12 m, sprinting 37.
- After a quiet sound they walk over to look. After a gunshot they run.
- The bar at the bottom of the screen shows how far the player is heard, and turns amber when somebody did.
- Shouts carry the player's position to others within 27 m, so one that notices brings its neighbours.
- Sounds behind walls reach the player duller and quieter.

## Raids

The title screen starts a raid on the beach, or on the old map, Morro do Sereno. Rules are in `src/data/raid.ts`, finds in `loot.ts`. Every raid is by day or by night at random.
Street lamps are dark by day. `?sky=day` or `?sky=night` picks one, `?map=sereno` opens the old map. The practice arena follows neither: it is always night. The points about
the district, enemies and ways out below describe the old map.

- **District:** 72 x 84 m, five levels climbing 12 m from the street to the football court, the boss's house and the water
  tower. Flat roofs continue the lane behind them. The forest lies above that, downtown below the street. A raid begins at
  either end of the street, at the far end of the forest or in the far corner of downtown. `?start=1` to `4` always picks the
  same one, 3 is the forest and 4 downtown.
- **Enemies:** 86, 16 of them in the forest and 32 downtown, all calm: 52 possessed, 15 Gangsters in five gangs (the lane on level 3, the
  court, the boss's house, the bank and the police station) and 9 Scavengers (4 in the favela, 2 in the forest, 3 downtown), and 10 of the Militia: three in
  the first lane, three by the jeep and four on the square above the metro. They stroll around where they were placed, so a quiet corner doesn't stay quiet.
- **Searching:** a container that still holds something glows while the player aims at it, from up to 14 m. Otherwise nothing marks it, as the owner wanted. Hold F in front of it. It makes noise. The safes take 5 s, carry 26 m and
  hold the best finds. Some containers also hold ammo, a plate or a medkit. Pickups in the map don't come back during a raid.
- **Stairs** inside buildings look the same everywhere: red sides, a yellow edge on every step, and in the town a lamp over the lowest one.
- **An open container** shows its 8 slots above the loadout and the backpack. Money, ammo and plates fly to their counters one by one. The rest is taken with a click or
  dragged. What is left stays, and F opens it again at once while it still glows. Things can also be put in. It closes with Tab, F, Esc or by walking away.
- **Backpack:** 8 slots, for finds, medkits and guns. Tab opens it. Money has a counter of its own and takes no slot. The game goes on meanwhile: the player can walk, but not shoot.
- **Sharing a slot:** 4 coffees, cans or batteries, 3 copper wires, medicines, phones, chains or watches, 2 medkits, tools, radios, cameras, police files, nuggets or bonds.
  Laptops, saints, pelts, ledgers, gold bars and guns need one each. If a started slot has room, an open container fills it by itself, one flight after the other, but never with
  what the player put in there. On the ground F is still needed. Dropping drops the whole slot. Levers: `stack` in `src/data/loot.ts`, `INVENTORY.medkits`.
- **Prices:** every slot shows the worth of everything in it, and so does the line about something on the ground. The card also has the price of one. Guns and
  medkits have a price too, but only money and finds count towards the haul until those can be brought home. Money, ammo, plates and the machete show none. Levers: `value` in
  `src/data/loot.ts`, `PRICES` in `src/data/items.ts`.
- **On the ground:** F takes what the player looks at, or what lies at their feet. With two guns a third replaces the one in hand, which stays there. In a raid
  nothing but money, ammo and plates vanishes. Levers: `INVENTORY` in `src/data/items.ts`.
- **Alarm:** gunshots fill it, running doesn't. Full, it brings a group that knows where the player is, larger each time.
- **Getting out:** the Kombi on the street, the water tower on the hilltop, the jeep at the far corner of the forest or the metro under downtown. F signals, then hold out 25 s in the zone while a
  horn calls everyone within 65 m and two groups arrive. Outside the zone the clock runs backwards.
- **The end:** getting out moves money and finds into the stash, which is saved in the browser. Guns and medkits aren't kept yet. Dying, restarting or leaving
  loses everything. Every raid begins with the same two guns.

Measured before the human factions came, with a bot that loots level 1 without fighting: 3 to 8 enemies end up in the fight when it walks, 6 to 16 when it
sprints, 23 to 29 when it also fires a shotgun shell every 5 s.

## Beach

Praia, the final map's southern edge, all 500 m of it, x -280 to 220. The middle is in `src/data/maps/praia.ts`, the ends in `praiaWest.ts` and `praiaEast.ts`.

- **From north to south:** apartment fronts, the avenue with wrecks as cover, the promenade with eleven kiosks and palms, sand a metre lower, and the sea. The three side
  streets in the middle lead into the town, the others are shut off with containers until the city behind them is built. Rock closes both ends, with the avenue running into collapsed tunnels.
- **Buildings to enter:** the hotel, three floors and a terrace that overlooks everything, the corner bar and the market. In the west a building site, three open floors below a crane, and an arcade of shops with a gym above. On the sand three lifeguards' posts with a lookout, and a
  trawler that ran aground.
- **The west:** a fort at the very end, with a yard, a guardroom, gun rooms with slits towards the sea, and a roof with battlements that overlooks half the beach. It holds the most
  loot in one place: a safe, two crates, two lockers and more. East of it a small fenced football pitch, floodlit at night, with rows to sit on. Bullets go through its wire. Then the skate
  plaza, sunk into a platform level with the promenade. The proper stadium comes later, in the north-west.
- **The east:** a fishing harbour. The quay is level with the promenade and has a fish market, an ice house, containers with narrow lanes and a crane. Its basin is waist deep, a slip and
  steps lead out of it. Inland a warehouse with an office on a gallery, the customs house and fuel tanks. On the rock at the very end a lighthouse, three floors and a gallery at the top,
  the best view of the beach.
- **Enemies:** 26 possessed all over, and three Scavengers: in the market, on the building site and on the quay.
- **Getting out:** the speedboat at the end of the pier, with no cover on the way, the buggy by the western tunnel, outside the fort, or the fishing boat at the end of the harbour's
  eastern mole. The buggy and the speedboat are 340 m apart, the two boats 135 m.
- `?start=1` to `7` picks the start: the middle street, the one west of it, the pavement by the pier, two side streets in the west and two by the harbour. 8 and 9 are in the town.

## Town

Behind the middle of the beach, x -94 to 86, z 49 to 120: 180 x 71 m, and the beach front's blocks make it the 108 m of the plan. The town is in `src/data/maps/bairro.ts`, the
richer street next to the beach in `jardins.ts`.

- **The richer street,** behind the beach front: a villa with a walled garden and an empty pool, a block of flats with three open floors, an art gallery below a skylight, a bank with a
  vault, a clinic and a tennis club. A plank leads from the flats to the gallery's roof.
- **The main street** runs from west to east with a street market on it. North of it, from the west: a tyre shop with a scrapyard, a bakery and a bar with a roof terrace, a market hall, a
  corner shop, a church with a belfry, and the square with its bandstand. East of the avenue the police station, a guest house and a gold shop, then a petrol station, a second tyre shop and a pharmacy.
- **The favela's way out:** a ramp in the north, the only open one, ends at a barricade until the favela is built. Two stairs beside it are sealed. The Militia watches it from behind
  barriers and sandbags, from a watchtower and from the roof of the police station, which it has taken over: cells, an armoury, offices above, a walled yard.
- **High places:** the belfry, the police station's roof, the bar's terrace, the corner shop's roof and the gallery's.
- **Enemies:** 51. 12 Militia: four at the checkpoint, two inside the police station, two on its roof and four at the bank. Five Scavengers, 29 possessed, three Sprinters, an Electrician in the metro
  and a Bruiser in the scrapyard. No gangs. The whole map has 80.
- **Searching:** 120 containers. The best are in the bank's vault, the police station's armoury and offices, the gold shop, the gallery and the villa. The church has the only altar.
- **Getting out:** the metro under the square, with two stairs down and the Electrician on the platform.
- `?start=8` begins in the west of the main street, `9` in the east.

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

## Downtown

Centro, 120 x 107 m of ruined city, one storey below the favela's street. The layout is in `src/data/maps/centro.ts`, with a sketch at the top.

- **Ways in:** the avenue slopes down through a gap in the last row of houses, and there is a flight of stairs on either side of it.
- **Open ground:** the avenue, three cross streets, a square with a fountain and a car park. Wrecks and a bus are the only
  cover, so being seen from far away is the danger here. It is brighter than the forest and the haze starts far off.
- **The viaduct** crosses the middle, broken, and looks over everything. Up by the fallen piece in the middle, the ramp in the
  east or the stairs in the west. A Bruiser lives underneath.
- **Buildings to enter:** a shopping gallery, collapsed offices with a way up to the roof, a petrol station, a cinema, and the two
  richest places, the bank with its vault and the police station with its cells. A gang holds each of those two.
- **Getting out:** the metro station under the square, with two flights of stairs down. The bottom has no other way out.
- **Finds of its own:** cash registers and filing cabinets are quick and fairly quiet. The vault's deposit boxes take 4 s, carry 22 m and can hold
  bearer bonds or a gold bar, the most valuable find in the game.

The metro is 116 m on foot from the favela's nearest start and a run of about 14 s from the downtown one.

## Cable car

The Teleférico runs from the avenue downtown to a clearing beside the giant tree in the forest, 250 m, over the favela's roofs. Tuning is in
`src/data/cableway.ts`.

- **Two cabins,** turquoise and ochre, leave opposite ends at the same time and pass each other in the middle. A trip takes 42 s at 7 m/s, and
  they wait 12 s at each end. Two strokes on a bell warn 2.5 s before they leave.
- **Getting out:** the cabins are open all around, with a doorway on either side and low walls to climb over. Whoever jumps keeps the cabin's speed on top
  of their own. There is no fall damage, so every roof, lane and trail below the line is in reach. The floor is 14 to 20 m above the ground over the
  favela and up to 25 m over the forest.
- Landing on a cabin works too, also on its roof. Walking, jumping and aiming inside feel as they do on the ground.
- The walls stop bullets and hide the player below the waist. Enemies don't use the cable car, though they can walk up to the platforms.
- **Seen from afar:** the cabins' lamps, and a red light on each pylon.
- It is a way past the favela's gangs and out of downtown, in plain sight.

The invisible walls over the last rows of houses on the street and at the forest are gone, because the cabins cross them. Those rows can now be
stood on. The map's outer edges are still closed.

## Drops

Kills drop rounds, only for guns the player carries, plates or medkits: 70% of the Possessed, every Sprinter and Electrician, three from a Bruiser, and always after two kills without
one. What the player lacks is likelier. Drops vanish after 60 s. The ones placed in the arena return after 20 s, and so do the SMG and the shotgun near its start.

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
few enemies who haven't noticed the player wait in and around the house. Keys call more, who hunt at once:

| Key | Calls |
|---|---|
| K, 6 | One Possessed, one Sprinter |
| 7, 8 | One Electrician, one Bruiser |
| H, J | Three Gangsters, one Scavenger |
| L | A Militia squad of four, from one side |
| 9 | Five Possessed, two Sprinters and an Electrician |
| 0 | Removes all of them |
