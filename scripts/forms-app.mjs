import { MODULE_ID, formsOf, mainOf } from "./links.mjs";
import { normalize } from "./rules.mjs";
import { request } from "./actions.mjs";

/** Link a character's other sheets, such as a dragon form, so they share points. */
export class FormsApp extends FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "op-haki-forms",
      title: "Linked Forms",
      classes: ["op-haki", "op-form"],
      template: `modules/${MODULE_ID}/templates/forms.hbs`,
      width: 420,
      height: 520,
      closeOnSubmit: false
    });
  }

  constructor(main, options) {
    super(main, options);
    this.main = main;
  }

  getData() {
    const row = a => ({ id: a.id, name: a.name, img: a.img });
    const others = game.actors
      .filter(a => a !== this.main && ["character", "npc"].includes(a.type) && mainOf(a) === a && !formsOf(a).length)
      .sort((a, b) => a.name.localeCompare(b.name));
    // Start with sheets that share the character's first name.
    this.search ??= normalize(this.main.name).split(" ")[0];
    if (!others.some(a => normalize(a.name).includes(normalize(this.search)))) this.search = "";
    return { name: this.main.name, search: this.search, forms: formsOf(this.main).map(row), others: others.map(row) };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    const search = root.querySelector(".op-search");
    const filter = () => {
      this.search = search.value;
      const text = normalize(search.value);
      for (const row of root.querySelectorAll(".op-pick")) row.hidden = !normalize(row.dataset.name).includes(text);
    };
    search.addEventListener("input", filter);
    filter();
    for (const button of root.querySelectorAll("[data-op]")) {
      button.addEventListener("click", async () => {
        button.disabled = true;
        await request(button.dataset.op, this.main, { formId: button.dataset.id });
        this.render(false);
      });
    }
  }

  async _updateObject() {}
}
