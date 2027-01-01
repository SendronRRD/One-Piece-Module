import { BY_ID, RARITY_LABELS } from "./abilities.mjs";
import { combine, evaluate, rank } from "./rules.mjs";
import {
  MODULE_ID, exactLink, findOwned, formsOf, getPoints, groupOf, groupOwned, linkFor, mainOf, snapshot, spentOn
} from "./links.mjs";

/*
 * Every change runs on a GM's client. Players can then use items and
 * compendiums they can't open themselves, and can't edit their own points.
 */
const CHANNEL = `module.${MODULE_ID}`;
const PLAYER_ACTIONS = new Set(["learn", "combine"]);
const pending = new Map();
let queue = Promise.resolve();

export const esc = text => String(text ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const firstGM = () => game.users
  .filter(u => u.isGM && u.active)
  .sort((a, b) => a.id.localeCompare(b.id))[0];

const announce = (actor, html) => {
  if (!game.settings.get(MODULE_ID, "announce")) return;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="op-haki-chat">${html}</div>`
  });
};

const savePoints = (actor, points) => actor.update({ [`flags.${MODULE_ID}.points`]: points });

/**
 * Put an ability on the character sheet, or move it up to a new tier.
 * fallback is copied when the ability has no linked item.
 */
async function applyTier(actor, ability, tier, spent, fallback = null) {
  const owned = findOwned(actor).get(ability.id);
  const flag = { id: ability.id, tier, spent: [...(owned?.flag?.spent ?? []), ...(spent ? [spent] : [])] };

  if (owned) {
    const target = exactLink(ability.id, tier);
    const current = owned.flag?.uuid ?? exactLink(ability.id, owned.tier)?.uuid;
    if (!target || target.uuid === current) {
      // One item covers both tiers, so keep it and record the new rarity.
      await owned.item.update({ [`flags.${MODULE_ID}.haki`]: { ...flag, uuid: current ?? null } });
      return { swapped: false };
    }
  }

  const link = linkFor(ability.id, tier);
  const source = (link && await fromUuid(link.uuid)) || fallback;
  if (!source) throw new Error(`${ability.name} isn't linked to an item yet. The GM can fix that in Haki Setup.`);

  const data = source.toObject();
  for (const key of ["_id", "folder", "ownership", "sort"]) delete data[key];
  foundry.utils.setProperty(data, "flags.core.sourceId", source.uuid);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.haki`, { ...flag, uuid: source.uuid });
  const created = await actor.createEmbeddedDocuments("Item", [data]);
  if (!created.length) throw new Error(`${ability.name} couldn't be added to ${actor.name}.`);
  if (owned) await actor.deleteEmbeddedDocuments("Item", [owned.item, ...owned.extras].map(i => i.id));
  return { swapped: true };
}

/** Give every form the Haki that any one of them has. */
async function syncForms(main) {
  const forms = groupOf(main);
  if (forms.length < 2) return;
  for (const [id, { tier, item }] of groupOwned(main)) {
    for (const form of forms) {
      const has = findOwned(form).get(id);
      if (!has || rank(has.tier) < rank(tier)) await applyTier(form, BY_ID.get(id), tier, null, item);
    }
  }
}

/* Each handler is given the main sheet, whichever form the request came from. */
const HANDLERS = {
  async learn(main, { id, tier, spend }) {
    const ability = BY_ID.get(id);
    const snap = snapshot(main);
    const check = evaluate(ability, snap);
    if (!["available", "upgrade"].includes(check.state) || check.next !== tier || check.spend !== spend) {
      throw new Error(`${main.name} can't learn ${ability.name} right now.`);
    }
    const upgrading = check.state === "upgrade";
    const { swapped } = await applyTier(main, ability, tier, spend);
    await savePoints(main, { ...snap.points, [spend]: snap.points[spend] - 1 });
    await syncForms(main);
    await announce(main, `<strong>${esc(main.name)}</strong> ${upgrading ? "raised" : "learned"} `
      + `<strong>${esc(ability.name)}</strong>${upgrading ? ` to ${RARITY_LABELS[tier]}` : ""}.`);
    if (upgrading && !swapped) {
      ui.notifications.info(`${ability.name} is now ${RARITY_LABELS[tier]} for ${main.name}. `
        + "No separate item is linked for that rarity, so the item itself wasn't changed.", { permanent: true });
    }
  },

  async combine(main, { from }) {
    const points = combine(getPoints(main), from);
    if (!points) throw new Error("There aren't enough points to combine.");
    await savePoints(main, points);
  },

  /* GM only from here down. */

  async setPoints(main, { rarity, value }) {
    await savePoints(main, { ...getPoints(main), [rarity]: Math.max(0, Math.trunc(Number(value) || 0)) });
  },

  async surge(main, { rarity, amount }) {
    const points = getPoints(main);
    await savePoints(main, { ...points, [rarity]: Math.max(0, points[rarity] + amount) });
  },

  async setKing(main, { value }) {
    await main.update({ [`flags.${MODULE_ID}.king`]: !!value });
  },

  /** Give the next tier for free, ignoring every requirement. */
  async give(main, { id }) {
    const { next } = evaluate(BY_ID.get(id), snapshot(main));
    if (!next) return;
    await applyTier(main, BY_ID.get(id), next, null);
    await syncForms(main);
  },

  /** Take an ability away from every form and return the points spent on it. */
  async refund(main, { id }) {
    const points = getPoints(main);
    for (const rarity of spentOn(main, id)) points[rarity] += 1;
    for (const form of groupOf(main)) {
      const owned = findOwned(form).get(id);
      if (owned) await form.deleteEmbeddedDocuments("Item", [owned.item, ...owned.extras].map(i => i.id));
    }
    await savePoints(main, points);
  },

  async linkForm(main, { formId }) {
    const form = game.actors.get(formId);
    if (!form || form === main || mainOf(form) !== form || formsOf(form).length) {
      throw new Error("That sheet can't be linked. It may already be part of another character.");
    }
    await form.update({ [`flags.${MODULE_ID}.mainForm`]: main.uuid });
    await syncForms(main);
  },

  async unlinkForm(main, { formId }) {
    await game.actors.get(formId)?.update({ [`flags.${MODULE_ID}.mainForm`]: null });
  }
};

/** Run one at a time, so a double click can't spend the same point twice. */
function enqueue(action, actorUuid, payload, user) {
  const job = queue.then(async () => {
    const found = await fromUuid(actorUuid);
    const actor = found?.documentName === "Token" ? found.actor : found;
    if (!actor || !HANDLERS[action]) throw new Error("That character couldn't be found.");
    if (!user?.isGM && !(PLAYER_ACTIONS.has(action) && actor.testUserPermission(user, "OWNER"))) {
      throw new Error("You don't have permission to do that.");
    }
    return HANDLERS[action](mainOf(actor), payload);
  });
  queue = job.catch(() => {});
  return job;
}

/** Ask for a change. Resolves true once it has been made. */
export async function request(action, actor, payload = {}) {
  try {
    if (game.user.isGM) await enqueue(action, actor.uuid, payload, game.user);
    else {
      if (!firstGM()) throw new Error("A GM needs to be online to do that.");
      await new Promise((resolve, reject) => {
        const requestId = foundry.utils.randomID();
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(new Error("The GM's game didn't answer. Check your sheet before you try again."));
        }, 15000);
        pending.set(requestId, { resolve, reject, timer });
        game.socket.emit(CHANNEL, {
          type: "request", requestId, userId: game.user.id, action, actorUuid: actor.uuid, payload
        });
      });
    }
    return true;
  }
  catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(err.message);
    return false;
  }
}

