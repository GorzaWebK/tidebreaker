# Tidebreaker

Pirate ship battles in your browser. Up to six ships sit in a ring, every ship for itself or in two fleets.
Man the cannons, smash the other ships apart, patch your own with planks, and launch
yourself across with your one powder keg.

Part of Brain Break Lab. Computer only (keyboard and mouse).

## Play

- **WASD** walk, **mouse** look, **left click** shoot / fire / launch, **Space** jump, hold **Shift** to sprint, hold **C** to crouch, hold **V** for quick chat
- **E** use things: cannons, plank barrels, weapon rack, crow's nest, pick up or drop the keg
- **F** light the keg you're carrying, or hold next to a lit keg (standing still) to defuse it
- **Right click** (hold): aim down the sights. The musket has a scope
- **R**: put down a plank where you're looking, or fix a cracked block
- **1 / 2 / 3 / 4** or mouse wheel: main gun / flintlock / cutlass / grappling hook (2 per game: shoot it at another ship, **E** at either end to zip across, slash near an end to cut it), **Tab** scores, **Esc** pause
- On a cannon, **1 / 2 / 3** pick ammo: round shot, chain shot (weak on the hull, shreds masts and gear) or shock shot (no ship damage, flings pirates)
- **G** throw your bomb (one per life; it sticks where it lands and goes off after 2 seconds), **B** do your emote

## Rules

- 2, 4 or 6 ships (6, 3 or 2 pirates each; 4, 2 or 2 cannons each). Bots fill empty spots, or turn bots off.
- Modes: **Classic** (last ship afloat), **Deathmatch** (first crew to the knockout target; ships can't sink and
  respawn platforms can't be smashed) and **Mega ships** (bigger ships with more cannons and crew, 2 or 4 ships).
- **Teams**: with 4 or 6 ships you can play two fleets (2v2 or 3v3). Your fleet's name tags show; theirs don't.
- Friendly fire: guns, cutlasses, cannonballs and bombs never hurt your own side. Kegs hurt everyone near them.
- Each match starts with a 20 second warm-up (no reloads, nothing counts).
- A ship at 10% health is out. Knock out a whole crew and that ship is out too.
- At 8 minutes night falls: cannons reload twice as fast, and the line a ship sinks at creeps up to 35% by the end.
- A plank fixes a cracked block to 80%. Plank barrels hold 10 planks and get one back every 8 seconds.
- You come back on a respawn platform after 3 seconds. Each ship has four. Smash them all and that crew stays out.
- Touching the water knocks you out.
- One powder keg per ship for the whole game: 7 second fuse, defuse by holding F for 1 second.
- The player cannon fires a pirate across, with a 20 second cooldown. Anyone can use any ship's one.
- Smashed gear stays smashed. Last ship standing wins; after 10 minutes the healthiest ship wins.
- Doubloons for playing, winning, knockouts, smashing blocks, planks and kegs (about 300 a match).
  Spend them in the shop on hats, outfits, beards and eyepatches, shoulder pets, gun skins, trails and emotes.
- Daily and weekly challenges pay bonus doubloons, and your pirate levels up as you play.
- New players can try the tutorial (on the home screen, or in How to play).

## Online

- **Set sail** joins a public game with room, or starts one that anyone can drop into.
- **Make a game** gives you a 5-letter code for friends. Pick public or friends-only, 2, 4 or 6 ships,
  and who's on which crew. Up to 12 people; bots fill the rest.
- People can join a game that's already going: they take over a bot. If someone leaves, a bot takes over again.

How it works: like Redline and Foundry Arena, games are peer-to-peer. The host's browser runs the real
match (with the bots) and everyone else connects straight to it with PeerJS (WebRTC), so there's no
game server to pay for. If the host leaves, the game ends for everyone. Firebase only keeps the list of
public games (`tidebreaker/rooms/<code>`) in the shared `foundry-arena` project.

**Switching the public list on:** paste the whole of `firebase/database.rules.full.json` into the Firebase
console (Realtime Database → Rules → Publish). It's Redline's complete rules file (Foundry Arena, Skyhook
and Redline, unchanged) with a `tidebreaker` section added. Until then, codes still work; Set sail
just starts a new game instead of finding one. `firebase/database.rules.json` has Tidebreaker's rules on their own.

For testing on one computer, add `?net=local` to the address: tabs in the same browser connect to each
other without the internet. `node tools/online-test.cjs` runs a host and two players in one headless browser.

## Develop

```
npm install
npm run dev      # play locally
npm test         # bot-only matches with no graphics
node tools/payout-sim.mjs   # how many doubloons a match pays (used to set shop prices)
node tools/balance.mjs 4 5 [classic|deathmatch|mega] [teams]   # how bot matches end (used to tune damage)
npm run build    # builds to dist/ (deployed to GitHub Pages from main)
```

`PLAN.md` has the full design. `drafts/` has the early mock-ups.
