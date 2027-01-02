// Everything the cast says. Edit the words here.
//
// House rules. A line takes the place of help text or a plain notice, and never
// adds a click. Facts stay plain: no joke carries the only copy of an error or a
// number. Nobody scolds. Ordinary completions pass without comment, so that a
// remark still means something happened.

import { num } from './say.mjs'

const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const few = (n) => words[n] ?? String(n)
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const Few = (n) => capital(few(n))
const plural = (n, word) => word + (n === 1 ? '' : 's')
const clip = (text, size = 64) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  return clean.length > size ? clean.slice(0, size - 1).trimEnd() + '…' : clean
}
const quoted = (title) => `“${clip(title).replace(/[.]$/, '')}”`
const list = (names) =>
  names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)

// ---------------------------------------------------------------------------
// At the council table. One exchange opens each turn. It prefers what happened
// last turn, and nothing repeats until everything has been heard.

// What happened in one turn, as the history has it.
export function turnOf(game, turn, name = (id) => id) {
  const was = game.history.filter((e) => e.turn === turn)
  const wins = was.filter((e) => e.kind === 'complete')
  const of = (kind) => was.find((e) => e.kind === kind)
  const back = wins.find((e) => e.errand === 'quiet')
  return {
    ended: !!of('turn'),
    wins: wins.length,
    // Chores come last, so a title worth telling comes first.
    titles: [...wins].sort((a, b) => (a.origin === 'errand') - (b.origin === 'errand')).map((e) => e.title),
    cities: [...new Set(wins.map((e) => e.project))].filter(Boolean).map(name),
    full: !!of('turn')?.full,
    wager: game.decree?.id === 'wager' && game.decree.turn === turn,
    errands: wins.filter((e) => e.origin === 'errand' && e.errand !== 'quiet').length,
    back: back && name(back.project),
    age: of('age')?.title.replace(/^The | began$/g, ''),
    wonder: of('build')?.title.split(' · ')[0],
    breakthrough: of('breakthrough')?.title,
    campaign: of('campaign')?.title,
    island: of('discovery')?.title.replace(/^(Discovered|Returned to) /, ''),
  }
}

