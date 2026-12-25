# ECLIPSE: The Long Noon

A third-person fantasy action RPG that runs in a browser. This repository holds a playable first chapter, set in the Shattered Kingdom.

A hundred and forty years ago the city of Vael Astren began to fall, and somebody stopped the instant. The Regent still holds that noon in place, and pays for it with hours taken from other people. A cartographer, a gatewarden and a retired choirmistress walk in under the eclipse to find out what it costs to let go.

## Play it

```
npm install
npm run build      # writes dist/eclipse.html, one self-contained file
npm run dev        # the same, served at http://localhost:5173
```

Open `dist/eclipse.html` in a current desktop browser with WebGL 2. Nothing is downloaded at run time. Progress is kept in the browser's local storage.

### As a Mac app

```
mac/build.sh       # writes dist/Eclipse.app; needs macOS 14 or later and the Xcode command line tools
```

A small Swift window runs the bundled game in WebKit, on Metal, with no browser and no network. Saves belong to the app. `Eclipse.app/Contents/MacOS/Eclipse --probe <prefix>` runs a self-test on a throwaway profile. The app is signed for local use only, not notarised.

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move, look | WASD, mouse | sticks |
| Light, heavy | left, right button | X, Y |
| Dodge, sprint | Space, Shift | A, LT |
| Block | Q | LB |
| Command menu (time nearly stops) | Tab | RB |
| Abilities | 1 to 6 | RT, D-pad left and right, or the command menu |
| Switch character | C or Z, F1 to F3 | D-pad up |
| Lock on, cycle | T | press right stick |
| Zenith | R | press left stick |
| Tincture | H | D-pad down |
| Interact | E | B |
| Ask a companion to hold a spot | G | B on a floor plate |
| Map, menu | M, Esc | Back, Start |

Touch controls appear on touch screens. Difficulty, graphics quality (Low, Medium, High, Ultra), camera and volume are under Menu, System.

## What is in the chapter

- One connected region: the seven areas of the fallen city, the Whispering Woods, the Ashen Highlands, a sanctuary, a cave, and a hidden dungeon reached by going back with a new tool
- Eleven people with routines across four bells of the day. They greet, gossip, object to a drawn sword, hide or stand guard when a fight comes near, remember what you did, and charge friends less
- Fourteen species that graze, stalk, flee, fight and sleep. Over-hunting empties a place for a while. Three are legendary and have to be tracked
- Fifteen side stories: contracts, errands, investigations, character stories and some that nobody marks for you
- A codex of more than sixty written pages in eight categories, some of which contradict each other
- Small events in the open: a splinter of the city coming down, a traveller in trouble, wick hares passing
- Three playable characters with their own weapon, resource, combos, abilities and skill tree, switchable at any time
- Real-time combat with a slowed command menu, stagger, elemental weakness, perfect dodge, parry and interrupts
- Companions driven by an editable, ordered list of gambits (condition, action)
- Six regular enemy types, one mini-boss, a cave boss, and a three-phase boss
- Three main puzzles (mirrors, rotating conduits, hidden order) and a timed one in the dungeon. A companion is needed for two of them
- Levels, skill points, and five equipment slots per character. Each hero has five weapon models, one per tier, and some pieces give a bonus worn together
- Gathering, a workbench, a forge with upgrades, a still, a hide-frame and a shop
- Story scenes with choices, two endings, saves at any time and at Meridians
- An original score and sound effects, synthesised in the browser, that follow the state of the fight

## What is not

- Regions two to five (Emerald Expanse, Sunken Archive, Obsidian Cathedral, Astral Wastes) are concepts only. Nothing of them is built.
- There is no recorded voice acting. Characters make short synthesised vocal sounds. To add recordings, serve a folder of `<scene>_<nn>.mp3` files and open the game with `?voice=<folder>`. Browser speech can be switched on in System.
- Automated tests ran in Chromium with software rendering only. Other browsers are untested, apart from WebKit through the Mac app's self-test. Frame rate on integrated graphics is unmeasured: Low draws roughly 1.4 to 2.4 million triangles a frame depending on the area. The game lowers its own resolution when frames are slow.
- Gamepad and touch were tested with simulated input, not real devices.
- Nobody has yet listened to the audio mix or tuned the combat by hand. Balance rests on simulated fights.
- Characters use an adapted library of stock motion with procedural layers for cloth, hair, gaze, breathing and faces. It is not motion capture. Quartermaster Pell and Marshal Vane share a body and face, as do Wenna and Lissa, and Tam and Idris. There is no jump.
- The world loads whole. Enemies stream in and out by distance, but the land does not.

## How it is built

TypeScript and Three.js, bundled by esbuild.

| Folder | Holds |
|---|---|
| `src/sim` | Combat, gambits, progression and puzzles. No rendering, so it runs under Node |
| `src/data` | Items, abilities, enemies, skill trees, story text |
| `src/world` | Layout, collision, and the procedural land and architecture |
| `src/render` | Characters, creatures, materials, effects, sky and the painterly post process |
| `src/game` | The loop that ties these together, plus camera, input and cutscene direction |
| `src/ui`, `src/audio` | Interface; score, ambience, effects and voices |
| `tools` | Build, tests, headless driver, and the character pipeline |

The simulation emits events, and `Game.on` turns them into animation, effects, sound and interface. Adding an item, enemy or ability starts in `src/data/defs.ts`.

## Tests

```
npm run typecheck
npm test                      # combat, progression, saves, puzzles, collision, wildlife, villagers, quests
npm run test:e2e              # plays the chapter in a headless browser, about five minutes
npm run test:e2e -- boss      # one leg
```

The end-to-end run starts each leg from a prepared save and plays it with real key presses. It needs Playwright and Chromium, and `tools/play.mjs` expects them where this project's cloud container keeps them.

## Assets and licences

| Asset | Source | Licence |
|---|---|---|
| Base human mesh, targets and weights | MakeHuman | CC0 |
| Base motion clips | KayKit Adventurers 1.0, Kay Lousberg | CC0 |
| Marcellus and Alegreya typefaces | via Fontsource | SIL Open Font License 1.1 |
| Three.js | three.js authors | MIT |
| meshoptimizer | Arseny Kapoulkine | MIT |

Costumes, hair, creatures, architecture, textures, effects, music, sound, story and names were made for this project. `assets/characters.bin` is generated by `tools/build_characters.py`.
