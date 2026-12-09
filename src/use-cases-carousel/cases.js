// The seven use cases on the home page carousel.
// device: what the wisker is shown on, 'phone' or 'desktop' (not everything we make is phone content).
// title: 1-2 words. desc: what it is and how it helps, in plain words. href: the wisker the tile plays.
// (The longer write-ups for each live on /use-cases/, in src/stack/stack-data.json.)
export const CASES = [
  {
    id: 'memos', device: 'phone', tone: 'blue', eyebrow: 'Internal comms', title: 'Memos',
    desc: 'Turn an internal update into a few short parts people tap through. You see who read what, and what stuck.',
    href: '/practice/memo-internal/',
  },
  {
    id: 'training', device: 'desktop', tone: 'coral', eyebrow: 'Staff training', title: 'Training',
    desc: 'Replace slides with hands-on practice. Staff try the real task, step by step, and you see who can do it.',
    href: '/practice/espresso/',
  },
  {
    id: 'research', device: 'desktop', tone: 'green', eyebrow: 'Market research', title: 'Research',
    desc: 'People answer by choosing and talking, not by filling in a form. You hear what they think, in their own words.',
    href: 'https://bagel.wiskers.click/x/upgrade-tray/',
  },
  {
    // Dogfood 1 (Square Lead Vibe), our own "find your lead moment" game, stands in until there is a call-specific demo.
    id: 'live-call', device: 'desktop', tone: 'blue', eyebrow: 'Live sales', title: 'Sales calls',
    desc: 'Send one link during a call. Your buyer explores on their own, and you see what they care about before the call ends.',
    href: '/leadgen/#v6-examples',
  },
  {
    id: 'pages', device: 'desktop', tone: 'coral', eyebrow: 'Conversion', title: 'Landing pages',
    desc: 'Rebuild a key page as an experience. Visitors pick their own route, and you learn which message works.',
    href: 'https://bagel.wiskers.click/lab/agent-build/',
  },
  {
    id: 'bagel', device: 'phone', tone: 'green', eyebrow: 'Our own app', title: 'Bagel',
    desc: 'News stories turned into short, swipe-through pieces. It shows our engine working at speed, and what readers find interesting.',
    href: '/bagel/MSP26NO03006/index.html',
  },
  {
    // The tile shows a QR sign next to the phone; it plays a different slice from Bagel's.
    id: 'events', device: 'phone', tone: 'blue', eyebrow: 'In person', title: 'Events',
    desc: 'Visitors scan a code at your stall and explore on their phone. You leave with real interest, not just a badge scan.',
    href: '/bagel/MSW26NO05002/index.html',
  },
];
