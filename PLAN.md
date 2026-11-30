# Tidebreaker plan

The agreed design, from the brainstorm on 29 November 2026.

## Done in the first build
- More detail in the same low-poly style: plank textures, rigging, crow's nests, barrels, crates, a wheel, anchors, lanterns and flags
- A deep blue sea you can see into, which no longer fades into the sky
- Block-built ships that break apart, bots, cannons, effects and sound

## Devices
- **Computer only** (keyboard and mouse). No phone or tablet support needed

## Matches
- Every ship for itself
- The host picks **2, 4 or 6 ships**:

| Ships | Players per ship | Cannons per ship | Player cannons per ship |
|---|---|---|---|
| 2 | 6 | 4 | 1 |
| 4 | 3 | 2 | 1 |
| 6 | 2 | 1 | 1 |

- Bots fill any empty spots
- **Ship size:** smaller ships when there are more of them. Full size (about 22 m) for 2 ships, about three-quarters for 4, about two-thirds for 6. The ring is tighter to match
- **Layout:** the ships sit in a ring, side-on to the middle, with their cannon side facing inwards. With 2 ships it's the face-off it is now. Cannons swing wider so you can pick which ship to aim at
- Online play: private games you join with a code, and public games anyone can join
- Time limit: **10 minutes**. When it runs out, the least-damaged ship wins

## Ships
- Ships never move
- Ships **sit on top of the water** with a **flat bottom**. Nothing is below the waterline, so there's no flooding or sinking
- **Touching the water knocks you out**
- **Ship health** is the share of blocks still standing, shown as a bar
- A ship at **10% health or less** is out straight away
- A below-deck area (above the waterline) with **plank barrels**: grab 2 planks at a time, carry up to 4
- You place planks **wherever you like, with no snapping**. They only patch the ship
- A **crow's nest** to climb as a sniper perch. It can be shot down
- **Four respawn platforms** on each ship. Respawning takes **3 seconds**
- Once all four platforms are gone, players who die are out
- A ship is out when its whole crew is out, or when its health hits 10%

## Cannons
- **Unlimited cannonballs**, with a **7-second reload**
- **One player cannon** per ship. It fires a player across, with a **20-second cooldown**. Miss and you land in the sea
- Anyone can use any ship's player cannon. To get home, you use the enemy's one

## Powder keg
- **One keg per ship for the whole match**
- Fire it across with the player cannon and light it. It has a **5-second fuse** and does huge damage
- Enemies defuse it by **standing still next to it and holding a key for 1 second**
- A defused keg can be picked up by anyone and sent back across
- When a keg is lit on your ship, the **edge of your screen flashes red**

## Breakable gear (stays broken)
- Cannons, plank barrels, the weapon rack, the player cannon, respawn platforms, the crow's nest and the keg all break from cannon shots and explosions
- Broken gear can't be repaired

## Weapons
- Primary: **blunderbuss** (short, wide spread) or **musket** (long range), swapped at the **weapon rack**
- Secondary: everyone has a **flintlock pistol**
- When someone is hit, chunky **red pixels** burst off them. No detailed blood

## Accounts and doubloons
- Progress is saved in an account, like the other Brain Break Lab games, which use a downloadable account code
- You earn **doubloons** for wins, knockouts, damage done to enemy ships, and planks repaired
- Spend doubloons on **cosmetics** only (no gameplay advantage)
- Cosmetics are **personal only**, never for the shared ship (no sails, flags or hull skins), so crewmates never clash. The shop has: hats, outfits, beards and eyepatches, a parrot or monkey on your shoulder, and gun skins

## Look and screens
- Home screen: the hand-made wooden board style (`home-signpost.html`). Wood-grain boards with nails and burnt-in pirate lettering, a red "Set sail" board, a chalkboard for join codes, and a pinned note for your record. No emoji icons
- Loading screen: the draft in `loading.html`
- Shop: the draft in `shop.html`, with real 3D cosmetics spinning on their cards, exactly as worn. Hats so far: tricorn, bandana, bicorne with plume, captain's hat, straw hat, fisherman's beanie, top hat, admiral's plume
- **Prices** (set 30 November 2026): bot matches pay about 300 doubloons each (`tools/payout-sim.mjs`). Cheap items cost about one match, the middle ones a few, the best ones (gold gun, golden monkey, admiral's jacket) 7 to 10
- In-game HUD: the draft in `hud.html`. In 4- and 6-ship games the top shows a small health board for every ship (your ship outlined in gold, ships that are out greyed). The timer is always in the middle, with the ships split evenly either side (1 | 1, 2 | 2, 3 | 3)

## Built since
- Controls, menus, HUD, bots that use guns, the player cannon, the keg and planks
- Block and gear health with cracks, scoped guns, kill cam, cannon hit marker, sniper bots
- Online play: codes, a public list (Firebase), a lobby to pick crews, joining games already going (taking over a bot)
- The whole shop: hats, outfits, beards and eyepatches, shoulder pets, gun skins, with prices
- A tutorial with a checklist

## Ideas for later
- Host migration (another player takes over hosting if the host leaves)
- Rebalancing once real players have played: crack repairs may be too strong

## Dropped
- Capture the flag, sudden death, island defence, a separate raid mode, a cannonball limit, flooding and sinking
