import { COMBINE, RARITIES, RARITY_LABELS } from "./abilities.mjs";
import { canCombine } from "./rules.mjs";
import { getPoints } from "./links.mjs";
import { request } from "./actions.mjs";

/** The Spirit Surge counter, shared by the character sheet and the tree window. */
export function buildPoints(actor, { onOpen = null } = {}) {
  const points = getPoints(actor);
  const row = document.createElement("div");
  row.className = "op-points";

  const title = document.createElement("span");
  title.className = "op-points-title";
  title.textContent = "Spirit Surges";
  row.append(title);

  for (const rarity of RARITIES) {
    const cell = document.createElement("label");
    cell.className = `op-point op-${rarity}`;
    const value = document.createElement(game.user.isGM ? "input" : "span");
    value.classList.add("op-point-value");
    if (game.user.isGM) {
      Object.assign(value, { type: "number", min: 0, step: 1, value: points[rarity] });
      value.ariaLabel = `${RARITY_LABELS[rarity]} points`;
      value.addEventListener("change", event => {
        event.stopPropagation(); // Keep the character sheet from submitting itself.
        request("setPoints", actor, { rarity, value: value.value });
      });
    }
    else value.textContent = points[rarity];
    const name = document.createElement("span");
    name.className = "op-point-name";
    name.textContent = RARITY_LABELS[rarity];
    cell.append(value, name);
    row.append(cell);

    const rule = COMBINE[rarity];
    if (!rule) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "op-combine";
    button.disabled = !canCombine(points, rarity);
    const text = `Combine ${rule.cost} ${RARITY_LABELS[rarity]} into 1 ${RARITY_LABELS[rule.to]}`;
    button.dataset.tooltip = text;
    button.ariaLabel = text;
    button.innerHTML = `${rule.cost} <i class="fas fa-arrow-right"></i> 1`;
    button.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      button.disabled = true;
      if (!await request("combine", actor, { from: rarity })) button.disabled = false;
    });
    row.append(button);
  }

  if (onOpen) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "op-open-tree";
    open.innerHTML = '<i class="fas fa-fist-raised"></i> Haki Tree';
    open.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      onOpen();
    });
    row.append(open);
  }
  return row;
}