const always = () => true
const mid = (place) => place.replace(/^The /, 'the ')
const scenes = [
  ['hello', (t) => t.first, () => [
    ['tolliver', 'There you are! Tolliver. Maps. I’ve told everyone you know exactly what you’re doing.'],
    ['ashlar', 'Ashlar. Walls. He says that about himself, too.'],
  ]],

  ['age-1', (t) => t.age, (t) => [
    ['hartley', `So begins the ${t.age}. I bought a new quill.`],
    ['tolliver', 'What was wrong with the old one?'],
    ['hartley', 'It was from the old age.'],
  ]],
  ['age-2', (t) => t.age, (t) => [
    ['maud', `I’ve lit the good lamps for the ${t.age}.`],
    ['dabney', 'What were the other ones?'],
    ['maud', 'Also the good lamps.'],
  ]],
  ['age-3', (t) => t.age, (t) => [
    ['dabney', `Who decided this is the ${t.age}?`],
    ['hartley', 'I did.'],
    ['dabney', 'Is there a form for that?'],
  ]],
  ['wonder-1', (t) => t.wonder, (t) => [
    ['ashlar', `The ${t.wonder} is up. Nobody clap. It’s still settling.`],
    ['dabney', 'I clapped. Sorry.'],
  ]],
  ['wonder-2', (t) => t.wonder, (t) => [
    ['tolliver', `Is the ${t.wonder} meant to lean?`],
    ['ashlar', 'It isn’t leaning.'],
    ['tolliver', 'Oh. I’m leaning.'],
  ]],
  ['wonder-3', (t) => t.wonder, (t) => [
    ['maud', `I can see the ${t.wonder} from my window.`],
    ['ashlar', 'That’s what it’s for.'],
    ['maud', 'I can see it from my bed.'],
  ]],
  ['breakthrough-1', (t) => t.breakthrough, (t) => [
    ['hartley', `${t.breakthrough} is in the ledger. I’ve underlined the interesting bit.`],
    ['tolliver', 'Which bit is that?'],
    ['hartley', 'The bit nobody expects at dinner.'],
  ]],
  ['breakthrough-2', (t) => t.breakthrough, (t) => [
    ['ashlar', `We’ve learned ${t.breakthrough}. I suppose everyone wants a new drawer for it.`],
    ['dabney', 'Already labeled one. Under B.'],
  ]],
  ['campaign', (t) => t.campaign, (t) => [
    ['hartley', `${quoted(t.campaign)} is finished. I gave it a whole chapter.`],
    ['wren', 'What’s the short version?'],
    ['hartley', 'It’s finished.'],
  ]],
  ['back-1', (t) => t.back, (t) => [
    ['maud', `${t.back} is lit again. I’ve aired the rooms.`],
    ['dabney', 'Did they say where they’d been?'],
    ['maud', 'We don’t ask. We put the kettle on.'],
  ]],
  ['back-2', (t) => t.back, (t) => [
    ['dabney', `The mist’s gone from ${t.back}! How did you do it?`],
    ['maud', 'Somebody came back and did one small thing.'],
    ['dabney', 'That’s all it takes?'],
    ['maud', 'It’s all it ever takes.'],
  ]],
  ['back-3', (t) => t.back, (t) => [
    ['wren', `${t.back} is back on my route.`],
    ['maud', 'You never took it off.'],
    ['wren', 'I flew over. In case.'],
  ]],
  ['wager-won', (t) => t.wager && t.full, () => [
    ['tolliver', 'Sixty gold. A fox pays his debts.'],
    ['maud', 'You’re smiling.'],
    ['tolliver', 'I had a hundred with Dabney that they’d do it.'],
  ]],
  ['wager-lost', (t) => t.wager && t.ended && !t.full, () => [
    ['tolliver', 'So I keep the medals.'],
    ['ashlar', 'You look disappointed.'],
    ['tolliver', 'They clash with the cape.'],
  ]],
  ['landfall-1', (t) => t.island, (t) => [
    ['tolliver', `${t.island}. Exactly where I drew it.`],
    ['dabney', 'You drew it this morning.'],
    ['tolliver', 'Exactly.'],
  ]],
  ['landfall-2', (t) => t.island, (t) => [
    ['wren', `You took a boat to ${mid(t.island)}?`],
    ['tolliver', 'The journey is the best part.'],
    ['wren', 'I flew. Nice beach.'],
  ]],
  ['landfall-3', (t) => t.island, (t) => [
    ['dabney', `We brought back treasure from ${mid(t.island)}, and some sand.`],
    ['tolliver', 'How much sand?'],
    ['dabney', 'It’s mostly sand.'],
  ]],
  ['full-1', (t) => t.full, () => [
    ['tolliver', 'Three planned, three finished. Who bet on two?'],
    ['ashlar', 'You did.'],
    ['tolliver', 'I’ve never been so happy to be wrong.'],
  ]],
  ['full-2', (t) => t.full, () => [
    ['maud', 'The whole plan! Did they rest?'],
    ['dabney', 'They’re already looking at the next one.'],
    ['maud', 'The list will keep. It’s what lists do.'],
  ]],
  ['full-3', (t) => t.full, () => [
    ['hartley', 'All three, done! I may use an exclamation mark.'],
    ['wren', 'You just did.'],
  ]],
  ['errands-1', (t) => t.errands >= 3, (t) => [
    ['dabney', `${Few(t.errands)} errands off my quay! I can see the floor!`],
    ['wren', 'It’s stone.'],
    ['dabney', 'It’s lovely stone.'],
  ]],
  ['errands-2', (t) => t.errands >= 2, () => [
    ['dabney', 'I’ve filed the empty space.'],
    ['ashlar', 'It’s empty.'],
    ['dabney', 'Under E.'],
  ]],
  ['busy', (t) => t.wins >= 8, (t) => [
    ['hartley', `${Few(t.wins)} things finished in one turn. I’m out of ink.`],
    ['dabney', 'There’s ink in the hold. Try under I.'],
  ]],
  ['quiet-1', (t) => t.ended && !t.wins, () => [
    ['maud', 'A quiet turn. How nice.'],
    ['tolliver', 'I redrew a hill.'],
    ['maud', 'How is it?'],
    ['tolliver', 'Hillier.'],
  ]],
  ['quiet-2', (t) => t.ended && !t.wins, () => [
    ['dabney', 'Nothing came in, so I polished the bell.'],
    ['wren', 'I heard.'],
  ]],
  ['quiet-3', (t) => t.ended && !t.wins, () => [
    ['hartley', 'I have nothing to write down.'],
    ['maud', 'Write that the tea was good.'],
    ['hartley', 'Was it?'],
    ['maud', 'It was very good.'],
  ]],

  ['name', always, () => [
    ['hartley', 'For the record, your name?'],
    ['wren', 'Wren.'],
    ['hartley', 'You’re a falcon.'],
    ['wren', 'It’s a family name.'],
  ]],
  ['oranges', always, () => [
    ['maud', 'Have you eaten?'],
    ['dabney', 'I had a crate of oranges.'],
    ['maud', 'That was cargo.'],
    ['dabney', 'It was breakfast.'],
  ]],
  ['road', always, () => [
    ['ashlar', 'You’ve drawn a road through my wall.'],
    ['tolliver', 'It’s a suggestion.'],
    ['ashlar', 'It’s a wall.'],
  ]],
  ['odds', always, () => [
    ['tolliver', 'Two to one they start with something small.'],
    ['maud', 'Small counts.'],
    ['tolliver', 'That’s why I bet on it.'],
  ]],
  ['coast', always, () => [
    ['tolliver', 'It’s three days to the coast.'],
    ['wren', 'I went this morning.'],
    ['tolliver', 'How was it?'],
    ['wren', 'Still there.'],
  ]],
  ['tower', always, () => [
    ['hartley', 'How would you describe your tower?'],
    ['ashlar', 'Forty feet.'],
    ['hartley', 'I’ve put “soaring”.'],
  ]],
  ['dragon', always, () => [
    ['maud', 'There’s a dragon on this map.'],
    ['tolliver', 'That’s where I ran out of map.'],
    ['maud', 'It’s a good dragon.'],
    ['tolliver', 'Thank you.'],
  ]],
  ['forms', always, () => [
    ['dabney', 'Sign here. And here. And here.'],
    ['wren', 'It’s one letter.'],
    ['dabney', 'And here.'],
  ]],
  ['ladder', always, () => [
    ['ashlar', 'Who moved my ladder?'],
    ['dabney', 'It’s filed under L.'],
  ]],
  ['onions', always, () => [
    ['maud', 'You’ve written that I wept.'],
    ['hartley', 'You did weep.'],
    ['maud', 'I was slicing onions.'],
    ['hartley', 'For the lamps?'],
  ]],
  ['long', always, () => [
    ['wren', 'How long will it take?'],
    ['ashlar', 'Three tasks.'],
    ['wren', 'How long is that?'],
    ['ashlar', 'Ask the one reading this.'],
  ]],
  ['alone', always, () => [
    ['hartley', 'Page nine says you charted the coast “single-handed”.'],
    ['tolliver', 'Who wrote that?'],
    ['hartley', 'You did. In my book.'],
  ]],
].map(([id, when, lines]) => ({ id, when, lines }))

// Choose this turn's exchange and keep it, so it stays put when the page is
// drawn again. The save remembers what has been heard.
export function stage(game, name) {
  if (game.talk?.turn === game.turn) return false
  const heard = game.talk?.heard || []
  const t = { ...turnOf(game, game.turn - 1, name), first: !heard.length }
  const ready = scenes.filter((s) => s.when(t))
  const next =
    ready.find((s) => !heard.includes(s.id)) || ready.sort((a, b) => heard.indexOf(a.id) - heard.indexOf(b.id))[0]
  game.talk = {
    turn: game.turn,
    lines: next.lines(t),
    heard: [...heard.filter((id) => id !== next.id), next.id],
  }
  return true
}

// Keep only what a scene could have written.
export function tidyTalk(talk) {
  if (!talk || typeof talk !== 'object') return undefined
  const line = (l) => Array.isArray(l) && l.length === 2 && Object.hasOwn(pokes, l[0]) && typeof l[1] === 'string'
  const ids = new Set(scenes.map((s) => s.id))
  const heard = Array.isArray(talk.heard) ? [...new Set(talk.heard)].filter((id) => ids.has(id)) : []
  const sound = Number.isInteger(talk.turn) && Array.isArray(talk.lines) && talk.lines.length && talk.lines.every(line)
  return { ...(sound ? { turn: talk.turn, lines: talk.lines } : {}), heard }
}

// ---------------------------------------------------------------------------
// Each advisor argues for their own decree, with the reason in front of them.

