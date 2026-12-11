# PickMeUp v2

A rewrite of PickMeUp as a mobile (iPhone-first, web) 3D idle RPG. The rules
are D&D-style (d20, six abilities, turn-based grid combat), and the look follows
Tanshu's own designs. See the rewrite plan for the full picture.

## Packages

- `app/`: the game client. Babylon.js + Vite, portrait and touch-first. Today it
  has one battle screen: a 3D grid fight between four heroes and a goblin band,
  played with the rules engine. Tap a blue tile to move, tap an action then a red
  target to act, or turn on Auto.

- `rules/`: the rules engine. Pure TypeScript, no rendering. Dice, heroes
  (rarity, talent, level caps, promotion), four SRD classes to level 5,
  20 SRD monsters, turn-based grid battles, auto mode, encounter rating.

```sh
cd v2
npm install
npm test          # rules engine tests (vitest)
npm run dev       # game client at http://localhost:5173
npm run build     # production build in app/dist
```

### Try it on your iPhone

1. On your Mac, run `npm run dev` in `v2/`. Vite prints a `Network:` address such as `http://192.168.1.20:5173`.
2. With the iPhone on the same Wi-Fi, open that address in Safari.
3. Share → Add to Home Screen opens it full screen like an app.

Add `?seed=123` to the address to replay the same battle.

### Placeholder models

Every unit is the same code-drawn faceless mannequin, told apart by colour, prop and
head shape (helm: fighter, hood: rogue, pointed hat: wizard, halo: cleric; green with
ears: goblins). Its joints follow a Mixamo humanoid, so a rigged model such as Mixamo's
Y Bot can replace it later.

The old game in `pick-me-up/` is untouched and still runs as before.

## What the engine does today

- **Dice:** seeded and scripted dice, so every battle can be replayed and tested exactly.
- **Heroes:** star rarity (1-7) sets ability scores and the level cap (1-star: cap 4, 7-star: cap 20). Talent boosts the main ability; very low talent makes a hero panicky. XP, level-ups and promotion.
- **Classes:** Fighter (Second Wind, Action Surge, Extra Attack), Rogue (Sneak Attack, Cunning Action), Wizard (Fire Bolt, Magic Missile, Scorching Ray, Fireball), Cleric (Sacred Flame, Guiding Bolt, Cure Wounds, Healing Word, Bless). HP, proficiency, ability score improvements and spell slots work to level 20.
- **Combat:** a hex grid (each hex is 5 feet, six neighbours), initiative, action / bonus action / movement / reaction, attack rolls vs AC, criticals, advantage and disadvantage, saving throws, area spells, opportunity attacks, Dash / Dodge / Disengage, resistances, conditions (prone, poisoned, frightened, paralyzed, stunned, restrained, unconscious, blessed, dodging). Heroes at 0 HP go down and can be healed back up; monsters die.
- **Auto mode:** an AI that plays a turn with the same commands as a player, used for auto-battle, idle farming and enemies.

## Not yet

Line of sight and cover, large creatures taking more than one tile, death saving throws, concentration, upcasting, rests, features above level 5.

## Licence and attribution

This work includes material taken from the System Reference Document 5.1
("SRD 5.1") by Wizards of the Coast LLC and available at
https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is
licensed under the Creative Commons Attribution 4.0 International License
available at https://creativecommons.org/licenses/by/4.0/legalcode.

PickMeUp is a free, non-commercial fan project.
