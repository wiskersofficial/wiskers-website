/* The memo's people model as pure data: createModel(content) builds one
 * self-contained invented company and answers questions about it. No browser,
 * no bundled content, so Node can build and test it. Everything is seeded, so
 * it looks the same every time. model.js binds one model to the bundled content. */

const GOLDEN = 2.399963229728653;
const SPACING = 0.036;

const COUNTS = { sales: 50, support: 38, success: 24, platform: 42, reports: 4, other: 52 };
const ONBOARDING = 8;
const LEAD_EVERY = 8;

/* cluster centres in world units; the field fits roughly x -1.1..1.1, y -0.8..0.9 */
const CENTRES = [
  { sales: [-0.78, 0.22], support: [-0.02, 0.62], success: [0.62, 0.3], platform: [-0.4, -0.52], reports: [0.1, -0.7], other: [0.78, -0.46] },
  { sales: [-0.78, 0.22], care: [0.3, 0.46], platform: [-0.4, -0.52], reports: [0.1, -0.7], other: [0.78, -0.46] },
  { sales: [-0.78, 0.22], care: [0.3, 0.46], platform: [-0.4, -0.52], other: [0.78, -0.46] }
];

const CLUSTER_KEYS = ["sales", "support", "success", "care", "platform", "reports", "other"];

/* an invented company-wide reading, shaped so that clusters differ */
const MISREAD = { sales: [0.35, "sales"], support: [0.25, "support"], success: [0.12, "nobody"], platform: [0.15, "nobody"], reports: [0.2, "nobody"], other: [0.18, "nobody"] };
const UNOPENED = { sales: 0.18, support: 0.08, success: 0.05, platform: 0.16, reports: 0.05, other: 0.2 };
const WORRY = {
  support: ["security", "manager", "pay", "customers", "work"],
  success: ["customers", "security", "work", "manager", "pay"],
  sales: ["pay", "customers", "security", "manager", "work"],
  platform: ["work", "security", "manager", "pay", "customers"],
  reports: ["security", "work", "manager", "pay", "customers"],
  other: ["why", "pay", "manager", "security", "customers"]
};
const WORRY_W = [0.42, 0.22, 0.16, 0.12, 0.08];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* which cluster each person is in at each stop */
function clusterAt(p, stop) {
  if (stop === 0) return p.team;
  if (p.head) return "gone";
  if (p.team === "support" || p.team === "success" || p.onboarding) return "care";
  if (stop === 2 && p.team === "reports") return "platform";
  return p.team;
}

function buildPeople() {
  const rand = rng(210);
  const people = [];
  for (const [team, n] of Object.entries(COUNTS)) {
    for (let i = 0; i < n; i++) {
      people.push({
        id: people.length,
        team,
        lead: team !== "reports" && i > 0 && i <= Math.floor(n / LEAD_EVERY),
        onboarding: team === "sales" && i >= n - ONBOARDING,
        head: team === "support" && i === 0,
        dana: team === "success" && i === 0,
        delay: rand(),
        arc: (rand() - 0.5) * 2,
        order: rand(),
        phase: rand() * 6.283,
        pos: [null, null, null],
        alpha: [1, 1, 1],
        mgr: [-1, -1, -1]
      });
    }
  }
  return people;
}

/* the thirty people the memo names, looked up by their place in their own team;
 * everyone else falls back to a numbered colleague label */
function namePeople(people, named) {
  const seen = {};
  for (const p of people) {
    const index = seen[p.team] || 0;
    seen[p.team] = index + 1;
    const entry = named.find((e) => e.team === p.team && e.index === index);
    p.name = entry ? entry.name : null;
    p.title = entry ? entry.title : null;
    p.label = p.name ? p.name : "Colleague " + String(p.id + 1).padStart(3, "0");
  }
}

function illustrate(people) {
  const rand = rng(4242);
  for (const p of people) {
    const opened = rand() > UNOPENED[p.team];
    const [wrongP, wrongKind] = MISREAD[p.team];
    const wrong = opened && rand() < wrongP;
    let r = rand();
    let w = 0;
    let theme = WORRY[p.team][0];
    for (let i = 0; i < WORRY_W.length; i++) {
      w += WORRY_W[i];
      if (r < w) {
        theme = WORRY[p.team][i];
        break;
      }
    }
    p.ill = {
      opened,
      correct: opened && !wrong,
      wrong: wrong ? (rand() < 0.75 ? wrongKind : "nobody") : null,
      worry: theme,
      ready: !p.lead || rand() > 0.3
    };
  }
}

/* where each person is at memo time t (0 = week 1, 1 = week 4, 2 = month 3) */
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function evaluate(p, t, calm) {
  const stop = t < 1 ? 0 : 1;
  const u = t < 1 ? t : Math.min(1, t - 1);
  const local = calm ? (u > 0.5 ? 1 : 0) : smooth((u - p.delay * 0.45) / 0.55);
  const from = p.pos[stop];
  const to = p.pos[stop + 1];
  let x = from[0] + (to[0] - from[0]) * local;
  let y = from[1] + (to[1] - from[1]) * local;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const swirl = Math.sin(Math.PI * local) * 0.22 * p.arc;
  x += -dy * swirl;
  y += dx * swirl;
  const a = p.alpha[stop] + (p.alpha[stop + 1] - p.alpha[stop]) * local;
  return { x, y, a };
}