export const counsels = {
  lamps: (n) => `${n === 1 ? '1 city has' : n + ' cities have'} gone quiet. One commit brings a city back. The kettle’s on.`,
  harbor: (n) =>
    n === 1
      ? '1 errand is sitting on my quay. I’ve given it a name.'
      : `${n} errands are sitting on my quay. I’ve started giving them names.`,
  roads: (n) => `${n === 1 ? '1 ready task' : n + ' ready tasks'} would unblock other work. I’d go now.`,
  tour: (busiest) =>
    busiest
      ? `Most of your recent work went to ${busiest}. The other cities have asked me to mention it.`
      : 'A little work everywhere. It makes for better reading.',
  focus: () => 'Pick one city and finish something. Then finish the thing next to it.',
  wager: () => 'Three orders and no more. I’ll hold the medals. I’m good at that part.',
  bulwark: (n) =>
    `${n === 1 ? '1 wall is' : n + ' walls are'} taking hits. Patch them first and the mortar pays extra.`,
  gates: () => 'Open the harbor. A release, a post or a kind reply brings travelers.',
  court: () => 'Merged work is waiting on your desk. Slow the dispatches and give three a proper look.',
}

// ---------------------------------------------------------------------------
// When something happens on the map. Whoever's job it is brings the news.

const remarks = {
  lifted: ['maud', [
    'There you are. I kept a lamp in the window.',
    'Welcome back. Nobody moved your things.',
    'You go on in. I’ll do the shutters.',
  ]],
  landmark: ['ashlar', [
    'It’ll stand.',
    'Level on every side. I checked twice.',
    'Don’t lean on it yet.',
  ]],
  full: ['tolliver', [
    'Three for three! I’m going to need a bigger map.',
    'All of it? I’d only drawn as far as two.',
    'That’s the plan, done. Go and look at a tree.',
  ]],
  landfall: ['dabney', [
    'Land! Everybody act like we meant it.',
    'Anchor’s down. I love saying that.',
    'Mind the rope. Mind the other rope.',
  ]],
  returned: ['wren', [
    'Back already. It’s on your desk.',
    'Delivered. I didn’t read it. I skimmed it.',
    'There was a headwind, if anyone asks.',
  ]],
  rest: ['maud', [
    'Look at something far away for a minute, dear.',
    'Stand up. Shake your wings out.',
  ]],
  ground: ['ashlar', [
    'Good ground. I’d have picked it myself.',
    'Mind the string. The string is important.',
  ]],
  'errand:loose': ['dabney', ['Crates gone! You could dance on that quay.', 'I do love an empty shelf.']],
  'errand:unsent': ['dabney', ['Letters away! Some of those were going yellow.', 'Posted. I even found a stamp.']],
  'errand:beacon': ['dabney', ['Now if the tide takes one, there’s another. I’ll sleep tonight.']],
  'errand:idle': ['dabney', ['Scaffolding’s down. Ashlar has already asked for the planks.', 'So that’s what was behind there!']],
  'errand:behind': ['dabney', ['All caught up. It was mostly weather.']],
  'errand:cve': ['ashlar', ['Breach sealed. Solid stone again.', 'Wall’s patched. Tell the raiders to try next winter.']],
  'errand:secret': ['ashlar', ['Gate’s bolted and the locks are changed. Good.', 'Treasury’s shut tight again.']],
  'errand:ci': ['dabney', ['Bridge is back up! Caravans are moving.', 'Green lights down the whole pier.']],
  'errand:cran': ['dabney', ['Quarantine flag’s down. Harbor inspectors are smiling.', 'Clean bill of health from the port.']],
  'errand:conflicts': ['ashlar', ['Two roads, one tidy junction. It’ll hold.']],
  'errand:prs': ['wren', ['Gate’s clear. The caravans send their thanks.']],
  'errand:issues': ['wren', ['Word sent back. People remember a prompt reply.']],
  'errand:detritus': ['dabney', ['Quay’s swept! Found a pencil I lost in spring.', 'Not a loose crate in sight.']],
  'errand:stashes': ['dabney', ['Cellar’s cleared. Mostly old rope, as I suspected.']],
  'errand:resupply': ['dabney', ['Fresh cargo aboard. Both ports are reading the same chart again.']],
  'errand:review_duty': ['wren', ['Review delivered. Allies remember a quick wing.']],
  'errand:assigned_duty': ['wren', ['That ticket’s answered. The allied hall sends thanks.']],
  'errand:own_pr_stale': ['wren', ['Reply sent back down the wire.']],
  'errand:envoy_reply': ['wren', ['Answer laid before the foreign court. Polite and prompt.']],
  charter: ['hartley', ['From quiet study to chartered stone. I’ve started a fresh page.']],
  treaty: ['wren', ['Treaty ratified! I brought back a seal for the sea chart.']],
  keystone: ['ashlar', ['Fix the keystone and every arch downstream holds steady.']],
  renown: ['hartley', ['Word of your harbor has traveled. I’ve inked a fresh margin.', 'Visitors at the gate! I’ll fetch the good ledger.']],
  dispatch: ['wren', ['Dispatched to the wider world. Let’s see who writes back.', 'Posted and flying.']],
  siege: ['ashlar', ['A city’s under siege. Give me mortar and a patch.']],
  breakthrough: ['hartley', [
    'A breakthrough! I’ve saved the good vellum for this.',
    'Worth telling someone over tea. I’ve put the sources in the back.',
  ]],
  spark: ['tolliver', [
    'That lit a spark! Cut a third right off the road.',
    'Look at that—real work moving the whole study along.',
  ]],
  quizRight: ['hartley', [
    'You were paying attention! I’ll credit the study.',
    'Correct. I knew somebody read my footnotes.',
  ]],
  'decree:lamps': ['maud', ['Good. I’ll trim the wicks.', 'Take a coat. Mist gets in everywhere.']],
  'decree:harbor': ['dabney', ['Right! Brooms out!', 'Clear the quay! Not you. You’re helping.']],
  'decree:roads': ['wren', ['Good. Point me at the first one.', 'I’m already packed.']],
  'decree:tour': ['hartley', ['A tour! I shall need a taller carriage.', 'Every city gets a verse. I’ve warned them.']],
  'decree:focus': ['ashlar', ['One thing, done properly. I could get used to you.', 'Pick a wall. Finish it.']],
  'decree:wager': ['tolliver', ['Sixty says you can’t. I’d love to be wrong.', 'You’re on. No typos. Typos are mine.']],
  'decree:bulwark': ['ashlar', ['Good. Shields up, trowels out.', 'Patch the weak stones first. Everything else waits.']],
  'decree:gates': ['wren', ['Gates wide! I’ll carry word down the coast.', 'Share what you built. Travelers love a lighthouse.']],
  'decree:court': ['wren', ['Court is in session. Three proper verdicts, fewer new fires.', 'Give three a fair hearing. The rest can wait.']],
  'calling:shipyard': ['dabney', ['A shipyard! I’ll need more rope. And a bell.', 'Another hull down the slip. I wave at every one.']],
  'calling:workshop': ['tolliver', ['They keep adding streets. I’ve started drawing in pencil.', 'A new wing since Tuesday. I’d only just inked the old one.']],
  'calling:forge': ['ashlar', ['They mend things here. Properly. I approve.', 'Bring it in broken. It goes out square.']],
  'calling:bastion': ['maud', ['Every gate checked, every night. I sleep very well here.', 'They tried the lock twice before they let me in. Good.']],
  'calling:library': ['hartley', ['A whole city that writes things down. I may move here.', 'They lent me a book. I have corrected only the margins.']],
  'calling:academy': ['wren', ['I brought them an answer. They asked how I knew.', 'They measured my wingspan. Twice, to be sure.']],
}
export const occasions = Object.keys(remarks)
// What a city's panel says about its calling: who speaks, and the line.
export const callingLine = (id) => {
  const [who, lines] = remarks['calling:' + id]
  return [who, lines[0]]
}

