/**
 * The tool registry: the launcher menu is generated from this list.
 * `npm run new-tool <slug>` scaffolds tools/<slug>/ and appends an entry above the marker.
 */
export type ToolStatus = 'stable' | 'beta' | 'planned';

export interface Tool {
  /** Folder name under tools/ and URL segment. kebab-case. */
  slug: string;
  name: string;
  description: string;
  /** A single emoji keeps things dependency-free. */
  icon: string;
  tags: string[];
  status: ToolStatus;
  /** The slug of a tool that opens this one. The launcher then only lists it when somebody searches. */
  within?: string;
  /** Not offered any more: the launcher and the palette leave it out. Its page stays, for whoever has the address. */
  retired?: true;
}

export const tools: Tool[] = [
  {
    slug: 'pdf-viewer',
    name: 'PDF Viewer',
    description: 'Open PDFs offline, multi-select pages and view them in split panes.',
    icon: '📄',
    tags: ['pdf', 'documents', 'split', 'offline'],
    status: 'beta',
  },
  {
    slug: 'notes',
    name: "Notes",
    description: "A scratch buffer and named notes. Beside the PDF Viewer, it knows your page and runs viewer commands.",
    icon: '📝',
    tags: ['notes', 'text', 'scratch', 'pdf'],
    status: 'beta',
  },
  {
    slug: 'apps',
    name: "Apps",
    description: "Add web apps (PWAs) by address, open them here or beside a PDF, and export the list.",
    icon: '🧰',
    tags: [],
    status: 'beta',
  },
  {
    slug: 'lobby',
    name: 'Game Lobby',
    description: 'One room for every game. Everybody joins once with their phone, and the host picks what to play or puts it to a vote.',
    icon: '🛋️',
    tags: ['game', 'party', 'multiplayer', 'phone', 'host', 'room', 'tennis', 'kendo', 'bowling'],
    status: 'beta',
  },
  {
    slug: 'bare-hands',
    name: 'Bare Hands',
    description: 'All the camera games in one place. Turn the camera on once, then choose, play and change games with your hands, one or two of you.',
    icon: '🙌',
    tags: ['camera', 'body', 'hands', 'kinect', 'motion', 'game', 'party', 'hands-free', 'multiplayer'],
    status: 'beta',
  },
  {
    slug: 'return-machine',
    name: 'Return Machine',
    description: 'Return serves, or rally against a wall with a friend. Your phones are the rackets, or swipe on just one.',
    icon: '🎾',
    tags: ['tennis', 'game', 'phone', 'gyro'],
    status: 'beta',
  },
  {
    slug: 'kendo',
    name: 'Kendo',
    description: 'A sword duel for two on one screen, sparring, or quick cuts against the clock. Your phones are the swords, or swipe on just one.',
    icon: '⚔️',
    tags: ['kendo', 'sword', 'game', 'phone', 'gyro', 'reaction'],
    status: 'beta',
  },
  {
    slug: 'bowling',
    name: 'Bowling',
    description: 'Ten-pin bowling for up to eight, all at once or taking turns. Swing your phone like a ball, or flick one up the lane with a finger.',
    icon: '🎳',
    tags: ['bowling', 'game', 'phone', 'gyro', 'multiplayer', 'party'],
    status: 'beta',
  },
  {
    slug: 'mini-golf',
    name: 'Mini Golf',
    description: 'Nine holes for up to eight, taking turns or all at once. Your phone is the putter: point it, let it hang and swing, or pull back with a finger on just one. One or two can putt with bare hands in front of the camera.',
    icon: '⛳',
    tags: ['golf', 'camera', 'putting', 'game', 'phone', 'gyro', 'multiplayer', 'party', 'relaxing'],
    status: 'beta',
  },
  {
    slug: 'shuriken',
    name: 'Shuriken',
    description: 'Up to eight people throw stars at the same targets against the clock. Point your phone to aim and swipe up on it to throw, or tap the targets on just one.',
    icon: '🥷',
    tags: ['shuriken', 'ninja', 'targets', 'game', 'phone', 'gyro', 'multiplayer', 'party'],
    status: 'beta',
  },
  {
    slug: 'fishing',
    name: 'Fishing',
    description: 'One lake, one pier and up to eight rods. Cast by flicking your phone, wind the reel with your finger, and catch the most.',
    icon: '🎣',
    tags: ['fishing', 'game', 'phone', 'gyro', 'multiplayer', 'party', 'relaxing'],
    status: 'beta',
  },
  {
    slug: 'crossed-lines',
    name: 'Crossed Lines',
    description: 'Write it, draw it, guess it, pass it on, then see where it went wrong. For two to eight phones, or one that goes around.',
    icon: '✏️',
    tags: ['drawing', 'game', 'phone', 'multiplayer', 'party', 'words'],
    status: 'beta',
  },
  {
    slug: 'dojo',
    name: 'Dojo',
    description: 'Coding challenges that get harder, in a sealed box. Overlaps, retries and crashes, replayed step by step.',
    icon: '🥋',
    tags: ['practice', 'challenges', 'code', 'concurrency', 'distributed', 'learn', 'offline'],
    status: 'beta',
  },
  {
    slug: 'holdem',
    name: 'Texas Hold’em',
    description: 'Play-chip poker for up to eight. The table is on the big screen, and your cards are on your own phone.',
    icon: '♠️',
    tags: ['poker', 'cards', 'game', 'phone', 'multiplayer', 'party'],
    status: 'beta',
  },
  {
    slug: 'freecell',
    name: 'FreeCell together',
    description: 'Solve one FreeCell between you. The table is on the big screen and on everybody’s phone, and any of you can move a card.',
    icon: '🃏',
    tags: ['freecell', 'solitaire', 'cards', 'game', 'phone', 'multiplayer', 'co-op'],
    status: 'beta',
  },
  {
    slug: 'jigsaw',
    name: 'Jigsaw',
    description: 'One puzzle for up to eight, on the big screen and on everybody’s phone at once. You see who is moving which piece, as they move it.',
    icon: '🧩',
    tags: ['jigsaw', 'puzzle', 'game', 'phone', 'multiplayer', 'co-op', 'relaxing'],
    status: 'beta',
  },
  {
    slug: 'chess',
    name: 'Chess',
    description: 'Chess for two, and everybody else watches: the board is on the big screen and on every phone.',
    icon: '♞',
    tags: ['chess', 'board', 'game', 'phone', 'multiplayer', 'spectators', 'watch'],
    status: 'beta',
  },
  {
    slug: 'topping-out',
    name: 'Topping Out',
    description: 'A fast platform fighter for up to eight on a slab hanging from a crane. Use phones, a keyboard or gamepads, or knock a Sandbag about on your own.',
    icon: '🏗️',
    tags: ['fighter', 'platform', 'game', 'phone', 'keyboard', 'gamepad', 'multiplayer', 'practice', 'sandbag'],
    status: 'beta',
  },
  {
    slug: 'exit-pursued',
    name: 'Exit, Pursued',
    description: 'A fencing tug-of-war for two across a paper theatre: touch the other, then run for your exit. Use phones, a keyboard or gamepads, or rehearse with the understudy.',
    icon: '🤺',
    tags: ['fencing', 'sword', 'duel', 'game', 'phone', 'keyboard', 'gamepad', 'multiplayer', 'practice', 'theatre', 'bear'],
    status: 'beta',
  },
  {
    slug: 'paperweight',
    name: 'Paperweight',
    description: 'Draw a fighter who deserves a silly title, and send it into the ring. Whoever didn’t draw either one votes, and every vote is a punch. For three to eight phones.',
    icon: '🥊',
    tags: ['drawing', 'fight', 'vote', 'game', 'phone', 'multiplayer', 'party'],
    status: 'beta',
  },
  {
    slug: 'lamplighters',
    name: 'Lamplighters',
    description: 'A board game around the other games, for one to eight in the Game Lobby. Win matches in short rounds and light the most lamps before dawn.',
    icon: '🏮',
    tags: ['board', 'game', 'party', 'phone', 'multiplayer', 'dice', 'minigames', 'lobby'],
    status: 'beta',
  },
  {
    slug: 'six-ball-monty',
    name: '6 Ball Monty',
    description: 'A puzzle battle in a pool hall for up to eight. Drop balls three at a time, and six in a triangle, a line or a hexagon send eight-balls to somebody else. Use phones, a keyboard or gamepads, or play Monty.',
    icon: '🎱',
    tags: ['puzzle', 'balls', 'hexagon', 'battle', 'versus', 'game', 'phone', 'keyboard', 'gamepad', 'multiplayer', 'party'],
    status: 'beta',
  },
  {
    slug: 'windfall',
    name: 'Windfall',
    description: 'The wind throws fruit at your washing, and your hands cut it. Stand in front of the camera, one or two of you, or swipe with a finger.',
    icon: '🍎',
    tags: ['fruit', 'slice', 'camera', 'body', 'hands', 'kinect', 'game', 'swipe', 'party', 'multiplayer'],
    status: 'beta',
    within: 'bare-hands',
  },
  {
    slug: 'long-gone',
    name: 'Long Gone',
    description: 'Baseball in a cornfield, where a scarecrow pitches and crows field. Swing your bare hands in front of the camera, or your phone, for one or two.',
    icon: '⚾',
    tags: ['baseball', 'bat', 'home run', 'camera', 'body', 'hands', 'kinect', 'game', 'phone', 'gyro', 'swing', 'gamepad', 'party', 'multiplayer'],
    status: 'beta',
    within: 'bare-hands',
  },
  {
    slug: 'fetch',
    name: 'Fetch',
    description: 'Frisbee golf with a dog who runs after every disc. Close your bare hand on one in front of the camera, whip your arm and let go, or use a phone. For one or two.',
    icon: '🥏',
    tags: ['frisbee', 'disc golf', 'golf', 'dog', 'throw', 'grab', 'camera', 'body', 'hands', 'kinect', 'game', 'phone', 'gyro', 'swipe', 'gamepad', 'party', 'multiplayer'],
    status: 'beta',
    within: 'bare-hands',
    retired: true,
  },
  {
    slug: 'near-miss',
    name: 'Near Miss',
    description: 'A brutally hard climb up an unfinished tower, for one. Every trap is the same every time, and half a second after an accident you are back at the start of the floor.',
    icon: '⚠️',
    tags: ['platformer', 'rage', 'challenge', 'hard', 'speedrun', 'game', 'practice', 'topping out', 'keyboard', 'gamepad', 'touch', 'one phone'],
    status: 'beta',
  },
  {
    slug: 'meltdown',
    name: 'Meltdown',
    description: 'A snowman with no legs, an ice hammer and three mountains, from easy to cruel. Swing him up to where it is cold with your finger or by tilting your phone, or race up to eight friends in the Game Lobby.',
    icon: '⛄',
    tags: ['climbing', 'hammer', 'getting over it', 'physics', 'rage', 'challenge', 'hard', 'game', 'gyro', 'tilt', 'touch', 'mouse', 'one phone', 'race', 'multiplayer', 'party', 'gamepad'],
    status: 'beta',
  },
  {
    slug: 'smudge-match',
    name: 'Smudge Match',
    description: 'Everybody draws their fighter’s next three seconds at once, with one finger. Then all of it happens, as a comic. Two to four on one phone or tablet, up to eight with a TV, or alone.',
    icon: '💥',
    tags: ['party', 'couch', 'simultaneous', 'bluffing', 'fighter', 'fighting', 'smash', 'anime', 'comic', 'drawing', 'puzzle', 'single player', 'local multiplayer', 'touch', 'one phone', 'tablet', 'tv', 'multiplayer', 'game'],
    status: 'beta',
  },
  {
    slug: 'dead-letter',
    name: 'Dead Letter',
    description: 'A séance for three to eight phones. Everybody has a finger on the same planchette, and somebody is pushing it to the wrong letter. Or practise alone with computers.',
    icon: '💌',
    tags: ['séance', 'seance', 'spirit board', 'planchette', 'ghost', 'bluffing', 'traitor', 'hidden', 'words', 'vote', 'game', 'phone', 'touch', 'one phone', 'multiplayer', 'party', 'practice'],
    status: 'beta',
  },
  {
    slug: 'hold-everything',
    name: 'Hold Everything',
    description: 'One egg, one hot stove, and one line each, all drawn at once. What you draw together has to hold. Five minutes, up to four on one screen, up to eight with a TV, or alone.',
    icon: '🥚',
    tags: ['party', 'couch', 'co-op', 'coop', 'cooperative', 'collaborative', 'together', 'drawing', 'draw', 'physics', 'building', 'bridge', 'egg', 'five minutes', 'quick', 'single player', 'practice', 'touch', 'one phone', 'tablet', 'tv', 'multiplayer', 'game'],
    status: 'beta',
  },
  {
    slug: 'night-freight',
    name: 'Night Freight',
    description: 'A side-scrolling shooter with a small engine and a sky full of trouble. Collect parcels, and open them for cars that shoot, or deliver them. Alone, or up to four in the Game Lobby.',
    icon: '🚂',
    tags: ['shooter', 'shmup', 'space', 'side-scroller', 'arcade', 'co-op', 'train', 'boss', 'game', 'touch', 'keyboard', 'gamepad', 'mouse', 'one phone'],
    status: 'beta',
  },
  // @new-tool-marker (keep this line; scripts/new-tool.mjs inserts above it)
];

export function toolHref(slug: string, base = import.meta.env?.BASE_URL ?? '/'): string {
  return `${base}tools/${slug}/`;
}
