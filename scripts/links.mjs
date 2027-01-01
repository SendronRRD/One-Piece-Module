import { ABILITIES, BY_ID, RARITIES } from "./abilities.mjs";
import { NAME_INDEX, normalize, rank } from "./rules.mjs";

export const MODULE_ID = "one-piece-module";

/** Types that can share a name with a Haki ability, such as the Clairvoyance spell. */
const IGNORED_TYPES = new Set(["spell", "class", "subclass", "background", "race"]);

/** { [abilityId]: { [tier]: { uuid, name, img } } } */
export const getLinks = () => game.settings.get(MODULE_ID, "links") ?? {};

/** World items can be renamed or get new art, so read those live. */
function fresh(link) {
  if (!link) return null;
  const [, id] = /^Item\.([^.]+)$/.exec(link.uuid) ?? [];
  if (!id) return link;
  const item = game.items.get(id);
  return item ? { uuid: link.uuid, name: item.name, img: item.img } : null;
}

/** The item linked to a tier, falling back to the nearest lower tier. */
export function linkFor(id, tier, links = getLinks()) {
  const ability = BY_ID.get(id);
  for (let i = ability.tiers.indexOf(tier); i >= 0; i--) {
    const link = fresh(links[id]?.[ability.tiers[i]]);
    if (link) return { ...link, exact: ability.tiers[i] === tier };
  }
  return null;
}

/** The link set for exactly this tier. */
export const exactLink = (id, tier, links = getLinks()) => fresh(links[id]?.[tier]);

/**
 * Find the Haki abilities a character already has, including ones added by hand.
 * @returns {Map<string, {tier: string, item: Item, extras: Item[], flag: object|null}>}
 */
export function findOwned(actor, links = getLinks()) {
  const byUuid = new Map();
  const byName = new Map(NAME_INDEX);
  for (const { id, tiers } of ABILITIES) {
    for (const tier of [...tiers].reverse()) {
      const link = exactLink(id, tier, links);
      if (!link) continue;
      byUuid.set(link.uuid, { id, tier });
      if (!NAME_INDEX.has(normalize(link.name))) byName.set(normalize(link.name), { id, tier });
    }
  }

  const owned = new Map();
  for (const item of actor.items) {
    if (IGNORED_TYPES.has(item.type)) continue;
    const flag = item.flags?.[MODULE_ID]?.haki ?? null;
    const match = (flag && BY_ID.has(flag.id) ? flag : null)
      ?? byUuid.get(item.flags?.core?.sourceId)
      ?? byName.get(normalize(item.name));
    if (!match) continue;
    const ability = BY_ID.get(match.id);
    const tier = ability.tiers.includes(match.tier) ? match.tier : ability.tiers[0];
    const entry = { tier, item, extras: [], flag };
    const current = owned.get(match.id);
    if (!current) owned.set(match.id, entry);
    else if (rank(tier) > rank(current.tier)) {
      entry.extras = [...current.extras, current.item];
      owned.set(match.id, entry);
    }
    else current.extras.push(item);
  }
  return owned;
}

/*
 * A character can have several sheets, such as a human and a dragon form.
 * Forms point at a main sheet, which holds the points for all of them.
 */
export function mainOf(actor) {
  const uuid = actor.flags?.[MODULE_ID]?.mainForm;
  return (uuid && fromUuidSync(uuid)) || actor;
}

export const formsOf = main => game.actors.filter(a => a !== main && a.flags?.[MODULE_ID]?.mainForm === main.uuid);

/** The main sheet followed by its other forms. */
export function groupOf(actor) {
  const main = mainOf(actor);
  return [main, ...formsOf(main)];
}

/** Haki across every form, preferring the copy on the sheet being viewed. */
export function groupOwned(actor) {
  const links = getLinks();
  const all = findOwned(actor, links);
  for (const form of groupOf(actor)) {
    if (form === actor) continue;
    for (const [id, entry] of findOwned(form, links)) {
      const current = all.get(id);
      if (!current || rank(entry.tier) > rank(current.tier)) all.set(id, entry);
    }
  }
  return all;
}

/** Every point spent on an ability, whichever form it was learned on. */
export const spentOn = (actor, id) => groupOf(actor).flatMap(form => findOwned(form).get(id)?.flag?.spent ?? []);

export function getPoints(actor) {
  const stored = mainOf(actor).flags?.[MODULE_ID]?.points ?? {};
  return Object.fromEntries(RARITIES.map(r => [r, Math.max(0, Math.trunc(Number(stored[r]) || 0))]));
}

export const isKing = actor => !!mainOf(actor).flags?.[MODULE_ID]?.king;

/** Everything the rules need to know about a character. */
export function snapshot(actor) {
  const abilities = mainOf(actor).system.abilities ?? {};
  return {
    points: getPoints(actor),
    scores: Object.fromEntries(Object.entries(abilities).map(([k, v]) => [k, v.value ?? 0])),
    king: isKing(actor),
    learned: groupOwned(actor)
  };
}

/**
 * Match the GM's items to abilities by name. Only fills empty slots.
 * World items win over compendium items, and features win over other types.
 */
export async function autoMatch() {
  const candidates = game.items.map(i => ({ uuid: i.uuid, name: i.name, img: i.img, type: i.type, world: true }));
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || pack.metadata.packageType === "system") continue;
    for (const entry of await pack.getIndex()) {
      candidates.push({
        uuid: `Compendium.${pack.collection}.Item.${entry._id}`,
        name: entry.name, img: entry.img, type: entry.type, world: false
      });
    }
  }
  const score = c => (c.world ? 2 : 0) + (c.type === "feat" ? 1 : 0);
  candidates.sort((a, b) => score(b) - score(a));

  const links = foundry.utils.deepClone(getLinks());
  const found = new Map();
  let added = 0;
  for (const c of candidates) {
    if (IGNORED_TYPES.has(c.type)) continue;
    const match = NAME_INDEX.get(normalize(c.name));
    if (!match) continue;
    const key = `${match.id}.${match.tier}`;
    found.set(key, [...(found.get(key) ?? []), c]);
    if (exactLink(match.id, match.tier, links)) continue;
    (links[match.id] ??= {})[match.tier] = { uuid: c.uuid, name: c.name, img: c.img };
    added++;
  }
  if (added) await game.settings.set(MODULE_ID, "links", links);

  // Worth a warning only when two copies are equally good candidates.
  const duplicates = [...found.values()]
    .filter(list => list.length > 1 && score(list[0]) === score(list[1]))
    .map(list => list[0].name);
  return { added, duplicates };
}

export async function setLink(id, tier, link) {
  const links = foundry.utils.deepClone(getLinks());
  links[id] ??= {};
  if (link) links[id][tier] = link;
  else delete links[id][tier];
  return game.settings.set(MODULE_ID, "links", links);
}