// ---------------------------------------------------------------------------
// First meetings with newly revealed parts of Meridian. Each line stays true
// whether a player earned the trigger naturally or jumped straight in via a
// link or keyboard shortcut.

export const introductions = {
  projects: [
    'tolliver',
    'The rest of your realm is on the chart now. Open Projects to see every city, its backlog, and what needs a hand.',
  ],
  sessions: [
    'wren',
    'Sessions is open now. Hand a task to a coding agent, and whatever comes back waits on your review desk.',
  ],
  wonders: [
    'ashlar',
    'Wonders are open now. Bring the gold to break ground on the map, and three finished tasks will raise one.',
  ],
  tasks: [
    'dabney',
    'The full task ledger is open in Tasks. Filter across every project by what’s ready, due, or unblocking other work.',
  ],
  breakthroughs: [
    'hartley',
    'The Hall of Breakthroughs is open. Choose a story from the history of science—your working days carry it forward.',
  ],
  explore: [
    'dabney',
    'Explore opens the Veiled Sea. Every finished task carries your ship another league across the mist toward new shores.',
  ],
  chronicle: [
    'hartley',
    'I’ve opened the Chronicle. Every finished task, day’s entry, and merged pull request stays written down here.',
  ],
  routes: [
    'wren',
    'Routes is open on the map. Use it to trace prerequisites and supply lines between your cities.',
  ],
  knowledge: [
    'maud',
    'The Athenaeum is open in Knowledge—a quiet place for writing, reading, and notes beside your cities.',
  ],
}

// Lines take turns. A character who has just spoken up unasked keeps quiet for
// a while, however much is going on.
export function createVoices({ now = Date.now, rest = 10 * 60000 } = {}) {
  const spoke = new Map()
  const turns = new Map()
  return {
    remark(key, { seed = 0, asked = false } = {}) {
      const [who, lines] = remarks[key] || []
      if (!who || (!asked && now() - (spoke.get(who) ?? -Infinity) < rest)) return null
      const n = turns.get(key) ?? seed
      turns.set(key, n + 1)
      spoke.set(who, now())
      return { who, line: lines[n % lines.length] }
    },
  }
}

// ---------------------------------------------------------------------------
// The fox on the turn panel. Ask him, and he says what he would do next.

const piece = (at, name, city) => {
  const own = name.replace(/^The /, '')
  if (at === 1) return `One task in ${city} pitches the first camp. I’ll bring a pot.`
  if (at === 3) return `One more task makes ${city} a village.`
  if (at === 6) return `One more task in ${city} lays out the village green.`
  if (at === 9) return `One more task in ${city} launches the ${own.toLowerCase()}.`
  if (at === 12) return `One more task makes ${city} a market town.`
  if (at === 18) return `One more task in ${city} opens the ${own}.`
  if (at === 24) return `One more task in ${city} finishes the ${own}.`
  return `One more task in ${city} and there’s a festival. I’m wearing the good cape.`
}

// `f` holds what is true right now. The most useful thing comes first.
export function hints(f) {
  const said = []
  const add = (text, act, label, id = '') => said.push({ text, act, label, id })
  if (f.back)
    add(
      f.back === 1
        ? 'Wren left something on your desk. It wants a proper look.'
        : `Wren left ${few(f.back)} things on your desk. Start at the top.`,
      'desk',
      'Review',
    )
  if (f.siege)
    add(
      f.siege.stuck
        ? `${f.siege.city} is under siege and nobody has shipped a fix. Post a lookout, or find a way around it.`
        : `${f.siege.city} is under siege. Ashlar’s already at the wall with mortar.`,
      'task',
      'Defend ' + f.siege.city,
      f.siege.id,
    )
  if (f.age) add(`That’s everything the ${f.age} asks for. I’d like to be awake for this one.`, 'build', 'Begin it')
  if (f.done === 3) add('Three for three. Put your feet up before somebody finds a fourth.', 'review', 'Close the day')
  if (f.wonder)
    add(`You can afford the ${f.wonder.name}. Ashlar’s standing on the spot, not asking.`, 'site', 'Choose ground', f.wonder.id)
  if (f.near) add(piece(f.near.at, f.near.name, f.near.city), 'city', 'Go to ' + f.near.city, f.near.id)
  if (f.sea && f.sea.missing <= 2)
    add(`${Few(f.sea.missing)} ${plural(f.sea.missing, 'league')} to landfall. I can smell it. That may be Dabney.`, 'explore', 'Look')
  if (f.mist) add(`One small thing in ${f.mist.city} lifts the mist. Maud’s left a lamp on.`, 'city', 'Go to ' + f.mist.city, f.mist.id)
  if (f.campaign)
    add(
      `${quoted(f.campaign.title)} is ${few(f.campaign.left)} ${plural(f.campaign.left, 'step')} from the end. I’ve inked the last one in.`,
      'campaign',
      'See the road',
      f.campaign.id,
    )
  if (f.next?.unlocks)
    add(`${quoted(f.next.title)} first. It opens ${few(f.next.unlocks)} more.`, 'task', 'Open it', f.next.id)
  else if (f.next) add(`${quoted(f.next.title)} is next. I’ve cleared a space for it on the map.`, 'task', 'Open it', f.next.id)
  else if (!f.planned) add('Pick one thing. Small is fine. I got an observatory out of a typo once.', 'pick', 'Choose a task')
  if (!said.length) add('Nothing’s on fire. It’s unsettling.', '', '')
  return said
}

