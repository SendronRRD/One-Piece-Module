import { ABILITIES, BY_ID, COLORS, RARITIES, RARITY_LABELS } from "./abilities.mjs";
import { normalize } from "./rules.mjs";
import { MODULE_ID, autoMatch, exactLink, formsOf, getLinks, getPoints, mainOf, setLink } from "./links.mjs";
import { grantSurges } from "./actions.mjs";

/** The campaign's PCs, recognised by name until the GM changes the stars. */
const PC_NAMES = [/\bflynn\b/, /\bfreyr?\b/, /^jack\b|\brackham\b/, /\bmodeus\b/, /\btyrann?us\b/];

function partyIds(actors) {
  const saved = game.settings.get(MODULE_ID, "party")?.ids;
  if (saved) return new Set(saved);
  const ids = new Set();
  for (const pattern of PC_NAMES) {
    // With several matches, prefer a player's sheet, then the plainest name.
    const [best] = actors.filter(a => pattern.test(normalize(a.name)))
      .sort((a, b) => (b.hasPlayerOwner - a.hasPlayerOwner) || (a.name.length - b.name.length));
    if (best) ids.add(best.id);
  }
  return ids;
}

/** Hand out Spirit Surges to one or more characters. */
export class SurgeApp extends FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "op-haki-surge",
      title: "Grant Spirit Surge",
      classes: ["op-haki", "op-form"],
      template: `modules/${MODULE_ID}/templates/surge.hbs`,
      width: 460,
      height: "auto"
    });
  }

  getData() {
    const chosen = new Set((canvas.ready ? canvas.tokens.controlled : [])
      .filter(t => t.actor).map(t => mainOf(t.actor).id));
    // Linked forms share the main sheet's points, so only the main sheet is listed.
    const actors = game.actors.filter(a => ["character", "npc"].includes(a.type) && mainOf(a) === a);
    this.party = partyIds(actors.filter(a => a.type === "character"));
    const characters = actors.map(a => ({
      id: a.id, name: a.name, img: a.img, checked: chosen.has(a.id), pc: this.party.has(a.id),
      // There can be hundreds of NPCs, so they only show up in a search.
      quiet: a.type === "npc" && !this.party.has(a.id) && !chosen.has(a.id),
      forms: formsOf(a).map(f => f.name).join(", "),
      points: RARITIES.map(r => ({ rarity: r, label: RARITY_LABELS[r], value: getPoints(a)[r] }))
    })).sort((a, b) => a.name.localeCompare(b.name));
    return {
      pcs: characters.filter(c => c.pc),
      others: characters.filter(c => !c.pc),
      openOthers: characters.some(c => !c.pc && c.checked) || !this.party.size,
      rarities: RARITIES.map((r, i) => ({ id: r, label: RARITY_LABELS[r], checked: i === 0 }))
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    const boxes = () => [...root.querySelectorAll(".op-person")]
      .filter(row => this.party.has(row.dataset.id))
      .map(row => row.querySelector("input"));
    root.querySelector("[data-op=all]").addEventListener("click", () => {
      const list = boxes();
      const on = !list.every(box => box.checked);
      for (const box of list) box.checked = on;
      if (!list.length) ui.notifications.warn("No PCs are starred yet. Open \"Add someone else\" and star them.");
    });
    const search = root.querySelector(".op-search");
    search.addEventListener("keydown", event => { if (event.key === "Enter") event.preventDefault(); });
    search.addEventListener("input", () => {
      const text = normalize(search.value);
      for (const row of root.querySelectorAll(".op-others .op-person")) {
        const checked = row.querySelector("input").checked;
        row.hidden = !checked && (text ? !normalize(row.dataset.name).includes(text) : "quiet" in row.dataset);
      }
    });
    for (const star of root.querySelectorAll("[data-op=star]")) {
      star.addEventListener("click", event => {
        event.preventDefault(); // The star sits inside the row's label.
        const { id } = star.closest(".op-person").dataset;
        const on = !this.party.delete(id);
        if (on) this.party.add(id);
        star.setAttribute("aria-pressed", on);
        const row = star.closest(".op-person");
        delete row.dataset.quiet;
        root.querySelector(on ? ".op-pcs" : ".op-others").append(row);
        game.settings.set(MODULE_ID, "party", { ids: [...this.party] });
      });
    }
  }

  async _updateObject(_event, formData) {
    const data = foundry.utils.expandObject(formData);
    const actors = Object.entries(data.actors ?? {}).filter(([, on]) => on).map(([id]) => game.actors.get(id));
    const amount = Math.trunc(Number(data.amount) || 0);
    if (!actors.length) return ui.notifications.warn("No characters were selected, so no points were given.");
    if (!amount) return ui.notifications.warn("The amount was 0, so no points were given.");
    const count = await grantSurges(actors, data.rarity, amount, data.announce);
    if (count) ui.notifications.info(`Updated ${count} character${count === 1 ? "" : "s"}.`);
  }
}

