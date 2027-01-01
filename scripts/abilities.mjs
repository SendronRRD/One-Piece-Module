/**
 * The Haki rules: names, rarities and requirements only. What an ability does
 * lives in the GM's own items, which are linked in Haki Setup.
 *
 * tiers   rarities the ability can be learned at, lowest first
 * stats   any ONE of these scores is enough
 * needs   every group must be met; any ONE ability in a group is enough
 * king    needs Qualities of a King
 * excludes  learning one locks the other
 */
export const RARITIES = ["uncommon", "rare", "veryRare", "legendary"];

export const RARITY_LABELS = {
  uncommon: "Uncommon",
  rare: "Rare",
  veryRare: "Very Rare",
  legendary: "Legendary"
};

/** How many points of a rarity combine into one of the next. Legendary can't be made. */
export const COMBINE = {
  uncommon: { cost: 2, to: "rare" },
  rare: { cost: 3, to: "veryRare" }
};

export const COLORS = {
  armament: { label: "Armament", icon: "fas fa-fist-raised", stat: ["con", 11] },
  observation: { label: "Observation", icon: "fas fa-eye", stat: ["wis", 11] },
  king: { label: "Supreme King", icon: "fas fa-crown", stat: ["cha", 11], king: true }
};

export const STAT_LABELS = {
  str: "Strength", dex: "Dexterity", con: "Constitution",
  int: "Intelligence", wis: "Wisdom", cha: "Charisma"
};

const [U, R, V, L] = RARITIES;
const dexOrStr = n => [["dex", n], ["str", n]];

const define = (color, list) => list.map(([id, name, tiers, rules = {}]) => ({
  id, name, color,
  tiers: [].concat(tiers),
  aliases: rules.aliases ?? [],
  stats: rules.stats ?? [],
  needs: rules.needs ?? [],
  king: rules.king ?? false,
  excludes: rules.excludes ?? []
}));