export const foxIdle = [
  'If you’re stuck, do the smallest one. I won’t tell Ashlar.',
  'That’s the map. That’s my ear. That’s the map again.',
  'I know a lovely little beach.',
  'Yes, still me. I live here.',
]
// Three good ideas are plenty. After that he is only a fox being prodded.
export function askFox(n, f) {
  const ideas = hints(f).slice(0, 3)
  const round = ideas.length + 1
  return ideas[n % round] || { text: foxIdle[Math.floor(n / round) % foxIdle.length], act: '', label: '', id: '' }
}

const greeting = (hour) =>
  hour < 4 ? 'Still up?' : hour < 12 ? 'Morning!' : hour < 18 ? 'Afternoon!' : 'Evening!'

// On a morning with nothing to report, he says hello from the map.
export function hello(hour, f) {
  const [idea] = hints(f)
  return { ...idea, text: `${greeting(hour)} ${idea.text}` }
}

// Otherwise he opens the morning report, with the city in the picture. `built`
// is the milestone it passed, by the number of tasks that takes.
const raising = {
  1: (city) => `${city} has a camp. Two tents and a kettle, which is how they all start.`,
  3: (city) => `${city} is a village now. It has a path. I’ve drawn it twice.`,
  6: (city) => `${city} has a village green. I’ve marked the best spot for a nap.`,
  9: (city) => `There’s new traffic in ${city}. I waved at all of it.`,
  12: (city) => `${city} built a market while you were out. I’ve already bought a hat.`,
  18: (city) => `${city} put up a whole new quarter. I’ve run out of that color ink.`,
  24: (city) => `${city} has a tower. I went up for the view and stayed for the soup.`,
}
export function dawn({ hour, away = false, city = '', built = 0, more = 0, gold = true }) {
  const hi = away ? 'There you are!' : greeting(hour)
  if (!city && !gold) return `${hi} No caravans overnight, but there’s word from the review desk.`
  if (!city) return `${hi} The caravans came in overnight. I counted them twice, for the practice.`
  if (built >= 36) return `${hi} ${city} is hanging lanterns. I’m wearing the good cape.`
  if (raising[built]) return `${hi} ${raising[built](city)}`
  return more === 1
    ? `${hi} There’s one more roof in ${city}. I’ve inked it in.`
    : `${hi} ${Few(more)} more things went up in ${city}. The map needed a bigger sheet.`
}

// Hartley, at the end of the day.
export function dusk({ closed, wins, cities, full }) {
  if (closed) return 'The day is closed. The ink isn’t, if you’ve thought of something.'
  if (!wins) return 'Nothing finished, and nothing caught fire. I’ve written worse days.'
  if (full) return 'Three planned and three finished. I’ve written it down before the fox can improve it.'
  if (wins === 1) return 'One thing, properly finished. I’ve given it the whole page.'
  return `${Few(wins)} tasks, ${cities === 1 ? 'one city' : few(cities) + ' cities'} and a fox in a new hat. I’ve written it down.`
}

// Dabney, on the morning plan.
export const labels = (n) =>
  `${n === 1 ? 'One more' : Few(n) + ' more'} could go to your agents. I’ve written the ${n === 1 ? 'label' : 'labels'}. Nothing sails until you’ve read ${n === 1 ? 'it' : 'them'}.`

export function askAtSea(n, { target, missing, price, gold, lap }) {
  const { hint, id } = target || {}
  const lines = target
    ? [
        {
          text: `${Few(missing)} ${plural(missing, 'league')} to go. ${lap > 1 ? 'Finish something in a city you haven’t touched today, and I’ll call it wind.' : 'Finish something, and I’ll call it wind.'}`,
        },
        gold >= price
          ? { text: `Or charter the rest for ${num(price)} gold. I know a captain. It’s Dabney.`, act: 'island', label: 'Charter', id }
          : { text: `That’s ${hint.toLowerCase()} ahead. I’ve drawn a question mark, but a confident one.` },
        { text: 'I know a lovely little beach.' },
        { text: 'If I’m quiet, I’m navigating. Or asleep.' },
      ]
    : [
        { text: 'That’s all of it. Shall we lose it and find it again?' },
        { text: 'I know a lovely little beach. I know all of them now.' },
      ]
  return { act: '', label: '', id: '', ...lines[n % lines.length] }
}

// ---------------------------------------------------------------------------
// Prod anyone long enough.

export const pokes = {
  tolliver: foxIdle,
  maud: [
    'Yes, dear?',
    'I was resting my eyes. It takes a while. There’s a lot of them.',
    'It’s the middle of the night. It’s always the middle of the night.',
    'That’s four times you’ve pressed me. Have you eaten?',
    'Hoot. There. Is that what you wanted?',
  ],
  dabney: [
    'Harbormaster! How can I help?',
    'For returns, you want the other window.',
    'This is the other window.',
    'I’m going to need you to take a number.',
    'One more and I’ll have to file you. Under Y.',
  ],
  ashlar: [
    'What.',
    'I’m measuring.',
    'Now I have to measure again.',
    'Forty-one. Forty-tw— no.',
    'You’ve got good hands. Go and use them on something.',
  ],
  wren: [
    'Letter?',
    'No letter. All right.',
    'Somewhere, something is late.',
    'I’ve been to the coast and back since you started this.',
    'It’s a family name.',
  ],
  hartley: [
    'Speak! The quill is wet.',
    'And how are you spelling that?',
    'Chapter nine. The poking.',
    'I’ve described you as “persistent”. Fondly.',
    'This page is now mostly about you.',
  ],
}

// ---------------------------------------------------------------------------
// Pages that belong to someone open in their voice, with the same facts.

