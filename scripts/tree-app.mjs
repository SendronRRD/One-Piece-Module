import { ABILITIES, BY_ID, COLORS, RARITIES, RARITY_LABELS } from "./abilities.mjs";
import { dependents, evaluate } from "./rules.mjs";
import { MODULE_ID, formsOf, linkFor, mainOf, snapshot } from "./links.mjs";
import { esc, request } from "./actions.mjs";
import { buildPoints } from "./points.mjs";
import { FormsApp } from "./forms-app.mjs";

const PLACEHOLDER = "icons/svg/aura.svg";

const STATE_TEXT = {
  learned: "Learned",
  upgrade: "Can be raised",
  available: "Can be learned",
  noPoints: "Needs a point",
  locked: "Requirements not met",
  excluded: "Locked out"
};

export class HakiTree extends Application {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.tab = "armament";
    this.selected = null;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["op-haki"],
      template: `modules/${MODULE_ID}/templates/tree.hbs`,
      width: 940,
      height: 720,
      resizable: true,
      scrollY: [".op-rows", ".op-detail"]
    });
  }

  static open(actor) {
    const id = `op-haki-${actor.uuid.replaceAll(".", "-")}`;
    const existing = Object.values(ui.windows).find(w => w.id === id);
    if (existing) return existing.bringToTop();
    return new HakiTree(actor, { id }).render(true);
  }

  /** Redraw every open tree, for example after the GM links an item. */
  static refreshAll() {
    for (const app of Object.values(ui.windows)) if (app instanceof HakiTree) app.render(false);
  }

  get title() {
    return `Haki Tree: ${this.actor.name}`;
  }

  async getData() {
    const snap = snapshot(this.actor);
    const view = ability => this.#tile(ability, snap);
    const inTab = ABILITIES.filter(a => a.color === this.tab);
    if (BY_ID.get(this.selected)?.color !== this.tab) this.selected = null;

    const main = mainOf(this.actor);
    const others = [main, ...formsOf(main)].filter(a => a !== this.actor).map(a => a.name);

    return {
      color: this.tab,
      sharedWith: others.join(", "),
      isGM: game.user.isGM,
      king: snap.king,
      tabs: Object.entries(COLORS).map(([id, c]) => {
        const all = ABILITIES.filter(a => a.color === id);
        return {
          id, label: c.label, icon: c.icon, active: id === this.tab,
          learned: all.filter(a => snap.learned.has(a.id)).length, total: all.length
        };
      }),
      needsKing: this.tab === "king" && !snap.king,
      rows: RARITIES.map(rarity => ({
        rarity, label: RARITY_LABELS[rarity],
        tiles: inTab.filter(a => a.tiers[0] === rarity).map(view)
      })),
      detail: this.selected ? await this.#detail(BY_ID.get(this.selected), snap) : null
    };
  }

  #tile(ability, snap) {
    const check = evaluate(ability, snap);
    const owned = snap.learned.get(ability.id);
    const link = linkFor(ability.id, owned?.tier ?? ability.tiers[0]);
    const needs = ability.needs.flat();
    return {
      id: ability.id, name: ability.name, state: check.state,
      stateText: STATE_TEXT[check.state],
      img: owned?.item.img ?? link?.img ?? PLACEHOLDER,
      unlinked: !link && !owned,
      selected: ability.id === this.selected,
      needs: needs.join(" "), hasNeeds: needs.length > 0,
      pips: ability.tiers.length > 1
        ? ability.tiers.map(t => ({ rarity: t, filled: !!owned && ability.tiers.indexOf(t) <= ability.tiers.indexOf(owned.tier) }))
        : null
    };
  }

  async #detail(ability, snap) {
    const tile = this.#tile(ability, snap);
    const check = evaluate(ability, snap);
    const owned = snap.learned.get(ability.id);
    const canAct = ["available", "upgrade"].includes(check.state) && (!tile.unlinked);
    const verb = owned ? `Raise to ${RARITY_LABELS[check.next]}` : "Learn";

    let description = "";
    try {
      const link = linkFor(ability.id, owned?.tier ?? ability.tiers[0]);
      const source = owned?.item ?? (link ? await fromUuid(link.uuid) : null);
      const raw = source?.system?.description?.value ?? "";
      description = await TextEditor.enrichHTML(raw, {
        async: true, secrets: game.user.isGM, rollData: this.actor.getRollData(), relativeTo: source
      });
    }
    catch (err) { console.warn(`${MODULE_ID} | Couldn't read ${ability.name}`, err); }

    return {
      ...tile, checks: check.checks, excludedBy: check.excludedBy, description,
      rarityText: ability.tiers.map(t => RARITY_LABELS[t]).join(", "),
      tierText: owned && ability.tiers.length > 1 ? RARITY_LABELS[owned.tier] : null,
      rarity: owned?.tier ?? ability.tiers[0],
      excludes: ability.excludes.map(id => BY_ID.get(id).name).join(", "),
      canAct, verb,
      costText: canAct ? `Uses 1 ${RARITY_LABELS[check.spend]} point`
        : (check.next && ["learned", "noPoints"].includes(check.state))
          ? `${owned ? `Raising to ${RARITY_LABELS[check.next]} needs` : "Needs"} a ${RARITY_LABELS[check.next]} point or higher` : null,
      canOpen: !!owned || (game.user.isGM && !tile.unlinked),
      canGive: game.user.isGM && !!check.next && !tile.unlinked,
      giveText: owned ? `Raise to ${RARITY_LABELS[check.next]} for free` : "Give for free",
      canRefund: game.user.isGM && !!owned
    };
  }

  async _render(...args) {
    await super._render(...args);
    // Redraw whenever the character changes, the same way their sheet does.
    this.actor.apps[this.appId] = this;
  }

  async close(options) {
    delete this.actor.apps[this.appId];
    return super.close(options);
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    root.querySelector(".op-points-slot").append(buildPoints(this.actor));

    root.addEventListener("click", event => {
      const target = event.target.closest("[data-op]");
      if (!target || target.disabled) return;
      event.preventDefault();
      this.#onAction(target.dataset.op, target);
    });
    root.querySelector(".op-king-toggle input")?.addEventListener("change", event => {
      request("setKing", this.actor, { value: event.target.checked });
    });

    // Point out what an ability requires while the mouse or focus is on it.
    for (const tile of root.querySelectorAll(".op-tile[data-needs]")) {
      const mark = on => tile.dataset.needs.split(" ").filter(Boolean).forEach(id =>
        root.querySelector(`.op-tile[data-id="${id}"]`)?.classList.toggle("op-required", on));
      tile.addEventListener("pointerenter", () => mark(true));
      tile.addEventListener("pointerleave", () => mark(false));
      tile.addEventListener("focus", () => mark(true));
      tile.addEventListener("blur", () => mark(false));
    }
  }

  async #onAction(op, target) {
    const ability = BY_ID.get(this.selected);
    switch (op) {
      case "tab": this.tab = target.dataset.tab; return this.render(false);
      case "select": this.selected = target.dataset.id; return this.render(false);
      case "learn": return this.#learn(ability);
      case "open": {
        const owned = snapshot(this.actor).learned.get(ability.id);
        const item = owned?.item ?? await fromUuid(linkFor(ability.id, ability.tiers[0])?.uuid);
        return item?.sheet.render(true);
      }
      case "forms": return new FormsApp(mainOf(this.actor)).render(true);
      case "give": return request("give", this.actor, { id: ability.id });
      case "refund": return this.#refund(ability);
    }
  }

  async #learn(ability) {
    const check = evaluate(ability, snapshot(this.actor));
    if (!check.spend) return;
    const higher = check.spend !== check.next
      ? `<p class="op-warning">You have no ${RARITY_LABELS[check.next]} points, so this uses a higher one.</p>` : "";
    const yes = await Dialog.confirm({
      title: ability.name,
      content: `<p>Spend <strong>1 ${RARITY_LABELS[check.spend]}</strong> point on <strong>${esc(ability.name)}</strong>`
        + `${ability.tiers.length > 1 ? ` (${RARITY_LABELS[check.next]})` : ""}?</p>${higher}`
    });
    if (yes) await request("learn", this.actor, { id: ability.id, tier: check.next, spend: check.spend });
  }

  async #refund(ability) {
    const { learned } = snapshot(this.actor);
    const spent = learned.get(ability.id)?.flag?.spent ?? [];
    const needed = dependents(ability.id, learned).map(a => a.name);
    const yes = await Dialog.confirm({
      title: `Remove ${ability.name}`,
      content: `<p>Remove <strong>${esc(ability.name)}</strong> from ${esc(this.actor.name)}? `
        + (spent.length ? `They get back: ${spent.map(r => `1 ${RARITY_LABELS[r]}`).join(", ")}.` : "No points were spent on it, so none are returned.")
        + "</p>" + (needed.length ? `<p class="op-warning">Still needed by: ${needed.map(esc).join(", ")}.</p>` : "")
    });
    if (yes) await request("refund", this.actor, { id: ability.id });
  }
}
