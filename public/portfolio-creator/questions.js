/* The questions on the portfolio creator, in order. Used by the form (form.js). The console's Responses view (repo wiskers-console, web/src/portfolio-questions.js) keeps a copy to label answers: copy this file there again if the questions change.
   Every question is optional. `id` is what is stored with the answer, so keep ids stable once people have answered. */
window.PC_SECTIONS = [
  {
    id: 'story', title: 'Your story', blurb: 'Start anywhere. Rough is fine; we tidy it up.',
    questions: [
      { id: 'intro', label: 'Who are you? Tell it like you would to someone you have just met.', help: 'A few sentences or a ramble, both work.', rows: 5, example: 'I am a nurse who learned to code on night shifts, and now I design apps for hospitals…' },
      { id: 'known_for', label: 'What are you known for, or what do people come to you for?', help: 'The thing friends or colleagues would say about you.', rows: 3 },
      { id: 'right_now', label: 'What are you up to right now?', help: 'A job, studying, building something, looking for something.', rows: 3 },
      { id: 'where', label: 'Where are you based?', help: 'City or country, and any other places that matter to you.', rows: 2 },
      { id: 'languages', label: 'What languages do you speak?', rows: 2 }
    ]
  },
  {
    id: 'work', title: 'Work', blurb: 'Skip this whole part if it does not fit you.',
    questions: [
      { id: 'role', label: 'What do you do now? Your role, where, and what you actually do day to day.', rows: 4 },
      { id: 'past_roles', label: 'Previous jobs or experience.', help: 'Just list them. Dates if you remember.', rows: 5 },
      { id: 'proud', label: 'Something you have done that you are proud of.', help: 'Numbers help: how many, how much, how fast.', rows: 4 },
      { id: 'projects', label: 'Things you have made or led.', help: 'Projects, products, events, shows, anything. Paste links if you have them.', rows: 5 },
      { id: 'skills', label: 'What are you good at?', help: 'Skills, tools, languages. Specific beats general.', rows: 3 },
      { id: 'vouch', label: 'What have people said about you?', help: 'A line from a client, boss, teacher or friend, and who said it.', rows: 3 },
      { id: 'recognition', label: 'Awards, press, talks, publications or certificates.', rows: 3 }
    ]
  },
  {
    id: 'study', title: 'Study', blurb: '',
    questions: [
      { id: 'education', label: 'Where did you study, what, and when?', rows: 4 },
      { id: 'learning', label: 'What are you learning, or want to learn next?', rows: 2 }
    ]
  },
  {
    id: 'life', title: 'Off duty', blurb: 'This is the fun part. Name actual things: titles, artists, teams, dishes.',
    questions: [
      { id: 'hobbies', label: 'What do you do when you are not working?', rows: 4 },
      { id: 'favourites', label: 'Your favourites: books, films, shows, music, games, food.', help: 'Real names please: "Shutter Island", not "thrillers".', rows: 5 },
      { id: 'creative', label: 'Do you make anything on the side?', help: 'Music, photography, writing, art, code, cooking. Where can people find it?', rows: 4 },
      { id: 'surprise', label: 'Something that surprises people about you.', rows: 2 },
      { id: 'cause', label: 'Anything you volunteer for or care about?', rows: 2 }
    ]
  },
  {
    id: 'links', title: 'Where to find you', blurb: '',
    questions: [
      { id: 'links', label: 'Your links.', help: 'LinkedIn, Instagram, a website, a shop, GitHub, anywhere you want people to go. Paste them in.', rows: 4 },
      { id: 'contact_ok', label: 'How should people contact you, and what are we allowed to show?', help: 'We will not show a phone number or an address unless you tell us to.', rows: 3 }
    ]
  },
  {
    id: 'page', title: 'The page itself', blurb: '',
    questions: [
      { id: 'leave_out', label: 'Anything you would like us to leave off?', help: 'An employer, your age, your surname, a past job.', rows: 2 },
      { id: 'extra', label: 'Anything else we should know?', help: 'Ideas, things you love on other people\'s pages, a mood. Or just say hi.', rows: 4 }
    ]
  }
];

window.PC_AUDIENCE = [
  ['employers', 'Employers or recruiters'],
  ['clients', 'Clients or customers'],
  ['friends', 'Friends and people I meet'],
  ['anyone', 'Anyone who finds it'],
  ['me', 'Just for me, for now']
];

window.PC_STYLES = [
  { id: 'poster', name: 'Poster', mood: 'Loud type, flat colour, confident.', href: 'https://bagel.wiskers.click/user/josh-poster/' },
  { id: 'collage', name: 'Collage', mood: 'Paper cut-outs, torn edges, zine energy.', href: 'https://bagel.wiskers.click/user/josh-collage/' },
  { id: 'editorial', name: 'Editorial', mood: 'Magazine calm. Serif type, lots of air.', href: 'https://bagel.wiskers.click/user/josh-editorial/' },
  { id: 'blueprint', name: 'Blueprint', mood: 'Technical, precise, a drawing board.', href: 'https://bagel.wiskers.click/user/josh-blueprint/' },
  { id: 'surprise', name: 'Surprise me', mood: 'We will pick what suits your answers.', href: '' }
];

window.PC_CONTACT_SHOW = [
  ['email', 'My email'],
  ['links', 'Only the links I gave'],
  ['none', 'Nothing, just my name']
];

/* The "make it richer" rounds shown after the first send. Same questions as PC_SECTIONS, regrouped so each round is 4 or 5 prompts.
   `ids` are question ids from PC_SECTIONS; nothing here changes what is stored. A round's id also names its step counter (r_<id>). */
window.PC_ROUNDS = [
  { id: 'story', title: 'Your story', blurb: 'Who you are, in your own words. Rough is fine; we tidy it up.', ids: ['intro', 'known_for', 'right_now', 'where', 'languages'] },
  { id: 'work', title: 'Your work and study', blurb: 'Skip anything that does not fit you.', ids: ['role', 'past_roles', 'skills', 'education', 'learning'] },
  { id: 'proof', title: 'Proof', blurb: 'What you have done, and what people say about it. Numbers help.', ids: ['proud', 'projects', 'vouch', 'recognition'] },
  { id: 'life', title: 'Off duty', blurb: 'This is the fun part. Name actual things: titles, artists, teams, dishes.', ids: ['hobbies', 'favourites', 'creative', 'surprise', 'cause'] },
  { id: 'links', title: 'Links, contact and the page', blurb: 'Where people can find you, and anything to leave off.', ids: ['links', 'contact_ok', 'leave_out', 'extra'] }
];
window.PC_CV_GAP = { id: 'cv_gaps', label: 'Is there anything your CV leaves out?', help: 'A side project, a gap, a job you left off, a reason you changed direction. Or skip.', rows: 4 };
window.PC_QUESTION = (id) => { for (const s of window.PC_SECTIONS) { const q = s.questions.find((x) => x.id === id); if (q) return q; } return null; };