/* the label for a cluster fades in and out with t */
function labelAlpha(key, t) {
  const s = (x) => smooth(x);
  switch (key) {
    case "support":
    case "success":
      return 1 - s((t - 0.2) / 0.4);
    case "care":
      return s((t - 0.6) / 0.4);
    case "reports":
      return 1 - s((t - 1.3) / 0.5);
    default:
      return 1;
  }
}

export function createModel(content) {
  /* a portrait screen gets the same arrangement squeezed across and stretched down */
  let SX = 1;
  let SY = 1;
  const centre = (stop, key) => {
    const c = CENTRES[stop][key];
    return c ? [c[0] * SX, c[1] * SY] : null;
  };

  const teamColour = Object.fromEntries(Object.entries(content.teams).map(([k, v]) => [k, hex(v.color)]));
  const themeColour = Object.fromEntries(Object.entries(content.themes).map(([k, v]) => [k, hex(v.color)]));

  const people = buildPeople();
  namePeople(people, content.people || []);

  function layout() {
    for (let stop = 0; stop < 3; stop++) {
      const groups = {};
      for (const p of people) (groups[clusterAt(p, stop)] ||= []).push(p);
      for (const [key, members] of Object.entries(groups)) {
        if (key === "gone") continue;
        const middle = centre(stop, key);
        /* a fixed order per person, with arrivals last (outer rim), so a cluster that
         * keeps its members keeps its shape and only the movers move */
        const arrival = (p) => (p.onboarding || (stop === 2 && p.team === "reports") ? 10 : 0);
        const order = [...members].sort((a, b) => arrival(a) + a.order - (arrival(b) + b.order));
        const spin = key.length * 1.7;
        order.forEach((p, i) => {
          const r = SPACING * Math.sqrt(i + 0.5);
          const a = i * GOLDEN + spin;
          p.pos[stop] = [middle[0] + Math.cos(a) * r, middle[1] + Math.sin(a) * r];
        });
      }
      for (const p of people) {
        if (clusterAt(p, stop) === "gone") {
          /* the Head of Support drifts out past the top of the field */
          p.pos[stop] = [p.pos[0][0] + 0.18, p.pos[0][1] + 0.55];
          p.alpha[stop] = 0;
        }
      }
    }
  }

  /* each person's manager at each stop: their own lead if that lead is in the
   * same cluster, otherwise one of that cluster's leads */
  function managers() {
    const leadsIn = (stop, key) => people.filter((p) => p.lead && clusterAt(p, stop) === key);
    const own = (p) => {
      const mine = people.filter((q) => q.lead && q.team === p.team);
      return mine.length && !p.onboarding ? mine[p.id % mine.length] : null;
    };
    for (let stop = 0; stop < 3; stop++) {
      for (const p of people) {
        const key = clusterAt(p, stop);
        if (key === "gone" || p.lead) continue;
        const lead = own(p);
        if (lead && clusterAt(lead, stop) === key) {
          p.mgr[stop] = lead.id;
          continue;
        }
        const here = leadsIn(stop, key);
        const pool = here.length ? here : leadsIn(stop, "platform");
        p.mgr[stop] = pool.length ? pool[p.id % pool.length].id : -1;
      }
    }
  }

  function stats() {
    const total = people.length;
    const opened = people.filter((p) => p.ill.opened);
    const correct = opened.filter((p) => p.ill.correct);
    const wrong = opened.filter((p) => !p.ill.correct);
    const byKind = {};
    for (const p of wrong) byKind[p.ill.wrong] = (byKind[p.ill.wrong] || 0) + 1;
    const mgrs = people.filter((p) => p.lead);
    const byTheme = {};
    for (const p of people) (byTheme[p.team] ||= {})[p.ill.worry] = ((byTheme[p.team] || {})[p.ill.worry] || 0) + 1;
    const perTeam = {};
    for (const p of people) {
      const t = (perTeam[p.team] ||= { n: 0, opened: 0, wrong: 0 });
      t.n++;
      if (p.ill.opened) t.opened++;
      if (p.ill.opened && !p.ill.correct) t.wrong++;
    }
    return {
      total,
      opened: opened.length,
      correct: correct.length,
      wrong: wrong.length,
      byKind,
      managers: mgrs.length,
      managersNotReady: mgrs.filter((p) => !p.ill.ready).length,
      byTheme,
      perTeam
    };
  }

  const centreOf = (key) => centre(0, key) || centre(1, key);

  /* the world extent the camera should fit, and the vertical middle of the field */
  function extent() {
    return SX < 1 ? { w: 1.75, h: 2.25, cy: 0.07 * SY } : { w: 2.4, h: 1.85, cy: 0.07 };
  }

  function setPortrait(portrait) {
    const sx = portrait ? 0.65 : 1;
    if (sx === SX) return false;
    SX = sx;
    SY = portrait ? 1.2 : 1;
    layout();
    return true;
  }

  layout();
  managers();
  illustrate(people);

  return {
    people,
    leads: people.filter((p) => p.lead),
    clusterOf: clusterAt,
    evaluate,
    labelAlpha,
    centreOf,
    extent,
    setPortrait,
    stats,
    teamColour,
    themeColour,
    clusterKeys: CLUSTER_KEYS,
    rng
  };
}