export const pages = {
  build: (courses) =>
    `Bring me the gold and I’ll break the ground. Finish ${courses} tasks, in any city, and I’ll raise the rest. The bonus starts when it opens. Each one costs more than the last.`,
  routes: () =>
    'Each route starts at a prerequisite and ends at the task waiting for it. Pick either end, and I’ll show you what it needs.',
  needs: (n) =>
    n
      ? 'These want a lamp or a steady hand. Do the work in Git, and I’ll see it on my next round. Then you get paid.'
      : 'Every lamp is lit. There’s nothing for me to do. It’s wonderful.',
  roadmap: (n, all) =>
    `${n} of ${all} mapped ${plural(all, 'project')} ${n === 1 ? 'has' : 'have'} a compelling roadmap. ${n >= all ? 'I read them twice, for pleasure.' : 'A good story says where it’s going. Open one to see what’s missing, and give your verdict.'}`,
  chronicle: (n) =>
    n
      ? `${Few(n)} finished ${plural(n, 'task')}, all written down. I’ve only embellished the weather.`
      : 'A blank page! Finish something. Anything. The quill is wet.',
  desk: (judged) => (judged ? 'That’s everything I carried in, and you’ve judged all of it.' : 'Nothing to judge yet. When work comes back, I’ll set it down right here.'),
  deskDone: () => 'Three verdicts make a full day at the desk. Stay as long as you like. Whatever’s left settles overnight.',
  dispatch: 'The boats are loaded. Change what you like, then send it all at once.',
  frontier: 'I’ve already sharpened the pencil.',
  athenaeum: (n) =>
    n
      ? 'Quiet rooms for thinking, writing, and drafts. Check items off in your notes and the lamps brighten on my next round.'
      : 'Point a vault at The Athenaeum in your portfolio file, or keep personal studies here beside your cities.',
  foreign: (n) =>
    n
      ? 'Ports beyond your own walls. Your embassies grow when upstream patches land, and court only calls when someone replies.'
      : 'No foreign ports yet. External clones and watchports gather here off your home maps.',
  leagues: (n) =>
    n
      ? 'Linked cities travel better together. Open any league to see its shared queue and cross-repo blockers.'
      : 'Group related repositories and studies into a league to keep one joint backlog.',
  breakthroughs: (done, activeName) =>
    activeName
      ? `Working through ${activeName}. Real working days and verdicts that hold up carry it home—no shortcut gold required.`
      : done
        ? `${Few(done)} ${plural(done, 'breakthrough')} in the hall already. Pick the next one whenever you’re ready.`
        : 'Six true stories from the history of science, open from the start. Pick one to pursue; your working days carry it forward.',
}

const storyNotes = {
  paper: ['hartley', 'Fabriano’s gelatin sizing kept iron-gall ink from feathering through the page. I owe my entire livelihood to those mills.'],
  printing: ['hartley', 'Korea cast movable metal type in 1377, nearly eight decades before Mainz. Good ideas rarely wait for one workshop.'],
  'mechanical-clock': ['dabney', 'Su Song’s tower kept time with thirty-six water buckets and an iron chain. Still more punctual than the morning ferry.'],
  distillation: ['maud', 'Al-Razi distilled clear lamp naphtha in Baghdad centuries before our harbor lit a wick. Keep the glass cool and the flame steady.'],
  'glass-lenses': ['tolliver', 'Ibn al-Haytham proved light enters the eye rather than shooting out of it. Explains why squinting at my charts never fixed a coastline.'],
  'blast-furnace': ['ashlar', 'Han ironmasters poured molten cast iron a thousand years before Europe caught up, and Darby’s coke held taller burdens. Good masonry needs honest fuel.'],
  'argand-lamp': ['maud', 'Air inside the wick as well as out—ten candles of clean light from one lamp, and every lighthouse keeper slept easier.'],
  'submarine-telegraph': ['wren', 'Gutta-percha kept copper dry under the Atlantic. Fastest mail I’ve ever raced, and I didn’t even get my feathers wet.'],
}
const ageNotes = {
  founding: ['ashlar', 'Before anyone called it chemistry, miners, smelters and soapmakers worked out the heat by hand.'],
  golden: ['hartley', 'Every workshop borrowed from the last—from Luoyang and Baghdad to Venice and Shropshire.'],
  lanterns: ['maud', 'Balances, chimneys and scrubbers: the age that learned to measure what it burned.'],
  sails: ['dabney', 'Cables under water, steel in converters, color from coal tar—the harbor changed overnight.'],
  stars: ['tolliver', 'Empty spaces on Mendeleev’s table, waiting for elements nobody had met yet. My favorite kind of map.'],
  legends: ['wren', 'Cleanrooms, membranes and sunlight on silicon—small rooms reshaping the whole globe.'],
}
export function breakthroughAside(entry) {
  if (!entry) return ['hartley', 'Every story here earned its place on the shelf.']
  if (storyNotes[entry.id]) return storyNotes[entry.id]
  if (entry.isPack) return ['hartley', `From ${entry.packTitle || 'your story pack'}. Kept right here on your own shelf.`]
  return ageNotes[entry.ageId] || ['hartley', 'A true story, with both the triumph and the bill it came with.']
}

// ---------------------------------------------------------------------------
// Hartley will write the turn's entry, if you let him. He makes nothing up
// except the bells, the gulls and the kettle.

export function entry(date, turn, n = 0) {
  const { titles, cities, back, full, wonder, island } = turn
  const [season, year] = date.split(', ')
  const when = `In the ${season.toLowerCase()} of ${year}`
  const place = cities.length > 3 ? few(cities.length) + ' cities' : list(cities)
  const told = []
  if (wonder)
    told.push(`${when}, the ${wonder} opened its doors. The badger said it would stand. It is the kindest thing she has ever said.`)
  if (back) told.push(`${when}, ${back} came out of the mist. The owl says it was only onions.`)
  if (full)
    told.push(`${when}, three orders were given and three were finished. The fox has asked for a recount.`)
  if (island)
    told.push(`${when}, the ship reached ${mid(island)}. The fox says he meant to. The otter has asked me to write “eventually”.`)
  if (titles.length > 1) {
    told.push(`${when}, ${few(titles.length)} works were finished in ${place}. Bells were rung. It was one bell, but it was rung with feeling.`)
    told.push(`Let it be written that ${place} gained ${quoted(titles[0])} and ${few(titles.length - 1)} more besides, and that the gulls, who approve of nothing, said nothing.`)
  } else if (titles.length) {
    told.push(`${when}, one thing was finished in ${place}, and it was ${quoted(titles[0])}. Great cities have been built on less. This one was.`)
    told.push(`Let it be written that ${quoted(titles[0])} was finished in ${place}, and that the badger was seen to nod.`)
  } else {
    told.push(`A quiet turn. Nothing was finished, and the kettle performed admirably.`)
    told.push(`${when}, the realm rested. The owl approved. The falcon did not, but she sat down for a moment, and I have written down the time.`)
  }
  return told[n % told.length]
}

// ---------------------------------------------------------------------------
// In the square. Say something to one resident and another may answer.

