# Haki Skill Tree

A Haki tree for Foundry VTT 11 (build 315) and D&D 5e 3.3.1.

The module holds only the rules: names, rarities, requirements, exclusions and points. Your own items supply the art, text and automation.

## Install

In Foundry or The Forge, install from this manifest URL:

```
https://raw.githubusercontent.com/SendronRRD/One-Piece-Module/main/module.json
```

## First setup

1. Turn on **Haki Skill Tree** in Manage Modules.
2. In the **Actors** tab, click **Haki Setup**, then **Match by name**.
3. Drag your own item onto any slot that is still empty.

If you made a separate item for each rarity of an ability, such as Weapon Hardening, link each one to its own slot. Upgrading then swaps one for the next. If one item covers every rarity, link only the first slot. Upgrading then records the new rarity and leaves the item as it is.

## Playing

- **Spirit Surge** in the Actors tab gives points to one or more characters.
- **Select all PCs** ticks everyone with a star. Click a star to add or remove someone. To find an NPC, open **Add someone else** and search.
- If a character has a second sheet, such as a dragon form, open their Haki Tree, click **Forms** and choose it. Both sheets then share points and Qualities of a King. Each sheet learns its own Haki. Requirements use the main sheet's ability scores.
- The counter is at the top of the **Features** tab on the character sheet. Only the GM can edit it.
- 2 Uncommon points combine into 1 Rare, and 3 Rare into 1 Very Rare. Legendary points can't be made by combining.
- A point can buy its own rarity or lower. The cheapest one that works is used.
- Players need a GM online to learn or combine.

## Changing the rules

Everything is in `scripts/abilities.mjs`.

## Credit

Ability names, rarities and requirements are based on the [One Piece Dungeons and Devil Fruits Player's Handbook](https://homebrewery.naturalcrit.com/share/ItlMSW6ztZTm), with custom changes.
