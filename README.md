<p align="center"><img src="web/icon.svg" alt="" width="96"></p>

<h1 align="center">MomoGram</h1>

<p align="center"><b>One nonogram player for all the nonogram games you own</b>, on every screen: your phone (in portrait!),
the browser, Windows, macOS, Linux, Steam Deck and Android.<br>
Add your games once: MomoGram turns each into a pack with its levels, puzzle names, pictures, music and colors.</p>

<p align="center">
<a href="https://emil007.github.io/MomoGram/"><b>▶ Play in the browser</b></a> ·
<a href="https://github.com/Emil007/MomoGram/releases/latest"><b>⬇ Downloads</b></a> ·
<a href="#supported-games">Supported games</a> ·
<a href="#platforms">Platforms</a>
</p>

<p align="center">
<a href="https://github.com/Emil007/MomoGram/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Emil007/MomoGram?label=release&color=1f9be0"></a>
<a href="https://github.com/Emil007/MomoGram/actions/workflows/release.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/Emil007/MomoGram/ci.yml?label=build"></a>
<img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-2fae5a">
<img alt="No game data included" src="https://img.shields.io/badge/game%20data-not%20included-f39a2c">
</p>

<table>
<tr><th width="33.33%">Your library</th><th width="33.33%">Pick a puzzle</th><th width="33.33%">Solved</th></tr>
<tr>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-home.png" alt="Home screen: your name with PixELO, the daily nonogram, random and practice, the game library" width="100%"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-puzzles.png" alt="A level: solved puzzles with their pictures and medals" width="100%"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-solved.png" alt="Solved screen: Kassiopeia the tortoise, with the medal, the time, points, PixELO and the best times of all players" width="100%"></td>
</tr>
<tr><th width="33.33%">Practice</th><th width="33.33%">High scores</th><th width="33.33%">Player page</th></tr>
<tr>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-practice.png" alt="The practice games: find the mistakes, finish it, 5x5 sprint, the next step, one line, memory" width="100%"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-scores.png" alt="High scores of the players on one server: PixELO, points, puzzles solved and medals" width="100%"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/phone-player.png" alt="A player's page: PixELO over time, points, solved by size, medals" width="100%"></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/desktop-play.png" alt="The desktop app in dark mode, a Torus puzzle rolled around: the faint strips beside the grid show the other side" width="80%"><br>
<em>Desktop / Steam Deck in dark mode, playing Torus: keyboard, mouse and gamepad. The screenshots show MomoGram's own starter puzzles; the players and their progress come from a real server, under names from Michael Ende's <i>Momo</i> – and the solved picture is Kassiopeia.</em></p>

> **No game data is included.** MomoGram starts with 650 puzzles of its own (Mini, Easy, Normal, Hard and Color).
> Everything else it reads from the game files you own; it all stays on your device, or on your own server if you run one.

> **Made by AI.** MomoGram – game, ROM readers, importers, sound code, server, builds and these docs – was written by
> AI models, directed and tested by a human. Expect AI-typical mistakes, and please report what you find.

The name: *nonogram* + **Momo**, from Michael Ende's novel about the grey men who steal people's time. Nonograms do that too.

## Ten modes

Every mode is a game of its own: its own progress, points, PixELO, high scores, daily nonogram, Random, Practice, tutorial and technique lessons. A tap on the logo opens the mode picker; the round button on the home screen goes straight to the next mode.

