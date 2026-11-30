# Tidebreaker

Pirate ship battles in your browser. Up to six ships sit in a ring, every ship for itself.
Man the cannons, smash the other ships apart, patch your own with planks, and launch
yourself across with your one powder keg.

Part of Brain Break Lab. Computer only (keyboard and mouse).

## Play

- **WASD** walk, **mouse** look, **left click** shoot / fire / launch, **Space** jump
- **E** use things: cannons, plank barrels, weapon rack, crow's nest, pick up or drop the keg
- **F** light the keg you're carrying, or hold next to a lit keg (standing still) to defuse it
- **R** or right click: put down a plank where you're looking
- **1 / 2** or mouse wheel: main gun / flintlock, **Tab** scores, **Esc** pause

## Rules

- 2, 4 or 6 ships (6, 3 or 2 pirates each; 4, 2 or 1 cannons each). Bots fill empty spots.
- A ship at 10% health is out. Knock out a whole crew and that ship is out too.
- You come back on a respawn platform after 3 seconds. Each ship has four. Smash them all and that crew stays out.
- Touching the water knocks you out.
- One powder keg per ship for the whole game: 5 second fuse, defuse by holding F for 1 second.
- The player cannon fires a pirate across, with a 20 second cooldown. Anyone can use any ship's one.
- Smashed gear stays smashed. Last ship standing wins; after 10 minutes the healthiest ship wins.
- Doubloons for playing, winning, knockouts, smashing blocks, planks and kegs. Hats in the shop.

## Develop

```
npm install
npm run dev      # play locally
npm test         # bot-only matches with no graphics
npm run build    # builds to dist/ (deployed to GitHub Pages from main)
```

`PLAN.md` has the full design. `drafts/` has the early mock-ups.
Online play (codes and public games) is next.