export function registerSocket() {
  game.socket.on(CHANNEL, async msg => {
    if (msg.type === "result") {
      const entry = pending.get(msg.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(msg.requestId);
      if (msg.error) entry.reject(new Error(msg.error));
      else entry.resolve();
      return;
    }
    if (msg.type !== "request" || firstGM()?.id !== game.user.id) return;
    let error = null;
    try { await enqueue(msg.action, msg.actorUuid, msg.payload, game.users.get(msg.userId)); }
    catch (err) { error = err.message; }
    game.socket.emit(CHANNEL, { type: "result", requestId: msg.requestId, error });
  });
}

/** Hand the same surge to several characters, then announce it once. */
export async function grantSurges(actors, rarity, amount, tellChat) {
  const done = [];
  // Two forms of one character share points, so only count them once.
  for (const actor of new Set(actors.map(mainOf))) if (await request("surge", actor, { rarity, amount })) done.push(actor.name);
  if (tellChat && amount > 0 && done.length) {
    await ChatMessage.create({
      content: `<div class="op-haki-chat"><h3>Spirit Surge!</h3><p><strong>${done.map(esc).join(", ")}</strong> `
        + `gained ${amount} ${RARITY_LABELS[rarity]} point${amount === 1 ? "" : "s"}.</p></div>`
    });
  }
  return done.length;
}