/** Link each ability to an item that already exists in the world. */
export class SetupApp extends FormApplication {
  onlyEmpty = false;

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "op-haki-setup",
      title: "Haki Setup",
      classes: ["op-haki", "op-form"],
      template: `modules/${MODULE_ID}/templates/setup.hbs`,
      width: 620,
      height: 720,
      resizable: true,
      closeOnSubmit: false,
      scrollY: [".op-setup-list"]
    });
  }

  getData() {
    const links = getLinks();
    const rows = ABILITIES.map(a => ({
      id: a.id, name: a.name, color: a.color,
      slots: a.tiers.map((tier, i) => ({
        tier, label: RARITY_LABELS[tier], link: exactLink(a.id, tier, links), optional: i > 0
      }))
    }));
    const ready = rows.filter(r => r.slots[0].link).length;
    return {
      ready, total: rows.length, onlyEmpty: this.onlyEmpty,
      groups: Object.entries(COLORS).map(([id, c]) => ({
        id, label: c.label, icon: c.icon,
        rows: rows.filter(r => r.color === id && (!this.onlyEmpty || !r.slots[0].link))
      })).filter(g => g.rows.length)
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    root.querySelector("[data-op=match]").addEventListener("click", async event => {
      event.currentTarget.disabled = true;
      const { added, duplicates } = await autoMatch();
      ui.notifications.info(added ? `Linked ${added} item${added === 1 ? "" : "s"}.` : "No new matches were found.");
      if (duplicates.length) {
        ui.notifications.warn(`More than one item has these names, so check the right one is linked: ${duplicates.join(", ")}.`, { permanent: true });
      }
      this.render(false);
    });
    root.querySelector("[data-op=filter]").addEventListener("change", event => {
      event.stopPropagation();
      this.onlyEmpty = event.target.checked;
      this.render(false);
    });
    for (const slot of root.querySelectorAll(".op-slot")) {
      const { id, tier } = slot.dataset;
      slot.addEventListener("dragover", event => { event.preventDefault(); slot.classList.add("op-over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("op-over"));
      slot.addEventListener("drop", event => { slot.classList.remove("op-over"); this.#drop(event, id, tier); });
      slot.querySelector("[data-op=clear]")?.addEventListener("click", () => setLink(id, tier, null));
      slot.querySelector("[data-op=view]")?.addEventListener("click", async () => {
        const item = await fromUuid(exactLink(id, tier)?.uuid);
        if (item) item.sheet.render(true);
        else ui.notifications.warn("That item no longer exists. Link another one.");
      });
    }
  }

  async #drop(event, id, tier) {
    event.preventDefault();
    const data = TextEditor.getDragEventData(event);
    if (data.type !== "Item" || !data.uuid) return ui.notifications.warn("Drop an item here.");
    const item = await fromUuid(data.uuid);
    if (!item) return;
    if (item.parent) {
      return ui.notifications.warn("That copy belongs to a character. Drag it to your Items tab first, then link that one.");
    }
    await setLink(id, tier, { uuid: item.uuid, name: item.name, img: item.img });
    if (item.name !== BY_ID.get(id).name) ui.notifications.info(`Linked ${item.name} to ${BY_ID.get(id).name}.`);
  }

  async _updateObject() {}
}