const trades = {
  shipyard: ['There’s a launch at noon.', 'There’s always a launch at noon.'],
  workshop: ['What are they building in there?', 'They said we’ll know when it’s done.'],
  forge: ['I had my kettle mended here.', 'I know. You’ve told the whole street.'],
  bastion: ['Halt! Who goes there?', 'Me. It was me yesterday, too.'],
  library: ['Shh.', 'We’re outdoors.'],
  academy: ['I have a theory about the fountain.', 'Does it need more coins again?'],
}
export function chatter(n, person, { goods, latest, next, left, city, calling }) {
  if (person.walking && person.destination === 'home')
    return ['Last one home trims the lamps.', 'Then why are we walking so slowly?']
  if (person.walking && person.friend != null && person.destination === 'fountain')
    return ['We’ve got one coin between us.', 'We’ll have to agree on a wish.']
  if (person.action === 'lantern' && n % 2)
    return ['I can see my lamp in the water.', 'That one’s mine. Yours is the wobbly one.']
  if (person.action === 'sit' && person.destination === 'bench')
    return ['I’ve been saving you a seat.', 'I thought that was your lunch.']
  // People at work shout about it half the time.
  const shout = {
    hammer: ['Mind the hammer!', 'Mind the thumb.'],
    carry: goods && [goods + ' for the market!', 'Careful. That’s the good one.'],
    sell: ['Fresh from the morning market!', 'You said that yesterday.'],
  }[person.action]
  if (shout && n % 2 === 0) return shout
  const talk = [
    ['The badger measured my front door.', 'She does that when she likes you.'],
    trades[calling],
    latest && [`Have you heard? ${quoted(latest)} is finished.`, 'So that’s what the cheering was.'],
    ['The owl knew my name.', 'She knows everyone’s name. It’s the windows.'],
    ['The stag read me my own story.', 'Were you taller in it?'],
    next && [`${Few(left)} more, and we get this: ${next}.`, 'I’ve already told my mother.'],
    ['The otter inspected my boat.', 'You haven’t got a boat.'],
    ['I saw the falcon sitting down.', 'You did not.'],
    ['The fox put my street on the map.', 'Is it the right way round?'],
    [`I’ve lived in ${city} all my life.`, 'It’s only been here since the camp.'],
  ].filter(Boolean)
  return talk[n % talk.length]
}

export const townMist = 'Mind the step. The mist’s in, but I’ve kept a lamp going.'
export const raised = (name, title) => `${name}. It went up when you finished ${quoted(title)}.`

const cargo = {
  'Star charts': 'Star charts. Tolliver says they’re upside down. They’re stars.',
  'Blown glass': 'Blown glass. I’ve asked everyone to breathe quietly.',
  Instruments: 'Instruments. One of them is ticking, and nobody will say which.',
  'Sealed letters': 'Sealed letters. I never read them. The warm ones are love letters.',
  Saplings: 'Saplings. One of them is already taller than me.',
  'Printing blocks': 'Printing blocks. Every letter but Q. We’re looking into it.',
  Silk: 'Silk. I’ve washed my paws. Twice.',
  Sailcloth: 'Sailcloth. We may have used some. There was weather.',
  'Brass scales': 'Brass scales. They weigh exactly what they say.',
  Miniatures: 'Miniatures. I’ve put the smallest ones somewhere very safe.',
  Indigo: 'Indigo. It doesn’t come off. Look at my paws.',
  Spices: 'Spices. The whole hold is sneezing.',
  Porcelain: 'Porcelain. Nobody run.',
  Tea: 'Tea. It’s a little short. It was a long crossing.',
  Wool: 'Wool. It was a very warm crossing.',
  Saffron: 'Saffron. That little box is worth more than the boat.',
  Honey: 'Honey. Don’t lean on the crates.',
}
export const cargoLine = (good) => cargo[good] || `${good}. It’s all on the form.`

// ---------------------------------------------------------------------------
// Ashore, and at an unveiling.

export const shores = [
  'I didn’t leave the map behind. I placed it.',
  'It hums! I’ve written that on the map. “It hums.”',
  'I told you I knew a lovely little beach.',
  'I can’t feel my tail. Worth it.',
  'One of those lanterns is ours. There’s something in my eye. It’s a petal.',
  'It’s a dry heat.',
  'That’s the edge of the paper. I’ll need more paper.',
]

const unveilings = [
  ['tolliver', 'You finished some tasks and bought me an observatory. I’ll never get used to this.'],
  ['dabney', 'Somewhere to put everything! I’ve already put something in it.'],
  ['maud', 'I can see every lamp from up here.'],
]
export const unveiling = (type, rank) =>
  rank > 1 ? ['ashlar', 'Higher. On the same footings. This is why we dig deep footings.'] : unveilings[type]

// ---------------------------------------------------------------------------
// Council cameos & playful micro-interactions inside a city square.

export function streetAdvisor(who, reason, city) {
  const lines = {
    tolliver: {
      focus: `I’ll keep watch over ${city} while you focus. No peeking at the other maps.`,
      survey: `Good turf here. Finish one task and I’ll pitch the first tent myself.`,
      planned: `${city} is on your turn plan. I’ve brought my better compass.`,
      visit: `Just checking whether my map matches the actual cobbles. Close enough.`,
    },
    maud: {
      mist: `The mist drifted into ${city}, dear, so I trimmed the seawall lamps for you.`,
      visit: `Every window here is warm. Take a breath while you’re in town.`,
    },
    dabney: {
      errands: `There’s real harbor business on ${city}’s quay—tap the glowing crates or mailbags.`,
      visit: `Manifests balanced, bollards dry, and only one missing crate of oranges.`,
    },
    ashlar: {
      building: `Mind the scaffolding. Every task you finish raises another course of stone.`,
      camp: `Solid ground for a camp. Bring two more tasks and I’ll lay a real village green.`,
      visit: `Still plumb. Still level. I checked twice.`,
    },
    wren: {
      returned: `Your agent sent word back to ${city}. Tap the sealed satchel on the quay to review it.`,
      working: `An envoy is out working for ${city}. I’m watching the horizon for their return.`,
      visit: `Flew in from the coast. Good updraft off this harbor.`,
    },
    hartley: {
      pennant: `I’m polishing the chapter on ${city}’s finished campaign. The pennant suits the skyline.`,
      visit: `Taking notes for the Chronicle. The light on the water today is positively heroic.`,
    },
  }
  return lines[who]?.[reason] || lines[who]?.visit || `Fine day in ${city}.`
}

export const fountainWishes = [
  'A silver splash—and a quiet wish for clean merges and green tests.',
  'The coin glints on the bottom. Somebody wished for fewer meetings.',
  'Ripples across the compass rose. May your next branch merge on the first try.',
  'The water chimes softly. Tolliver definitely fished one out yesterday.',
  'A bright ripple! One small finished thing beats a grand unfinished plan.',
]

