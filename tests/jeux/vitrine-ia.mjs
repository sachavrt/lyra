// Contenu de la vitrine (outils/vitrine.mjs) : les quatre projets de l'espace IA, le journal et les conversations.
// Tout est inventé pour la démonstration. Mêmes blocs que dans vitrine-notes.mjs.
//
// Une note de projet : { titre, auteur: 'moi' | 'claude', jours (âge en jours à la date de référence), blocs,
//   etiquettes?, favori?, vue? (false : pas encore ouverte), rapport? (true : compte-rendu, daté dans son titre) }.
// Le titre d'un compte-rendu est fabriqué par le générateur à partir de sa date (« Session report, December 14 »).

export const PROJETS = [
  {
    nom: 'Tidewatch',
    couleur: '#5ec8ff',
    statut: 'en-cours',
    resume: 'Offline tide tables for the coast path, in an app small enough to explain on one page.',
    liens: [
      { label: 'Tide station catalog (open data)', url: 'https://example.org/tides/stations' },
      { label: 'Design board', url: 'https://example.org/tidewatch/board' },
    ],
    notes: [
      {
        titre: 'Tidewatch: why build it', auteur: 'moi', jours: 71, favori: true, etiquettes: ['brief'],
        blocs: [
          'Twice last summer we reached the causeway and found it under water. The tide tables exist, but they are buried in websites that need a signal, and there is none on the coast path.',
          '## What done looks like',
          '- Pick a harbor once. Open the app: today’s curve, a dot for now, the next high and low.',
          '- Works with the phone in airplane mode, for the next ten years.',
          '- No account, no ads, nothing to configure.',
          'Background reading from my own notes: [[The tide is a very long wave]] and [[Project idea: a tide clock]]. The principle is [[Local-first software]].',
        ],
      },
      {
        titre: 'Stations to support first', auteur: 'moi', jours: 44, etiquettes: ['scope'],
        blocs: [
          'Only the places I actually walk. More can come later, and each one is just a row of numbers.',
          '[x] The causeway harbor', '[x] The estuary bridge', '[ ] The two island ferry ports', '[ ] The surf beach on the west side',
          'See [[Tidewatch: why build it]].',
        ],
      },
      {
        titre: 'Ideas for the tide curve', auteur: 'moi', jours: 20, etiquettes: ['design'],
        blocs: [
          'The curve is the whole interface, so it has to be readable in bright sun with wet hands.',
          '- A thick line, no grid, the hours along the bottom.',
          '- Shade the part of the day when the causeway is open.',
          '- The dot for "now" should breathe very slowly, like a buoy.',
          'Keep to [[One accent color]], and test it with [[The squint test]].',
        ],
      },
      {
        titre: 'Harmonic constituents, in plain words', auteur: 'claude', jours: 9, vue: true, etiquettes: ['explainer'],
        blocs: [
          'A tide looks complicated, but it is a sum of simple waves. Each one has a fixed period set by astronomy: the Moon passing overhead, the Sun, the Moon’s oval orbit, and so on. Each harbor answers each wave with its own height and delay.',
          '## What the app needs per station',
          '- For each constituent: an amplitude and a phase. About thirty-seven pairs of numbers cover a station well.',
          '- The mean sea level for that station.',
          '## What it computes',
          'For any minute of any day: add up the thirty-seven cosine waves. That is all. No network, no table to download, and it stays correct for decades.',
          'This is why [[Decision: compute tides on the device]] was possible. Background in your notes: [[The tide is a very long wave]].',
        ],
      },
      {
        titre: 'Decision: compute tides on the device', auteur: 'claude', jours: 12, vue: true, etiquettes: ['decision'],
        blocs: [
          '**Decided:** predictions are computed on the phone from harmonic constants. The app never downloads tide tables.',
          '## Why',
          '- The coast path has no signal, which is the whole reason for the project.',
          '- The constants for a station fit in a few hundred bytes and do not expire.',
          '- No server means nothing to pay for and nothing to shut down.',
          '## What it costs',
          'Predictions ignore weather. A strong onshore wind can add thirty centimeters. The app says so, once, on the first launch.',
          'See [[Harmonic constituents, in plain words]] and [[Tidewatch: why build it]].',
        ],
      },
      {
        titre: 'Decision: one screen, no accounts', auteur: 'claude', jours: 6, vue: true, etiquettes: ['decision'],
        blocs: [
          '**Decided:** the app has a single screen. The harbor is chosen by tapping its name. There is no sign-in, no sync and no settings page.',
          '## Why',
          'Every extra screen is one more thing to get wrong with cold fingers. The brief says it has to be explainable on one page: [[Tidewatch: why build it]].',
          '## Left out on purpose',
          '- Alerts. They need background permissions and a lot of trust.',
          '- A map of stations. A list of four names is faster.',
          'See [[Ideas for the tide curve]].',
        ],
      },
      {
        titre: 'Test plan: one published month per station', auteur: 'claude', jours: 4, vue: true, etiquettes: ['explainer'],
        blocs: [
          'The prediction code is checked against the official tables, not against itself.',
          '## How',
          '- For each station, one month of published high and low waters is stored with the tests.',
          '- The test computes the same month and compares times and heights.',
          '- A station passes within ten minutes and ten centimeters. Today all four are inside five.',
          '## Why a whole month',
          'A month covers a full cycle of spring and neap tides, which is where a wrong constant shows up. See [[Harmonic constituents, in plain words]] and [[Stations to support first]].',
        ],
      },
      {
        titre: 'Field test on the coast path', auteur: 'moi', jours: 2, etiquettes: ['checklist'],
        blocs: [
          'Saturday, low water just after noon. The only test that counts is standing at the causeway with the phone in airplane mode.',
          '[x] Charge the phone, then turn everything off', '[x] Print the official table as a backup', '[ ] Compare the dot with the water at the first marker post', '[ ] Note the time the causeway actually opens', '[ ] Bring a flask',
          'What I measured last week is in [[Stations to support first]]. The design question to settle on site: [[Ideas for the tide curve]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 13, vue: true, etiquettes: ['report'],
        blocs: [
          'First predictions for the two harbors, checked against a published week.',
          '## Done',
          '- Read the station catalog format and wrote a loader for the two harbors on the list.',
          '- First version of the prediction function, checked against one published week: mean error four centimeters.',
          '## Not done',
          '- Nothing is drawn yet. The output is a column of numbers.',
          '## Next',
          'Decide where the math lives: on the device, or precomputed tables. Recommendation written up in [[Decision: compute tides on the device]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 6, vue: true, etiquettes: ['report'],
        blocs: [
          'The tide curve is on screen, and the app is down to a single view.',
          '## Done',
          '- The curve is on screen: today, with a dot for now and labels for the next high and low water.',
          '- Predictions run in under two milliseconds for a full day, so the curve can be dragged smoothly.',
          '- Wrote [[Decision: one screen, no accounts]] after we talked through the navigation.',
          '## Not done',
          '- The shaded "causeway open" window. It needs the crossing height, which you wanted to measure yourself.',
          '## Next',
          'Add the two ferry ports from [[Stations to support first]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 1, vue: false, etiquettes: ['report'],
        blocs: [
          'All four stations are in, and the causeway window is drawn on the curve.',
          '## Done',
          '- Both ferry ports added. All four stations now agree with the published tables to within five centimeters over a test month.',
          '- The causeway window is shaded on the curve, using the crossing height you measured on Saturday.',
          '- Forty-one tests, all passing. The prediction code has no dependencies.',
          '## Not done',
          '- The slow "breathing" dot from [[Ideas for the tide curve]]. I left the animation for you to tune by eye.',
          '## Next',
          '- Try it on the path this weekend, in airplane mode.',
          '- Then decide whether the surf beach is worth a fifth station.',
        ],
      },
    ],
  },
  {
    nom: 'Marginalia',
    couleur: '#ab8aff',
    statut: 'en-cours',
    resume: 'A static site that turns my reading notes into a small public library.',
    liens: [{ label: 'Preview build', url: 'https://example.org/marginalia/preview' }],
    notes: [
      {
        titre: 'What Marginalia is for', auteur: 'moi', jours: 58, etiquettes: ['brief'],
        blocs: [
          'I have years of notes on books and nobody can read them but me. I want a quiet site: one page per book, the passages I copied, and how the books talk to each other.',
          'Not a blog. A shelf. It should feel like [[On keeping a commonplace book]], and it should still build in ten years: [[Plain text outlives everything]].',
        ],
      },
      {
        titre: 'Books to publish first', auteur: 'moi', jours: 30, etiquettes: ['scope'],
        blocs: [
          'Start with the ten that have the most links to other notes. A shelf with ten well-connected books is better than a hundred orphans.',
          '[x] Pick the ten', '[x] Clean up the quotes', '[ ] Write two lines of "why read this" for each', '[ ] Ask two friends to proofread',
          'See [[What Marginalia is for]].',
        ],
      },
      {
        titre: 'Typography for long reading', auteur: 'moi', jours: 17, favori: true, etiquettes: ['design'],
        blocs: [
          'The site is ninety percent text, so the text is the design.',
          '- One serif for reading, at a generous size.',
          '- Lines of about sixty-five characters.',
          '- Quotes set in from the margin, never in italics for a whole paragraph.',
          'From my design notes: [[Type has a voice]] and [[Margins, learned from books]].',
        ],
      },
      {
        titre: 'Backlinks: how they are computed', auteur: 'claude', jours: 10, vue: true, etiquettes: ['explainer'],
        blocs: [
          'Each book page ends with "Mentioned in": the other pages that link to it. The build does this in two passes.',
          '## Pass one',
          'Read every note and collect its outgoing links, written between double square brackets. Titles are compared without case or accents.',
          '## Pass two',
          'Invert the table. For each page, list the pages that point at it, sorted by title.',
          'A link to a book that is not published yet is shown as plain text, so the site never has a dead link. See [[Decision: Markdown in, HTML out, nothing else]].',
        ],
      },
      {
        titre: 'Decision: Markdown in, HTML out, nothing else', auteur: 'claude', jours: 24, vue: true, etiquettes: ['decision'],
        blocs: [
          '**Decided:** the generator is one script. It reads a folder of Markdown files and writes a folder of HTML files. No database, no framework, no client-side code.',
          '## Why',
          '- The source stays readable without the tool. That was the first line of [[What Marginalia is for]].',
          '- A full rebuild of two hundred pages takes under a second, so there is no need for caching.',
          '## What it costs',
          'No search box. The index page and the browser’s own find will have to do for now.',
        ],
      },
      {
        titre: 'Decision: no comments, a reply-by-email link', auteur: 'claude', jours: 8, vue: false, etiquettes: ['decision'],
        blocs: [
          '**Decided:** pages have no comment section. Each one ends with a "reply by email" link.',
          '## Why',
          '- Comments need accounts, moderation and a server. The site has none of those: [[Decision: Markdown in, HTML out, nothing else]].',
          '- A letter is a better format for talking about a book than a thread.',
          '## To revisit',
          'If more than a few replies a month arrive, add a hand-picked "letters" page.',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 10, vue: true, etiquettes: ['report'],
        blocs: [
          'The site builds from the notes folder, with working backlinks.',
          '## Done',
          '- The generator builds all ten books from [[Books to publish first]].',
          '- Backlinks work. The method is written up in [[Backlinks: how they are computed]].',
          '## Not done',
          '- The page template is still unstyled.',
          '## Next',
          'Apply [[Typography for long reading]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 3, vue: false, etiquettes: ['report'],
        blocs: [
          'The pages are styled, and there is an index sorted by how connected each book is.',
          '## Done',
          '- Page template styled from your typography note: one serif, sixty-six characters per line, quotes set in.',
          '- An index page that lists the books by how many others they are linked to.',
          '- Wrote [[Decision: no comments, a reply-by-email link]].',
          '## Not done',
          '- The "why read this" lines. Those are yours to write.',
          '## Next',
          'A print stylesheet, so that a page can be printed as a clean two-sided sheet.',
        ],
      },
    ],
  },
  {
    nom: 'Seedbank',
    couleur: '#56dfbc',
    statut: 'en-pause',
    resume: 'A sowing calendar for the balcony garden, driven by a single spreadsheet.',
    liens: [],
    notes: [
      {
        titre: 'Seedbank: the idea', auteur: 'moi', jours: 150, etiquettes: ['brief'],
        blocs: [
          'Every spring I sow everything on the same weekend and then wonder why the basil sulks. I want one page that says: this week, sow this, move that outside, harvest those.',
          'Input: a spreadsheet of what is in the seed box. Output: a calendar. See [[What grows on the windowsill]] and [[Tomatoes in August]].',
        ],
      },
      {
        titre: 'Data model: seeds, sowings, harvests', auteur: 'claude', jours: 96, vue: true, etiquettes: ['explainer'],
        blocs: [
          'Three small tables are enough.',
          '- **Seeds**: name, weeks from sowing to transplant, weeks to harvest, whether it tolerates frost.',
          '- **Sowings**: which seed, which date, which pot.',
          '- **Harvests**: which sowing, which date, a note.',
          'Everything on the calendar is computed from these and from the last frost date. See [[Decision: frost dates come from the user]].',
        ],
      },
      {
        titre: 'Decision: frost dates come from the user', auteur: 'claude', jours: 90, vue: true, etiquettes: ['decision'],
        blocs: [
          '**Decided:** the calendar asks once for the average last frost date and works from there. It does not fetch weather data.',
          '## Why',
          '- A balcony on the fourth floor, facing south, is its own climate. You know it better than any forecast.',
          '- It keeps the tool offline, like the rest of your projects.',
          'See [[Data model: seeds, sowings, harvests]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 48, vue: true, etiquettes: ['report'],
        blocs: [
          'The calendar covers the whole season. A good place to stop for the winter.',
          '## Done',
          '- The calendar is generated from the spreadsheet for the whole season.',
          '- Each week lists what to sow, transplant and harvest.',
          '## Not done',
          '- Succession sowing: the same salad every two weeks.',
          '## Next',
          'Nothing planned. The season is over. See [[Why it is paused]].',
        ],
      },
      {
        titre: 'Why it is paused', auteur: 'moi', jours: 45, etiquettes: ['status'],
        blocs: [
          'It is October. There is nothing left to sow, and the tool did its job for one season. I will pick it up again in February, when the seed catalogs arrive.',
          'Paused, not abandoned. See [[What grew this year]].',
        ],
      },
      {
        titre: 'What grew this year', auteur: 'moi', jours: 52, etiquettes: ['log'],
        blocs: [
          '- **Tomatoes**: eleven kilos from four plants. The calendar was right about waiting.',
          '- **Basil**: finally good, sown three weeks later than usual.',
          '- **Chillies**: started too late. Move them to January next year.',
          '- **Peas**: eaten by a pigeon, which the calendar cannot fix.',
          'See [[Seedbank: the idea]].',
        ],
      },
    ],
  },
  {
    nom: 'Postcard',
    couleur: '#ffba70',
    statut: 'termine',
    resume: 'Turns the photos and notes from a trip into postcards I can print at home.',
    liens: [],
    notes: [
      {
        titre: 'Postcard: the brief', auteur: 'moi', jours: 205, etiquettes: ['brief'],
        blocs: [
          'After a trip I have four hundred photos and nobody to show them to. I would rather send twelve postcards: one picture, three lines from my journal, a real stamp.',
          'It follows from [[Postcards to my future self]] and uses the notes from my [[Travel journal template]].',
        ],
      },
      {
        titre: 'Layout rules for a 10 × 15 card', auteur: 'claude', jours: 180, vue: true, etiquettes: ['explainer'],
        blocs: [
          'The front is the photo, full bleed, cropped to the card’s ratio around the point you choose.',
          '## The back',
          '- Left half: up to three lines of text, set large.',
          '- Right half: four address lines and a box for the stamp.',
          '- A thin vertical rule between the two, the way printed postcards have it.',
          'A safe margin of four millimeters all around, because home printers drift. See [[Decision: print at home first]].',
        ],
      },
      {
        titre: 'Decision: print at home first', auteur: 'claude', jours: 185, vue: true, etiquettes: ['decision'],
        blocs: [
          '**Decided:** the tool outputs a print-ready file for card stock on a home printer. No print service is wired in.',
          '## Why',
          '- Twelve cards do not justify an order, an account and a delivery.',
          '- The file is a standard format, so a print shop can take it later without any change.',
          'See [[Layout rules for a 10 × 15 card]].',
        ],
      },
      {
        rapport: true, auteur: 'claude', jours: 170, vue: true, etiquettes: ['report'],
        blocs: [
          'The tool is finished: a whole trip in, a print-ready sheet of postcards out.',
          '## Done',
          '- Front and back are generated for a whole trip from one folder of photos and one journal file.',
          '- Crop marks and the safe margin from [[Layout rules for a 10 × 15 card]].',
          '## Not done',
          '- Nothing. This is the version you asked for.',
          '## Next',
          'Print the first batch and see what the paper does to the colors.',
        ],
      },
      {
        titre: 'Cards sent so far', auteur: 'moi', jours: 120, etiquettes: ['log'],
        blocs: [
          '- Twelve from the islands trip. Two arrived after I did.',
          '- Eight from the mountain hut, drawn instead of photographed: [[Sketching instead of photographing]].',
          '- One to myself, as a test. It is on the fridge.',
          'People keep them, which nobody has ever done with a shared album.',
        ],
      },
      {
        titre: 'Lessons for the next small project', auteur: 'moi', jours: 110, etiquettes: ['retro'],
        blocs: [
          '- A project with a deadline (the trip) and an audience of twelve gets finished.',
          '- Writing the brief first saved a week: [[Postcard: the brief]].',
          '- Decisions written down the day they are made do not need to be argued again: [[Decision: print at home first]].',
          '- Done is a feature.',
        ],
      },
    ],
  },
]

// Journal : un jour = { jours (âge en jours), intention, moments[], retenir }. Le titre est la date du jour ;
// la note s'ouvre sur l'intention du jour, puis « Highlights » et « What stays with me ».
export const JOURNAL = [
  { jours: 0, intention: 'Take Tidewatch out to the coast path this weekend. Today: pack, and charge nothing.',
    moments: ['Read the latest session report over coffee. All four stations within five centimeters.', 'Fed the starter. It is on schedule for a Saturday loaf: [[Sourdough, day 12]].'],
    retenir: 'A tool is finished when I trust it enough to leave the signal behind. That was the whole point of [[Local-first software]].' },
  { jours: 1, intention: 'One hour at the piano before opening anything with a screen.',
    moments: ['Left hand alone for fifteen minutes. It is less embarrassing than last week: [[Left hand alone]].', 'Long walk at lunch with one question on a card: [[Walking meetings with myself]].'],
    retenir: 'The answer arrived on the way back, as usual.' },
  { jours: 2, intention: 'Finish the "why read this" lines for Marginalia.',
    moments: ['Wrote six of ten. Each one took longer than the note it describes.', 'Dinner: white beans and kale, from [[A soup for every season]].'],
    retenir: 'Two honest lines are harder than two pages. See [[Kill your darlings, gently]].' },
  { jours: 4, intention: 'Do less. It is Sunday.',
    moments: ['Market early, home with a vegetable I cannot name: [[Market list for Saturday]].', 'Listened to this week’s record all the way through, twice: [[One record a week]].'],
    retenir: 'Enough is a quantity you can only know from the inside: [[Enough]].' },
  { jours: 5, intention: 'Measure the causeway crossing height myself, at low water.',
    moments: ['Cold, clear, nobody there. Measured it three times and took the lowest. One box ticked in [[Stations to support first]].', 'Watched the tide come back in for an hour. It is faster than it looks: [[The tide is a very long wave]].'],
    retenir: 'Some numbers you have to go and get with wet feet.' },
  { jours: 7, intention: 'Reread the list of open questions and add one.',
    moments: ['Added: "Why does a tidy desk feel like a decision?" to [[Questions I can’t answer yet]].', 'Fell into an hour about octopus sleep: [[Why octopuses dream]].'],
    retenir: 'Curiosity is not a detour from the work. It is where the work comes from.' },
  { jours: 9, intention: 'Clear the desk before starting anything.',
    moments: ['Deleted forty aliases: [[Dotfiles spring cleaning]].', 'Evening: three against two, with a cup of tea as the metronome: [[Polyrhythm: three against two]].'],
    retenir: 'Entropy never sleeps, but it can be bargained with: [[Entropy, explained with a messy desk]].' },
  { jours: 12, intention: 'Write the first paragraph of the essay as a letter.',
    moments: ['It worked. Deleted the greeting afterward: [[Letters to no one]].', 'Rain all afternoon. Played the rain list: [[Songs that sound like rain]].'],
    retenir: 'Write for one person and everyone else can listen in.' },
  { jours: 15, intention: 'Plan the spring trip, or at least the first two nights.',
    moments: ['Ferry timetable checked: [[Next trip: the Hebrides]].', 'Repacked the one bag, just to see: [[Packing list, one bag]].'],
    retenir: 'Half the pleasure of a trip is the month before it.' },
]

// Conversations : fils personnels. Un message : [texte, minutes écoulées depuis le premier message du fil].
export const CONVERSATIONS = [
  { titre: 'Thinking out loud', jours: 2, messages: [
      ['What if the tide curve had no numbers at all on the first screen? Just the shape and the dot.', 0],
      ['Numbers on tap. The shape answers the only real question: is it coming in or going out.', 3],
      ['Same idea as the daylight clock. Show the state, hide the arithmetic.', 4],
      ['Note to self: write this up under Ideas before it evaporates.', 9],
      ['Also: the dot should breathe. Slowly. Like a buoy, not like a notification.', 31],
    ] },
  { titre: 'Late-night ideas', jours: 11, messages: [
      ['A radio station that only plays the sound of rain in different cities.', 0],
      ['A cookbook organized by how tired you are.', 2],
      ['A map of the neighborhood drawn only from memory, then compared with the real one.', 6],
      ['A bookshelf sorted by the color of the mood, not of the spine.', 14],
      ['Go to sleep.', 15],
    ] },
  { titre: 'Things overheard', jours: 26, messages: [
      ['On the tram: "I don’t want a better phone, I want a better Tuesday."', 0],
      ['At the market: "They are ugly, so you know they are good."', 1440],
      ['A child, to a pigeon: "You live here too?"', 4320],
      ['At the bakery, seven in the morning: "The usual, and whatever you are proud of today."', 7200],
    ] },
]
