import content from "./content.json";
import { createModel } from "./model-core.js";

/* The invented company: 210 people, where each stands at the three stops
 * (week 1, week 4, month 3), and an invented company-wide reading of the memo
 * for the sender's board. Everything is seeded, so it looks the same every time.
 * The model itself lives in model-core.js; this binds one to the bundled content. */

const m = createModel(content);

export const people = m.people;
export const leads = m.leads;
export const stats = m.stats;
export const evaluate = m.evaluate;
export const teamColour = m.teamColour;
export const themeColour = m.themeColour;
export const centreOf = m.centreOf;
export const clusterKeys = m.clusterKeys;
export const labelAlpha = m.labelAlpha;
export const clusterOf = m.clusterOf;
export const extent = m.extent;
export const setPortrait = m.setPortrait;
export const rng = m.rng;