export const toyLines = {
  cat: [
    'Mrrrp… The harbor cat stretches a paw toward the sun.',
    'A warm rumble rises from the basket. You have been formally approved.',
    'Slow amber blink. Even the council respects the harbor cat’s schedule.',
  ],
  bell: [
    'The bronze harbor bell rings clear across the bay—the doves take flight!',
    'Clang! Half the square glances toward the quay to see what sailed in.',
  ],
  campfire: [
    'You nudge the logs. Golden sparks spiral up into the clearing sky.',
    'The frontier campfire crackles warmly. One more task will bring the first cottages.',
  ],
  stakes: [
    'Surveyor twine marks out the future town. Finish one task here to pitch camp.',
  ],
  musician: [
    'A cheerful 6/8 jig ripples across the cobbles.',
    'The lute player winks and bends the melody toward the harbor breeze.',
  ],
  airship: [
    'A bright brass whistle answers from overhead!',
    'The sky-crew dips their pennant in salute.',
  ],
  trees: [
    'A warm gust shakes down a flurry of scented petals.',
    'Blossom leaves rustle above the terracotta urns.',
  ],
  sundial: [
    'The brass gnomon casts true local sun across the stone dial.',
    'A soft chime marks the passing hour—time well spent.',
  ],
  gazebo: [
    'Steam rises from fresh porcelain cups beneath the pavilion eaves.',
    'The lantern-lit gazebo hums with quiet conversation.',
  ],
}

// ---------------------------------------------------------------------------
// The opening. Hartley tells it the way it should have happened. Everyone else
// was there, and each does the job they do in the game: Tolliver draws the map,
// Maud keeps a lamp lit for every city, and Ashlar builds when you finish things.
//
// Each line is [when it starts, when it ends, who, words], in seconds from the top
// of its scene. The rising scene keeps time with the anthem. The names are roles
// from prologue-cast.mjs, where one person can have several paintings.

export const prologue = {
  motto: 'Put your to-do list on the map.',
  begin: 'Begin',
  quiet: 'Begin without sound',
  loading: 'Sharpening the quill…',
  sweep: 'Sweep the mist away',
  lift: 'Lift it for me',
  rather: 'Just show me the map',
  open: 'An empty spot',

  // When each line starts and ends, in seconds. Every one has been recorded, and
  // the words here must match the recording. See VOICES.md before changing them.
  chart: [
    [0.9, 4, 'hartley', 'In the beginning, there was darkness.'],
    [4.15, 6.5, 'maud', 'Only until I got here, dear.'],
    [6.7, 9.4, 'hartley', 'And the world was without form.'],
    [9.5, 11.8, 'scribe', 'I’m drawing as fast as I can.'],
    [12.1, 16.7, 'herald', 'Mountains rose. Rivers found their way to the sea.'],
    [16.85, 18.4, 'tolliver', 'You’re welcome.'],
  ],
  ideas: (n) => [
    [0.4, 6.1, 'hartley', 'Then came the ideas. Bold ones. Some of them at one in the morning.'],
    [
      6.2,
      9.7,
      'scribe',
      n > 23
        ? 'Dozens of them. I’ve run out of coastline.'
        : n > 12
          ? 'More than a dozen. I’ve run out of coastline.'
          : n > 6
            ? `${Few(n)} of them. I’ve run out of coastline.`
            : n > 1
              ? `${Few(n)} of them. I gave each one a view.`
              : n
                ? 'Just the one. I gave it the good ink.'
                : 'Nobody’s sent me any yet, so I’ve guessed.',
    ],
    [10.35, 13.3, 'maud', n === 1 ? 'I’ve lit a lamp for it.' : 'I’ve lit a lamp for every one of them.'],
    [13.45, 15.8, 'ashlar', 'Right. Where do I start building?'],
  ],
  // For a player who hasn’t brought any projects yet.
  guesses: ['The Novel', 'The App', 'The Garden', 'The Shed', 'Learn Cello', 'The Big Email'],
  warning: 'HERE BE DEADLINES',
  mist: [
    [0.5, 5.9, 'rue', 'And then, as it must to every great work, came Tuesday.'],
    [6.05, 9.55, 'maud', 'It’s only mist, dear. The lamps are still lit.'],
    [9.75, 12.4, 'offer', 'Here. Take mine, and have a look.'],
  ],
  rise: [
    [0.3, 3.7, 'calm', 'There. It was underneath the whole time.'],
    [3.95, 7.1, 'mason', 'You finish things. I build things.'],
    [7.8, 9.35, 'tolliver', 'That’s a tent.'],
    [9.4, 10.85, 'mason', 'That’s a start.'],
    [11.3, 15.3, 'hartley', 'The tent became a village. The village got ideas.'],
    [15.85, 17.3, 'ashlar', 'It will stand.'],
    [19.7, 21.45, 'tolliver', 'Who ordered a castle?'],
    [21.5, 23.5, 'mason', 'Nobody. It adds up.'],
    [23.95, 28.75, 'herald', 'City after city, each raised by something somebody finished!'],
    [28.85, 33.05, 'hartley', 'Wonders! And not one of them has ever caught fire.'],
    [33.2, 35.1, 'burnt', 'Once.'],
    [35.4, 39.2, 'herald', 'And, at last, a golden age!'],
  ],
  // One shrug, for the grass.
  yours: (grown) => [
    [0.3, 2.6, 'tolliver', 'That’s the brochure.'],
    [5, 6.5, 'tolliver', 'This is yours.'],
    grown ? [6.65, 8.5, 'tolliver', 'You’ve been busy.'] : [6.75, 8.75, 'shrug', 'It’s mostly grass.'],
  ],
  choose: (grown) => (grown ? 'Where to next?' : 'Good grass, though. Where shall we start?'),
  chosen: ['Good spot.', 'I’d have picked that one.', 'Lovely view. Mind the goose.'],
  // Ashlar has been waiting since the ideas came to be told where. Your first
  // finished task there really does put up a tent.
  builder: (built) => (built ? 'Finish one thing. I’ll bring the ladder.' : 'Finish one thing. I’ll bring the tent.'),
}

// What the fox says once the prologue hands the map over. It must be true.
export function firstStep(city, next) {
  if (!city) return { text: 'Have a look around. Pick any city and finish one small thing there. That’s the whole game.', act: 'pick', label: 'Choose a task', id: '' }
  const prize = city.built ? 'It’s coming along nicely, that one.' : 'Finish it and you’ll get a tent. I’m told people like the tent.'
  return next
    ? { text: `${city.name} it is. ${quoted(next.title)} is ready. ${prize}`, act: 'task', label: 'Open it', id: next.id }
    : { text: `${city.name} it is. Nothing’s written down there yet. Give it one small thing to finish.`, act: 'new', label: 'New task', id: city.id }
}
