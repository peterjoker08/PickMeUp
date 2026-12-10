# PickMeUp v2

A rewrite of PickMeUp as a mobile (iPhone-first, web) 3D RPG. AFK Journey is the
reference for play-style; the rules are D&D-style (d20, six abilities,
turn-based grid combat). See the rewrite plan for the full picture.

## Packages

- `rules/`: the rules engine. Pure TypeScript, no rendering. Dice, heroes
  (rarity, talent, level caps, promotion), four SRD classes to level 5,
  20 SRD monsters, turn-based grid battles, auto mode, encounter rating.

```sh
cd v2/rules
npm install
npm test          # vitest
npm run typecheck
```

The old game in `pick-me-up/` is untouched and still runs as before.

## What the engine does today

- **Dice:** seeded and scripted dice, so every battle can be replayed and tested exactly.
- **Heroes:** star rarity (1-7) sets ability scores and the level cap (1-star: cap 4, 7-star: cap 20). Talent boosts the main ability; very low talent makes a hero panicky. XP, level-ups and promotion.
- **Classes:** Fighter (Second Wind, Action Surge, Extra Attack), Rogue (Sneak Attack, Cunning Action), Wizard (Fire Bolt, Magic Missile, Scorching Ray, Fireball), Cleric (Sacred Flame, Guiding Bolt, Cure Wounds, Healing Word, Bless). HP, proficiency, ability score improvements and spell slots work to level 20.
- **Combat:** initiative, action / bonus action / movement / reaction, attack rolls vs AC, criticals, advantage and disadvantage, saving throws, area spells, opportunity attacks, Dash / Dodge / Disengage, resistances, conditions (prone, poisoned, frightened, paralyzed, stunned, restrained, unconscious, blessed, dodging). Heroes at 0 HP go down and can be healed back up; monsters die.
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