<table>
<tr><th width="140">Mode</th><th>What's different</th><th width="196">Example</th></tr>
<tr>
<td width="140" align="center"><img src="docs/modes/normal.png" alt="" width="112"><br><b>Normal</b></td>
<td>The classic: each line's numbers are its blocks, in order.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/normal.png"><img src="docs/screenshots/modes/board/normal.png" alt="Normal mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/color.png" alt="" width="112"><br><b>Color</b></td>
<td>Every block has a color, and blocks of different colors may touch. The games' own color puzzles, plus color versions of their pictures where those have exactly one solution.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/color.png"><img src="docs/screenshots/modes/board/color.png" alt="Color mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/mega.png" alt="" width="112"><br><b>Mega</b></td>
<td>Some numbers span two rows or columns, and their blocks cross both lines. Games with Mega puzzles bring their own; for every other picture MomoGram places the pairs.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/mega.png"><img src="docs/screenshots/modes/board/mega.png" alt="Mega mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/duo.png" alt="" width="112"><br><b>Duo</b></td>
<td>Two neighbouring lines share one bracket of numbers. Which block goes in which line is up to you; a block never crosses into the other line.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/duo.png"><img src="docs/screenshots/modes/board/duo.png" alt="Duo mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/shuffle.png" alt="" width="112"><br><b>Shuffle</b> (⇅)</td>
<td>The numbers are right but sorted by size, so the order of the blocks is yours to find.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/shuffle.png"><img src="docs/screenshots/modes/board/shuffle.png" alt="Shuffle mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/joker.png" alt="" width="112"><br><b>Joker</b></td>
<td>A few numbers are a <code>?</code>: one block, length unknown.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/joker.png"><img src="docs/screenshots/modes/board/joker.png" alt="Joker mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/zebra.png" alt="" width="112"><br><b>Zebra</b></td>
<td>A line with three or more blocks shows its first and last block, and between them the gaps (the numbers in dark boxes).</td>
<td width="196" align="center"><a href="docs/screenshots/modes/zebra.png"><img src="docs/screenshots/modes/board/zebra.png" alt="Zebra mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/sigma.png" alt="" width="112"><br><b>Sigma</b> (Σ)</td>
<td>One number per line: how many cells are filled. Its frame tells the blocks – none: one block, circle: two, square: three or more.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/sigma.png"><img src="docs/screenshots/modes/board/sigma.png" alt="Sigma mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/torus.png" alt="" width="112"><br><b>Torus</b></td>
<td>The board has no edges: a row goes on at its other end, so a block can run over the edge. Drag the numbers to roll the board.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/torus.png"><img src="docs/screenshots/modes/board/torus.png" alt="Torus mode on a phone" width="168"></a></td>
</tr>
<tr>
<td width="140" align="center"><img src="docs/modes/enigma.png" alt="" width="112"><br><b>Enigma</b></td>
<td>Letters instead of numbers. The same letter is always the same length, different letters are different lengths. Crack the code; notes go in the bar below the board.</td>
<td width="196" align="center"><a href="docs/screenshots/modes/enigma.png"><img src="docs/screenshots/modes/board/enigma.png" alt="Enigma mode on a phone" width="168"></a></td>
</tr>
</table>

Every puzzle in these modes can be solved line by line, without guessing. The importer checks each picture for each mode once and writes the answer into the pack, so a pack on a server brings it along. Where a picture needs a little help, a few lines show their plain numbers (Sigma, Shuffle, Zebra) or a few letters are given (Enigma). Such puzzles are marked **½**, and at least 60 % of their telling lines stay in the mode. Folders in these modes hold 20 to 50 puzzles, and small games share a *mix*.

## What you get

