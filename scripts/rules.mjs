import { ABILITIES, BY_ID, COLORS, COMBINE, RARITIES, RARITY_LABELS, STAT_LABELS } from "./abilities.mjs";

/* Pure rules. Nothing in this file touches Foundry. */

/** Compare names while ignoring case, accents, apostrophes, punctuation and a leading "The". */
export function normalize(name) {
  return String(name ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");
}

/** Every recognised item name mapped to its ability and tier. */
export const NAME_INDEX = (() => {
  const index = new Map();
  for (const ability of ABILITIES) {
    for (const name of [ability.name, ...ability.aliases]) {
      const base = normalize(name);
      index.set(base, { id: ability.id, tier: ability.tiers[0] });
      for (const tier of ability.tiers) {
        const rarity = normalize(RARITY_LABELS[tier]);
        index.set(`${base} ${rarity}`, { id: ability.id, tier });
        index.set(`${rarity} ${base}`, { id: ability.id, tier });
      }
    }
  }
  return index;
})();

export const rank = rarity => RARITIES.indexOf(rarity);

/** A surge can buy its own rarity or lower, so use the cheapest point that is high enough. */
export function pointToSpend(points, rarity) {
  return RARITIES.slice(rank(rarity)).find(r => (points[r] ?? 0) > 0) ?? null;
}

export function canCombine(points, from) {
  const rule = COMBINE[from];
  return !!rule && (points[from] ?? 0) >= rule.cost;
}

export function combine(points, from) {
  if (!canCombine(points, from)) return null;
  const { cost, to } = COMBINE[from];
  return { ...points, [from]: points[from] - cost, [to]: (points[to] ?? 0) + 1 };
}

/** List each requirement and whether it is met. */
export function requirements(ability, { scores, king, learned }) {
  const checks = [];
  const color = COLORS[ability.color];
  const [stat, min] = color.stat;
  checks.push({ label: `${STAT_LABELS[stat]} ${min}`, ok: (scores[stat] ?? 0) >= min });
  if (color.king || ability.king) checks.push({ label: "Qualities of a King", ok: !!king });
  if (ability.stats.length) {
    checks.push({
      label: ability.stats.map(([s, n]) => `${STAT_LABELS[s]} ${n}`).join(" or "),
      ok: ability.stats.some(([s, n]) => (scores[s] ?? 0) >= n)
    });
  }
  for (const group of ability.needs) {
    checks.push({
      label: group.map(id => BY_ID.get(id).name).join(" or "),
      ok: group.some(id => learned.has(id))
    });
  }
  return checks;
}

/**
 * Work out what a character can do with an ability.
 * state: learned | upgrade | available | noPoints | locked | excluded
 */
export function evaluate(ability, snapshot) {
  const owned = snapshot.learned.get(ability.id);
  const checks = requirements(ability, snapshot);
  const result = { checks, tier: owned?.tier ?? null, next: null, spend: null, excludedBy: null };

  if (owned) {
    result.next = ability.tiers[ability.tiers.indexOf(owned.tier) + 1] ?? null;
    if (result.next) result.spend = pointToSpend(snapshot.points, result.next);
    result.state = result.spend ? "upgrade" : "learned";
    return result;
  }

  result.next = ability.tiers[0];
  const blocker = ability.excludes.find(id => (snapshot.known ?? snapshot.learned).has(id));
  if (blocker) {
    result.excludedBy = BY_ID.get(blocker).name;
    result.state = "excluded";
  }
  else if (checks.some(c => !c.ok)) result.state = "locked";
  else {
    result.spend = pointToSpend(snapshot.points, result.next);
    result.state = result.spend ? "available" : "noPoints";
  }
  return result;
}

/** Learned abilities that would no longer meet their requirements without this one. */
export function dependents(id, learned) {
  const without = new Map(learned);
  without.delete(id);
  return ABILITIES.filter(a => without.has(a.id)
    && a.needs.some(group => group.includes(id) && !group.some(n => without.has(n))));
}
