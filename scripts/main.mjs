import { MODULE_ID, getLinks, groupOf, mainOf } from "./links.mjs";
import { registerSocket } from "./actions.mjs";
import { buildPoints } from "./points.mjs";
import { HakiTree } from "./tree-app.mjs";
import { SetupApp, SurgeApp } from "./gm-apps.mjs";

const isStarred = actor => !!game.settings.get(MODULE_ID, "party")?.ids?.includes(actor.id);

// Linked forms and starred crew can be NPC sheets, and their players still need the tree.
const usesHaki = actor => actor?.isOwner
  && (actor.type === "character" || (actor.type === "npc" && (game.user.isGM || mainOf(actor) !== actor || isStarred(actor))));

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "links", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => {
      HakiTree.refreshAll();
      Object.values(ui.windows).find(w => w instanceof SetupApp)?.render(false);
    }
  });
  // { ids: [...] } once the GM has changed a star in the Spirit Surge window.
  game.settings.register(MODULE_ID, "party", { scope: "world", config: false, type: Object, default: {} });
  game.settings.register(MODULE_ID, "announce", {
    name: "Announce learned Haki",
    hint: "Post a chat message when a character learns or raises a Haki ability.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.registerMenu(MODULE_ID, "setup", {
    name: "Haki Setup",
    label: "Open Haki Setup",
    hint: "Link each Haki ability to the item you already made for it.",
    icon: "fas fa-link",
    type: SetupApp,
    restricted: true
  });
});

Hooks.once("ready", () => {
  registerSocket();
  game.modules.get(MODULE_ID).api = {
    openTree: actor => HakiTree.open(actor),
    openSurge: () => new SurgeApp().render(true),
    openSetup: () => new SetupApp().render(true)
  };
  if (game.user.isGM && !Object.keys(getLinks()).length) {
    ui.notifications.info("Haki Tree: open Haki Setup in the Actors tab to link your abilities.");
  }
});

/* Only a GM may change points or Qualities of a King. */
Hooks.on("preUpdateActor", (_actor, changes) => {
  if (game.user.isGM) return;
  const expanded = foundry.utils.expandObject(changes);
  if (!Object.keys(expanded.flags ?? {}).some(k => k === MODULE_ID || k === `-=${MODULE_ID}`)) return;
  ui.notifications.warn("Only the GM can change Spirit Surge points.");
  return false;
});

/* Points live on the main sheet, so redraw its other forms when they change. */
Hooks.on("updateActor", (actor, changes) => {
  if (!changes.flags?.[MODULE_ID]) return;
  for (const form of groupOf(actor)) if (form !== actor) form.render(false);
  if ("mainForm" in changes.flags[MODULE_ID]) HakiTree.refreshAll();
});

/* Open the tree from any character sheet's title bar. */
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!usesHaki(sheet.actor)) return;
  buttons.unshift({
    label: "Haki", class: "op-haki-open", icon: "fas fa-fist-raised",
    onclick: () => HakiTree.open(sheet.actor)
  });
});

/* Show the counter at the top of the Features tab. */
Hooks.on("renderActorSheet", (sheet, html) => {
  if (!usesHaki(sheet.actor)) return;
  const root = html[0];
  root.querySelectorAll(".op-points").forEach(el => el.remove());
  const tab = root.querySelector('.tab[data-tab="features"]');
  tab?.prepend(buildPoints(sheet.actor, { onOpen: () => HakiTree.open(sheet.actor) }));
});

/* GM buttons in the Actors tab. */
Hooks.on("renderActorDirectory", (_app, html) => {
  if (!game.user.isGM) return;
  const header = html[0].querySelector(".directory-header");
  if (!header || header.querySelector(".op-directory")) return;
  const row = document.createElement("div");
  row.className = "op-directory action-buttons flexrow";
  for (const [label, icon, App] of [["Spirit Surge", "fa-bolt", SurgeApp], ["Haki Setup", "fa-link", SetupApp]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<i class="fas ${icon}"></i> ${label}`;
    button.addEventListener("click", () => new App().render(true));
    row.append(button);
  }
  header.append(row);
});