export const ABILITIES = [
  ...define("armament", [
    ["aura-of-life", "Aura of Life", U],
    ["soul-armor", "Soul Armor", U],
    ["spirit-blast", "Spirit Blast", U],
    ["weapon-hardening", "Weapon Hardening", [U, R, V]],
    ["vessel-of-resilience", "Vessel of Resilience", U],

    ["body-hardening", "Body Hardening", [R, V, L]],
    ["progressed-armament-haki", "Progressed Armament Haki", R, { needs: [["weapon-hardening"], ["body-hardening"]] }],
    ["soul-ravage", "Soul Ravage", [R, V, L]],
    ["soul-shield", "Soul Shield", R],
    ["internal-destruction", "Internal Destruction", [R, V, L], { needs: [["spirit-blast"]], stats: dexOrStr(13) }],
    ["force-of-will", "Force of Will", R, { stats: dexOrStr(13) }],
    ["shield-of-vengeance", "Shield of Vengeance", R],
    ["spirit-shot", "Spirit Shot", R],

    ["advanced-armament-haki", "Advanced Armament Haki", V, { needs: [["progressed-armament-haki"]] }],
    ["spirit-emission", "Spirit Emission", V],
    ["bullet-of-will", "Bullet of Will", V, { needs: [["spirit-shot"]], stats: [["dex", 13]] }],
    ["titans-grip", "Titan's Grip", V],
    ["blackened-fist-of-ruin", "Blackened Fist of Ruin", V, { needs: [["spirit-blast"]], stats: dexOrStr(15) }],
    ["crippling-blast", "Crippling Blast", V, { needs: [["spirit-blast"]] }],

    ["dark-armor", "Dark Armor", L],
    ["galaxy-impact", "Galaxy Impact", L, { stats: dexOrStr(15) }],
    ["element-infusion", "Element Infusion", L, { aliases: ["Elemental Infusion"], needs: [["weapon-hardening"]], excludes: ["permanent-black-weapon"] }],
    ["abyssal-hole", "Abyssal Hole", L, { needs: [["spirit-blast"]], stats: dexOrStr(15) }],
    ["permanent-black-weapon", "Permanent Black Weapon", L, { aliases: ["Permanent Black Weapons"], needs: [["weapon-hardening"]], excludes: ["element-infusion"] }],
    ["thunderbolt-volley", "Thunderbolt Volley", L, { needs: [["spirit-shot"]], stats: [["dex", 15]] }],
    ["divine-departure", "Divine Departure", L, { needs: [["spirit-blast"]], stats: dexOrStr(15) }],
    ["kings-conquest", "King's Conquest", L, { needs: [["weapon-hardening"]], king: true }]
  ]),

  ...define("observation", [
    ["vision-of-light", "Vision of Light", U],
    ["aura-detection", "Aura Detection", U],
    ["predict-outcome", "Predict Outcome", U],
    ["spirit-sense", "Spirit Sense", U],
    ["predictive-strike", "Predictive Strike", U],
    ["aura-reading", "Aura Reading", U],
    ["far-sight", "Far Sight", U],
    ["echoing-shot", "Echoing Shot", U],

    ["x-ray-vision", "X-Ray Vision", R],
    ["aura-analysis", "Aura Analysis", R, { needs: [["aura-reading"]] }],
    ["echo-of-futures-past", "Echo of Futures Past", R],
    ["hawks-gaze", "Hawk's Gaze", R],
    ["empathic-resonance", "Empathic Resonance", R],
    ["echolocation", "Echolocation", R],
    ["imminent-sense", "Imminent Sense", R],
    ["predictive-shot", "Predictive Shot", R],

    ["soul-gaze", "Soul Gaze", V, { needs: [["aura-reading"]] }],
    ["chronostasis", "Chronostasis", V],
    ["glimpse-into-the-future", "Glimpse Into the Future", [V, L], { needs: [["predict-outcome"]] }],
    ["infinite-sight", "Infinite Sight", V, { needs: [["x-ray-vision", "far-sight"]] }],
    ["preemptive-strike", "Preemptive Strike", V],
    ["absolute-perception", "Absolute Perception", V, { needs: [["echolocation"]] }],

    ["traveling-gaze", "Traveling Gaze", L, { aliases: ["Travelling Gaze"], needs: [["far-sight"]] }],
    ["the-zone", "The Zone", L, { needs: [["predict-outcome"]] }],
    ["voice-of-all-things", "The Voice of All Things", L, { needs: [["aura-detection", "aura-reading"]], king: true }],
    ["aura-of-all-things", "Aura of All Things", L],
    ["clairvoyance", "Clairvoyance", L, { aliases: ["Clairvoyant Strike"] }]
  ]),

  ...define("king", [
    ["voice-of-influence", "Voice of Influence", U],
    ["lords-demand", "Lord's Demand", U],
    ["kings-resolve", "King's Resolve", U],
    ["roar-of-the-monarch", "Roar of the Monarch", U],
    ["frightening-gaze", "Frightening Gaze", U],
    ["kings-companion", "King's Companion", U],

    ["leader-of-the-animal-kingdom", "Leader of the Animal Kingdom", R],
    ["kings-radiance", "King's Radiance", R],
    ["command-the-battlefield", "Command the Battlefield", R],
    ["kings-wrath", "King's Wrath", R],
    ["supreme-terror", "Supreme Terror", R],

    ["resonating-presence", "Resonating Presence", V],
    ["sovereigns-resolve", "Sovereign's Resolve", V],
    ["willpower-ravage", "Willpower Ravage", V],
    ["dread-sovereigns-roar", "Dread Sovereign's Roar", V, { needs: [["supreme-terror"]] }],
    ["observation-killer", "Observation Killer", V],

    ["conquerors-bulwark", "Conqueror's Bulwark", L],
    ["overpower-devil-fruit-effects", "Overpower Devil Fruit Effects", L],
    ["unyielding-conquerors-wrath", "Unyielding Conqueror's Wrath", L],
    ["complete-willpower-domination", "Complete Willpower Domination", L],
    ["lords-mirror", "Lord's Mirror", L],
    ["conquerors-maelstrom", "Conqueror's Maelstrom", L, { needs: [["dread-sovereigns-roar", "resonating-presence"]] }]
  ])
];

export const BY_ID = new Map(ABILITIES.map(a => [a.id, a]));