- **All your nonogram games in one library**, with the original levels, puzzle names, solved pictures, music and look. Series form folders, and the library can be cards, tiles or a list.
- **Three rule sets per puzzle**, with a medal for each: 🥉 Bronze (mistakes are caught), 🥈 Silver (caught, with a time penalty), 🥇 Gold (nothing is checked; *Try it out* lets you test ideas), 💠 Platinum (Gold without logic hints).
- **Points and PixELO** per mode: points add up everything you have solved, and PixELO rates how good you are, like chess ([details](#points-and-pixelo)).
- **A daily nonogram**: 20 a day in four sizes, in every mode. With a server they are the same for everyone, with a calendar of earlier days and bonus points on the day.
- **Practice games**: find the mistakes, finish it, 5×5 sprint, the next step, one line, and memory.
- **A board that plays like the handhelds:** your line lights up into the clues, a counter shows the block you're drawing, numbers grey out once their block is certainly done, and optional logic hints (💡) show which line has a new cell.
- **One hand on a phone:** portrait layout, tools at the bottom, pinch zoom. Pen support on tablets. Keyboard, mouse and gamepad on desktop and Steam Deck.
- **Tutorials and technique lessons** for every mode, an editor for your own puzzles, light and dark mode, and six languages (English, German, French, Spanish, Italian, Japanese).
- **Your own server (optional):** sync between devices, a shared shelf of packs, and high scores for up to 10 players ([below](#your-own-server)).

## Supported games

**Options → Puzzle packs → Add games or packs** reads the game files you own. That can be raw files, `.zip` / `.7z` / `.rar` archives, Android `.apk` / `.xapk` / `.apkm` / `.apks`, or simply your whole dump folder. MomoGram makes one pack per game. Regional versions become one pack with every language's names.

<details>
<summary><b>Nintendo DS, DSi and DSiWare</b> · 5,889 nonograms, 3,074 color nonograms, 215 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| Picross DS and its demos (Download Station, Nintendo Channel) | DS | 366 | – | – | 27 |
| Hudson's Illust Logic: Puzzle Series Vol. 6, Illust Logic DS + Colorful Logic, Illust Logic and + Nihon no Mukashi Banashi (DSiWare) | DS, DSiWare | 1,000 | – | 100 | 80 |
| DS Puzzler / Challenge Me: Brain Puzzles, DS Puzzler Wi-Fi Taiou | DS | 1,000 | – | – | 7 |
| SIMPLE DS Vol. 7 / Vol. 28: THE Illust Puzzle | DS | 2,801 | – | 2,800 | 17 |
| Illu-Logi VOW | DS | 139 | – | 166 | 40 |
| Puzzle Mate DS: Oekaki Mate | DS | 443 | – | 8 | 4 |
| Hello Kitty no Paku Paku & Logic | DS | 122 | – | – | 4 |
| Puzzle Iro Iro: Gekkan Crossword House Vol. 1 – 6 | DSiWare | 18 | – | – | 36 |

</details>

<details>
<summary><b>Nintendo 3DS</b> · 2,062 nonograms, 1,956 Mega nonograms, 88 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| Picross e – e9, Pokémon Picross, Club Nintendo Picross (+ Plus), My Nintendo Picross: Zelda TP, Sanrio Characters Picross | 3DS (decrypted) | 2,062 | 1,956 | – | 88 |

</details>

<details>
<summary><b>Nintendo Switch</b> · 5,541 nonograms, 2,518 Mega nonograms, 733 color nonograms, 398 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| PICROSS S – S9, S+, S GENESIS, S Doraemon, S CAPCOM, S SNK, S NAMCO, Shield Hero, Kemono Friends, Lord of the Nazarick, LogiartGrimoire, Raden's Guide | Switch (decrypted RomFS folder or zip) | 3,182 | 2,518 | 433 | 325 |
| Squeakross: Home Squeak Home | Switch (decrypted RomFS folder or zip) | 650 | – | – | 43 |
| Eiga Sumikkogurashi: Asobo Characross | Switch (decrypted RomFS folder or zip) | 133 | – | – | 11 |
| Piczle Cross Adventure | Switch, Steam | 634 | – | – | 19 |
| Piczle Cross: Story of Seasons | Switch | 342 | – | – | – |
| Piczle Cross: Rune Factory | Switch | 600 | – | 300 | – |

</details>

<details>
<summary><b>Game Boy, Game Boy Color and Game Boy Advance</b> · 1,946 nonograms, 352 color nonograms, 83 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| Mario's Picross, Picross 2 | Game Boy | 1,104 | – | – | 47 |
| Pokémon Picross (unreleased prototype) | Game Boy Color | 490 | – | – | 36 |
| Hatena Satena | Game Boy Advance | 352 | – | 352 | – |

</details>

<details>
<summary><b>Super Famicom</b> · 2,317 nonograms, 209 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| Mario's Super Picross, Tamori no Picross | Super Famicom, Satellaview | 397 | – | – | 41 |
| Picross NP Vol. 1 – 8 | Super Famicom (Nintendo Power) | 1,320 | – | – | 168 |
| Oekaki Logic 1, 2 | Super Famicom (Nintendo Power) | 300 | – | – | – |
| Oh-chan no Oekaki Logic | Super Famicom | 300 | – | – | – |

</details>

<details>
<summary><b>Android</b> · 84,138 nonograms, 16,792 color nonograms, 15 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| Nonogram Crossing Logic | Android (.apk, .xapk, .apkm) | 22,679 | – | – | – |
| Nonogram - Jigsaw Puzzle Game | Android (.apk, .xapk, .apkm) | 11,808 | – | – | 2 |
| kungfu nonogram | Android (.apk, .xapk, .apkm) | 13,932 | – | – | 5 |
| Nonogram.com | Android (.apk, .xapk, .apkm) | 8,893 | – | 7,810 | – |
| Gem Nonogram | Android (.apk, .xapk, .apkm) | 8,640 | – | – | 3 |
| No2g: Nonogram | Android (.apk, .xapk, .apkm) | 8,399 | – | – | – |
| Nonogram Color | Android (.apk, .xapk, .apkm) | – | – | 7,424 | – |
| Nonogram King | Android (.apk, .xapk, .apkm) | 4,162 | – | – | 3 |
| Eyes Nonogram | Android (.apk, .xapk, .apkm) | 1,683 | – | – | 2 |
| Somnus : Nonogram | Android (.apk, .xapk, .apkm) | 1,068 | – | – | – |
| Nonograms (Classic) | Android (.apk, .xapk, .apkm) | 837 | – | 1,558 | – |
| Sky Castle (nonogram) | Android (.apk, .xapk, .apkm) | 797 | – | – | – |
| Nonogram (Kimbuja) | Android (.apk, .xapk, .apkm) | 476 | – | – | – |
| NetWitch | Android (.apk, .xapk, .apkm) | 379 | – | – | – |
| Cat Sitter (+ nonogram) | Android (.apk, .xapk, .apkm) | 312 | – | – | – |
| Nonogram Classic Games | Android (.apk, .xapk, .apkm) | 73 | – | – | – |

</details>

<details>
<summary><b>Misc: Steam and Arduboy</b> · 1,054 nonograms, 288 color nonograms, 19 songs</summary>

| Games | System | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---|---:|---:|---:|---:|
| PiCross, Picross a (homebrew) | Arduboy (.hex) | 325 | – | – | – |
| Charm Studies | Steam (the game folder) | 169 | – | – | 7 |
| SherloCAT Holmes Nonogram | Steam (the game folder) | 114 | – | – | 6 |
| Paint it Back | Steam (the game folder) | 158 | – | – | – |
| Pixel Puzzle Makeout League | Steam (the game folder) | 288 | – | 288 | 6 |

</details>

| | Nonograms | Mega nonograms | Color nonograms | Songs |
|---|---:|---:|---:|---:|
| **Total** | **102,947** | **4,474** | **21,239** | **1,027** |

MomoGram adds more on top: every picture can also be played as Mega, pictures with a few colors become Color puzzles where they have one solution, and each picture is checked for Torus and the clue modes.

New games: [docs/writing-importers.md](docs/writing-importers.md). Each file in `src/packs/importers/` lists the games it reads.

### A big collection at once

Checking every picture for every mode takes a while for tens of thousands of puzzles. The command-line tool does the same as *Add a folder*, on every CPU core, and writes one `.momopack` per game. Adding those in the app then takes seconds.

```
tools/momopacks.sh "<dump folder>" "<output folder>" [--jobs N]      # Windows: tools\momopacks.cmd
```

It needs Node 20+. `.7z` and `.rar` need 7-Zip.

### Music

Every song of every game comes with its pack. The sound test (Options) chooses what plays on the title, in menus, while solving and on the clear screen. DS songs are played by MomoGram's own sequencer with the game's instruments; 3DS, Switch, Steam and Android music is decoded as it is. Game Boy and Super Famicom games have no recorded music, only a sound program, so MomoGram runs it on emulated sound hardware.

<details>
<summary>Details of the sound emulation</summary>

- **Game Boy / Game Boy Color** (`src/audio/gb/`): Sharp LR35902 CPU with MBC1/3/5 banking, timer, interrupts and LCD timing; the APU with both pulse channels (sweep), wave, noise, frame sequencer and the output high-pass filter. Jupiter's games use Toshiyuki Ueno's "DSEQ" sound driver; MomoGram finds its wrapper routines by byte pattern and calls them like a GBS player. A pack keeps only bank 0 and the driver banks of your ROM (32–48 KB).
- **Super Famicom / Satellaview** (`src/audio/snes/`): SPC700 with timers and I/O, the S-DSP (BRR decoding, 4-point interpolation, ADSR / GAIN, noise, pitch modulation, 8-tap FIR echo, 32 kHz) and, for pack creation only, a 65C816 with the parts of the console a game touches while starting. When you create a pack, your ROM boots until the game has loaded its sound driver, then the game's own play-song routine is called for every song, and a compressed snapshot of the sound system (about 1 MB) is stored with the pack.
- Which song plays where was found by tracing the songs each game requests on its own screens. The S-DSP is sample-accurate rather than cycle-accurate, so it sounds very close but not bit-identical.
</details>

## Points and PixELO

Both are kept per mode and come from the **par time**: how long a 1000-PixELO player needs for a puzzle, worked out from the solution alone. It is the same on every device.

- **Points** only go up. Each puzzle counts once, with its best result: a base from the par time, × the medal (Bronze 1, Silver 2, Gold 3, Platinum 4), plus up to 50 % for beating par. If you do better later, you get the difference.
- **PixELO** rates your first solve of each puzzle against par, like a chess game against a 1000 player. Everyone starts at 500; the first 15 rated solves are provisional.

<details>
<summary>The formulas</summary>

- par = 0.095 s · filled^1.0 · empty^0.18 · passes^1.6, ×2.35 when line logic alone can't solve it. Mode factors: Mega ×1.25, Torus ×1.3, Sigma ×1.5, Shuffle ×1.3, Zebra ×1.25, Joker ×1.3, Duo ×1.45, Enigma ×1.9 (the new modes' factors are first guesses until there are timed solves).
- Points: base 5 · (1 + ln(par / 10 s)), at least 5; × medal; + speed bonus up to 50 % under par; the mode factor raises points too (×1.2 to ×1.7).
- PixELO: score = 1 / (1 + (time / par)^1.5), where help makes the time count longer (Bronze ×1.5, logic hints ×1.2, each roulette spin +30 s); expected = 1 / (1 + 10^((1000 − you) / 400)); change = K · (score − expected), K = 40 for the first 15 solves, then 20. Floor 100.
- All constants are in `src/game/rating.ts`. When the formula changes, every device works the numbers out again from the stored solves.
</details>

## Platforms

A release is built for all of these whenever the version changes:

| Platform | Download | Notes |
|---|---|---|
| **Browser** | [emil007.github.io/MomoGram](https://emil007.github.io/MomoGram/) | Chrome, Edge, Firefox, Safari 16+. Install it as an app (*Add to Home Screen* / *Install app*), works offline. |
| **Android** | `MomoGram-<version>-Android.apk` | Allow installing from your browser / file manager, then open the APK. Also plays on the car screen while parked (Android Auto with Android 15+: turn on *Unknown sources* in Android Auto's developer settings; Android Automotive OS). |
| **iPhone / iPad** | the browser version | Share → *Add to Home Screen* gives a full-screen app. |
| **Windows** | `MomoGram-<version>-Windows-x64-Setup.exe` or the `.zip` (x64 / arm64) | Windows 10 or newer. Unsigned: on the SmartScreen warning choose *More info → Run anyway*. |
| **macOS** | `MomoGram-<version>-macOS-arm64.dmg` (Apple Silicon) or `-x64.dmg` (Intel) | macOS 12 or newer. Not notarized: the first time, right-click the app → **Open**, or run `xattr -cr /Applications/MomoGram.app`. |
| **Linux** | `MomoGram-<version>-Linux-x86_64.AppImage` or `.tar.gz` (x64 / arm64) | `chmod +x` the AppImage. ARM64 runs on Raspberry Pi and ARM handhelds. |
| **Steam Deck** | the Linux AppImage | Add it to Steam as a non-Steam game; it starts fullscreen in Gaming Mode. |

## Pack files

A pack is one `.momopack` file: a zip with `pack.json` and `assets/` (music, pictures, icon). Double-clicking one opens it in the desktop app. Format: [docs/momopack-format.md](docs/momopack-format.md).

## Your own server

A small PHP server (MySQL or SQLite) on your own web space keeps your progress, paused puzzles and settings in sync. It also shares packs with everyone who has an account and shows high scores. Up to 10 accounts, invite code required. Get `MomoGram-…-server.zip` from the releases and follow [server/README.md](server/README.md).

| Synced with your account | Kept on each device |
|---|---|
| Progress of every puzzle: solved, medals, times per rules, points, PixELO | The server address and the login |
| Boards you started (and the paused puzzle) | Your games and packs themselves (download them from the server's shelf) |
| Practice records (per game and mode) | Music on/off, music volume, sound effects, the music style per rule set |
| Language, hint roulette, logic hints, lazy mode, *Just for fun*, unlock all levels, difficulty, timer shown, how music is picked, the games' own music and colors, Mega mark, which tutorials were offered | Light / dark mode, left-handed layout, tools on the right |
| How the library is arranged (order, folders, hidden games) | The mode that is on |
| The design picked for all boards; whether your solves are recorded for tuning the par times (asked once, for all your devices) | |

Settings that are synced belong to the profile: two profiles on one device each keep their own. Shared packs can be replaced on the server only by whoever uploaded them and by the admin.


## Controls

| | Touch / mouse | Keyboard | Gamepad / Steam Deck |
|---|---|---|---|
| Fill | tap / drag (stays on its row or column) | `Z` / Space, hold and move to paint | A |
| Cross out | ✕ tool, or right click | `X` | B (X) |
| Move | | arrows / WASD | D-pad |
| Zoom / move | pinch (stepless), two fingers to move, wheel, 🔍 (hold and move to look around) | `C` | Y |
| Mark | ⬚ (third tool) | | |
| Undo | ↶ | `U`, Ctrl+Z | L |
| Try it out (Gold) | ✎ | | R |
| Menu | ☰ | Esc | Start |
| Back / close a window | | Esc, Backspace | B (in menus) |

## Building

```sh
npm ci
npm run build                 # web app in dist/web
cp -r dist/web electron/web
cd electron && npm install && npx electron-builder --publish never   # desktop builds
```

GitHub Actions: `ci.yml` (typecheck, build, the text check `tools/i18n-check.mjs`, the self tests and a short run in Chrome, `tools/smoke.mjs`), `pages.yml` (web version) and `release.yml` (all platforms, only when `version` in `package.json` changes).

<details>
<summary><b>How it works</b></summary>

- `src/rom/nds.ts`: DS ROM file system, ARM9 / overlays, BLZ decompression.
- `src/packs/importers/`: one file per game family, each reading its game's puzzle tables, names, pictures and music.
- `src/rom/dsgfx.ts`: DS OBJ cells (4bpp, 2D mapping) for the solved pictures.
- `src/rom/ctr.ts`: decrypted 3DS containers (NCSD / NCCH / CIA), RomFS, icon, LZ11.
- `src/rom/unity.ts`, `lzma.ts`: Unity asset bundles and serialized files (Switch games); `src/audio/fsb5.ts`: FMOD sound banks, Vorbis rebuilt as Ogg.
- `src/audio/`: SDAT reader and SSEQ sequencer (DS music), BCSTM DSP-ADPCM decoder (3DS music); `gb/` and `snes/`: sound hardware emulation (see *Sound emulation*), `worklet.ts` / `chipplayer.ts`: playback on the audio thread.
- `src/packs/`: pack format, `.momopack` files, pack colors; `src/packs/importers/`: one file per import method, each starting with a table of the games it reads ([how to add one](docs/writing-importers.md)).
- `server/`: the optional sync / high score / pack server (PHP, MySQL or SQLite).
- `src/game/`: rules, exact line analysis (clue greying and logic hints), the board renderer; `torus.ts` / `torus-check.ts`: the torus solver; `variants.ts`: the six clue modes (line engine, checks, mixed puzzles); `mode-check.ts`: which puzzles each mode plays, worked out at import (`node tools/torus-selftest.mjs` and `node tools/variant-selftest.mjs` check the solvers; `node tools/starter-modes.mjs` writes the starter puzzles' answers).
- `src/app.ts`: start, home, a game's levels and puzzles, play and options; `src/ui/`: library, tutorial, practice, high scores, player pages, packs, editor, dialogs; `src/news.ts`: the "what's new" texts of the last three updates.
</details>

## Translations

Each language is one file in [`src/i18n/`](src/i18n). To add one, copy `en.json`, translate it, and set `_name` and `_textOrder` (the order in which the games' own texts are looked for). Missing texts fall back to English.

## License

GPL-3.0-or-later for MomoGram's own code and its starter puzzles (the build includes the GPL Oodle decoder ooz-wasm for Unreal Engine games, see [LICENSE](LICENSE)). Picross is a trademark of Nintendo; the game titles
named in the table of supported games are trademarks of their owners (Nintendo, Jupiter, Hudson, Success and others). MomoGram is an
unofficial fan project, not affiliated with or endorsed by them.
