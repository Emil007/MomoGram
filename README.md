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

| Your library | Pick a puzzle | Play, one-handed | Solved |
|---|---|---|---|
| <img src="docs/screenshots/phone-home.png" alt="Home screen: your name with PixELO, the daily nonogram, random and practice, the game library" width="100%"> | <img src="docs/screenshots/phone-puzzles.png" alt="A level: solved puzzles with their pictures and medals" width="100%"> | <img src="docs/screenshots/phone-play.png" alt="Play screen on a phone: striped clue bands, greyed-out clue numbers, the tools at the bottom" width="100%"> | <img src="docs/screenshots/phone-solved.png" alt="Solved screen with the medal, the picture, its name, the time, points, PixELO and the best times of all players" width="100%"> |
| **Mega mode** | **Color mode** | **Torus mode** | **Practice** |
| <img src="docs/screenshots/phone-mega.png" alt="A Mega nonogram: framed Mega numbers that count two rows or columns together" width="100%"> | <img src="docs/screenshots/phone-color.png" alt="A color nonogram: colored clue numbers and the color palette with the tools" width="100%"> | <img src="docs/screenshots/phone-torus.png" alt="A Torus nonogram, rolled around: the dashed line is the board's own edge, blocks run over it" width="100%"> | <img src="docs/screenshots/phone-practice.png" alt="The practice games: find the mistakes, finish it, 5x5 sprint, the next step, one line, memory" width="100%"> |
| **High scores** | **Player page** | | |
| <img src="docs/screenshots/phone-scores.png" alt="High scores of the players on one server: PixELO, points, puzzles solved and medals" width="100%"> | <img src="docs/screenshots/phone-player.png" alt="A player's page: PixELO over time, points, solved by size, medals" width="100%"> | | |

<p align="center"><img src="docs/screenshots/desktop-play.png" alt="The desktop app in dark mode, a Torus puzzle rolled around: the dashed lines are the board's own edges, the faint strips beside the grid show the other side" width="80%"><br>
<em>Desktop / Steam Deck in dark mode, playing Torus: keyboard, mouse and gamepad. The screenshots show MomoGram's own starter puzzles; the players and their progress come from a real server, under names from Michael Ende's <i>Momo</i>.</em></p>

> **No game data is included.** Start with MomoGram's own 650 puzzles (Mini 5×5 in five levels of 50, Easy, Normal, Hard and Color, each sorted from easy to hard, with a few hidden jokes), then add the games you own:
> MomoGram reads the puzzles, names, pictures and music from your files. Everything stays on your device
> (or on your own server, if you set one up).

> **Disclaimer: made by AI.** MomoGram (the game, the ROM readers, the importers, the sound code, the server,
> the builds and this documentation) was written by several AI models, directed and tested by a human.
> No line of code was written by hand. Expect AI-typical mistakes, and please report what you find.

The name: *nonogram* + **Momo**, from Michael Ende's novel about the grey men who steal people's time.
Nonograms do that too.

## What you get

- **All your nonogram games in one library**, each with its own modes and levels, the puzzle names, solved pictures, music and colors of the original. Series form folders (all Picross e games, the S series, Picross NP, Illust Logic …); show them as cards, tiles or a list, sorted by series or system.
- **Every puzzle on every rules set**, with a medal as flair (points are what count):

  | | Mistakes | Hint roulette | Medal |
  |---|---|---|---|
  | **Bronze** | caught, no time penalty | offered | 🥉 Bronze |
  | **Silver** | caught, +2 / 4 / 8 minutes | offered | 🥈 Silver |
  | **Gold** | not checked, *Try it out* to test ideas | none | 🥇 Gold, 💠 **Platinum** without logic hints |

- **Ten ways to play:** a tap on the logo (or the mode button) opens the mode picker: *Normal*, *Mega*, *Color*, *Torus*, *Sigma*, *Shuffle*, *Zebra*, *Joker*, *Duo* and *Enigma*. Each mode is a game of its own, with its own progress, points, PixELO, high scores, daily nonogram, Random, Practice and tutorial.
- **Six kinds of clues** play the same pictures in new ways:
  - **Sigma:** one number per line, the sum of its filled cells. Plain: one block; in a circle: two blocks; in a square: three or more.
  - **Shuffle:** the right numbers, sorted from small to large (⇅): the order of the blocks is yours to find.
  - **Zebra:** a line of three or more blocks shows its first and last block, and between them only the gaps (inverted numbers).
  - **Joker:** some numbers are a `?`, one block of any length.
  - **Duo:** two neighbouring lines share one bracket of numbers; which block lies in which line is yours to find (blocks don't join across them).
  - **Enigma:** every length is a letter, the same letter the same length all over the puzzle; note your guesses for the letters below the board.

  Every puzzle of these modes is solvable line by line without guessing: the importer checks each picture for each mode and writes the result into the pack (a pack on a server brings it along). Where a picture needs a little help, Sigma, Shuffle and Zebra show a few lines with their plain numbers and Enigma gives a few letters; such a *mixed* puzzle is marked ½, and at least 60 % of its telling lines stay in the mode. Pictures are checked up to 30×30 (Joker and Duo up to 20×20, Enigma up to 15×15).
- **Torus mode:** the board has no edges. A row goes on at the other side, a column at the top, so a block can run over the edge; a line's numbers are its blocks around the line, without saying where it starts. Every Torus puzzle starts rolled by an amount of its own (the same for everyone), so the picture's position isn't given away. Drag the numbers, or hold beside the grid and drag, to roll the board (or Ctrl + arrows, I J K L, the right stick), so a block over the edge stands in one piece; faint strips beside the grid show the other side. Only pictures whose torus numbers lead to them line by line, without guessing, are played: MomoGram checks every game when it is imported and writes the answers into the pack, so a pack on a server brings them along (games imported before get them with an update from the server). A game with fewer than ten Torus puzzles that stands alone in the library goes into a *Torus mix* (in a folder it stays there); a game whose Torus levels hold only one or two puzzles each shows them as one list. 338 of the starter puzzles play as Torus puzzles.
- **Mega mode** for everything: Mega numbers span two rows or columns. Games that have Mega puzzles bring their own (a glowing dot marks them); for all others MomoGram chooses the pairs, checks that each puzzle still has one solution, and makes the same choice on every device. Mega has its own progress and scores.
- **Color mode:** color nonograms, where every block has a color and blocks of different colors may touch. The games' own color puzzles (see below), MomoGram's own color starter puzzles, and color versions of the games' color pictures where they work (few, clearly different colors and exactly one solution, checked by MomoGram's color solver). A palette with the tools shows how many cells of each color are still missing.
- **Points and PixELO** – **points** are the score that ranks players; medals are a badge. PixELO is a chess-style rating of how good you are ([how they work](#points-and-pixelo)). Your PixELO is shown under your name.
- **A board that feels like the handhelds:** the row and column you draw in light up into the clues, a counter shows the length of the block you're drawing, clue numbers grey out only when their block is certainly done, logic hints (💡) turn a clue blue when its line gives away a new cell, and your own marks stay while you fill and cross the rest.
- **Made for one hand on a phone:** portrait layout, tools at the bottom (or right), stepless pinch zoom, drags that stay on their line. Keyboard, mouse and gamepad on the desktop and Steam Deck.
- **A daily nonogram** (**20** a day: 5 each in 5×5, 10×10, 15×15 and Big), **in every mode its own** (Mega, Color and Torus draw from the puzzles that mode plays and count there; so do Random and Practice). With a server they are the **same for every player**, drawn from the games on the server; a puzzle from a game you don't have yet offers to download it, and the **calendar** opens earlier days. Solved on its day, a daily puzzle earns **half its points once more** as a bonus, on a **bonus account** of its own: it adds to the player's total (shown on the player page and in the high scores), not to the modes' points, rankings or the rating calibration. Once per puzzle and day; the same puzzle on another day earns it again. Without a server they come from your own games. Clearing one counts on the **original game** (points and PixELO once). **Random** uses the same four sizes.
- **Calm sounds** for filling, crossing, finished lines and menus (synthesised, no files), and an optional **quick tool switch**: a tap beside the puzzle swaps between filling and ✕ (a tap up to half a cell beside the grid still hits the edge cell).
- **Links (web):** the address names the screen (`#/options`, `#/game/<pack>`, `#/puzzle/<pack>/<level>/<puzzle>`), so you can bookmark or share them.
- **The games' own music**, every song of every game, with a sound test to choose where each plays.
- **The games' own look:** every game's board colours, and for the 3DS and Switch Picross games their own ✕, cursor and clue digits (in Mega clues too). Several designs where the game has them (Picross DS's 23 board designs, the dark modes of LogiartGrimoire and Raden's Guide). In the options: each game in its own design, MomoGram's, one design for all, or a random one for every puzzle; games that share a design are offered once.
- **Practice:** little games with random puzzles from your own games, in the mode that is on (Normal, Mega, Color or Torus), which don't count as solved: *Find the mistakes* (a finished picture with a few wrong cells), *Finish it* (most of a puzzle already solved), *5×5 sprint* (as many small puzzles as you can in a minute), *The next step* (a puzzle halfway through: find a cell that is certain now), *One line* (find every cell one marked line decides) and *Memory* (see the picture for 3 seconds, then solve it). Your best result in each is kept.
- **Interactive tutorials** for every mode (each offered once, all in the options), plus **technique lessons** for each (overlap from both ends, edges, joining, gaps, what-if, Mega shapes, color rules, a line without edges), one technique per step, an **editor** for your own puzzles, light and **dark mode**, and six languages (English, German, French, Spanish, Italian, Japanese) – the puzzle names come in every language the games have. [Adding a language](#translations) is one file.
- **A short id for every puzzle** (`PS3#245`: the game, then the puzzle's number in it), in the corner of its start screen, to talk about a puzzle or report a bug with one.
- **Your progress is never lost:** paused puzzles, best times per difficulty, medals, profiles with their own saves.
- **Just for fun:** an option that hides PixELO, points, par times and rankings, for playing without numbers. Only your own times stay on screen; everything is still saved and counts on your server as usual.
- **Your own server (optional):** progress and settings on all your devices, packs shared within your family or friends, and high scores for up to 10 players.
- **Player pages:** tap a name in the high scores (or the MomoGram logo for your own): PixELO over time, solved by size, medals, every solved puzzle with its time (▶ plays it, with that time to beat) and each game compared with you.
- **What's new:** after an update, the home screen shows once what changed.
- **Help with the difficulty (optional, off by default):** with your own server, each solved puzzle can send its moves there, so par times and PixELO can be fitted to how people really play (and slips of the controls show up). It can be turned off again in the options at any time.

## Supported games

**Options → Puzzle packs → Add games or packs** reads game files you own (raw, or in `.zip` / `.7z` / `.rar`; Android games as `.apk`, `.xapk`, `.apkm` or `.apks`), or a whole folder with everything in it — pointing at your full dump folder and letting it scan is the usual workflow. MomoGram makes one pack per game, with the original level structure; regional versions of a game become **one** pack with every language's names, and the same song in several games is stored only once. Do it once: export the packs, or keep them on your own server, and use them on every device.

One importer reads each group of games below (click a system to open it). Every number is what the games themselves contain (all regions together where there are several):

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

MomoGram adds more on top: every nonogram can also be played as a Mega nonogram (with Mega numbers MomoGram places), a game's pictures with a few colors become Color nonograms where they have exactly one solution (95 of Hudson's in Illust Logic DS, for example), and pictures that work without edges become Torus nonograms (about one in eight: many games' small puzzles, few of the big ones).

To add another game, see [docs/writing-importers.md](docs/writing-importers.md); each file in `src/packs/importers/` lists the games it reads and where their data is.

### Music

Every song a game has is stored with its pack and listed in the sound test (Options), where you choose which songs play on the title, in the menus, while solving and on the clear screen, or switch songs off. How the music is played:

| Platform | Source | How MomoGram plays it |
|---|---|---|
| DS / DSiWare | the game's SDAT sound archive | MomoGram's own SSEQ sequencer with the game's instruments |
| 3DS | BCSTM streams | DSP-ADPCM decoded in the browser |
| Switch | FMOD sound banks (FSB5) | the Vorbis streams rebuilt as Ogg files |
| Steam | Ogg files, or an FSB5 bank rebuilt as Ogg (a PCM16 sting stays a WAV) | the browser |
| Android | MP3 or Ogg in the package (Cocos / Unity / plain assets) | the browser |
| Game Boy / Game Boy Color | the game's sound program | emulated sound hardware (CPU and APU), only the sound banks are kept |
| Super Famicom / Satellaview | the game's sound program | emulated SPC700 and S-DSP, from a snapshot taken when the pack is made |

The Game Boy and Super Famicom games have no recorded music, only a sound program, so MomoGram runs that program on emulated hardware, in an AudioWorklet off the main thread. Everything is MomoGram's own code, written from the public hardware documentation (Pan Docs / gbdev.io, fullsnes and anomie's documents); no boot ROMs and no game data are included.

<details>
<summary>Details of the sound emulation</summary>

- **Game Boy / Game Boy Color** (`src/audio/gb/`): Sharp LR35902 CPU with MBC1/3/5 banking, timer, interrupts and LCD timing; the APU with both pulse channels (sweep), wave, noise, frame sequencer and the output high-pass filter. Jupiter's games use Toshiyuki Ueno's "DSEQ" sound driver; MomoGram finds its wrapper routines by byte pattern and calls them like a GBS player. A pack keeps only bank 0 and the driver banks of your ROM (32–48 KB).
- **Super Famicom / Satellaview** (`src/audio/snes/`): SPC700 with timers and I/O, the S-DSP (BRR decoding, 4-point interpolation, ADSR / GAIN, noise, pitch modulation, 8-tap FIR echo, 32 kHz) and, for pack creation only, a 65C816 with the parts of the console a game touches while starting. When you create a pack, your ROM boots until the game has loaded its sound driver, then the game's own play-song routine is called for every song, and a compressed snapshot of the sound system (about 1 MB) is stored with the pack.
- Which song plays where was found by tracing the songs each game requests on its own screens. The S-DSP is sample-accurate rather than cycle-accurate, so it sounds very close but not bit-identical.
</details>

### Why puzzles can be recognised by their picture

MomoGram matches puzzles by their pattern: to merge the regional versions of a game, to give a daily puzzle the
same id on every device, and to count a daily solve in its game. That is safe, because two different pictures
practically never have the same pattern:

| Grid | Possible patterns | About |
|---|---|---|
| 5 × 5 | 2<sup>25</sup> | 33,554,432 (33.6 million) |
| 10 × 10 | 2<sup>100</sup> | 1.27 × 10<sup>30</sup> (1.27 nonillion) |
| 15 × 15 | 2<sup>225</sup> | 5.39 × 10<sup>67</sup> (53.9 unvigintillion) |
| 20 × 20 | 2<sup>400</sup> | 2.58 × 10<sup>120</sup> |

Every cell is filled or empty, so a grid of *n* cells has 2<sup>*n*</sup> patterns. Only a part of them are good
puzzles (one solution, a recognisable picture), but even that part is far too large for two games to hit the same
pattern by chance. The same pattern in two games is the same puzzle, which happens when a game reuses puzzles of
an earlier one (Picross S+ and the 3DS Picross e games, for example).

## Points and PixELO

MomoGram keeps two numbers for every player, and keeps them **for each mode**: every mode's puzzles are a game of their own. **Points** are what rank players; medals are a badge beside them. The home screen shows the PixELO of the mode you're in under your name; the high scores switch between them on one list. Everything below is computed from your saved progress, so all your devices (and the server) arrive at the same numbers.

Both start from the **par time**: the time a 1000-PixELO player needs for a puzzle. It is worked out from the solution alone (`src/game/rating.ts`), so it is the same on every device:

> par = 0.095 s · filled^1.0 · empty^0.18 · passes^1.6, ×2.35 when line logic alone can't solve it, ×1.25 for Mega, ×1.3 for Torus, ×1.5 Sigma, ×1.3 Shuffle, ×1.25 Zebra, ×1.3 Joker, ×1.45 Duo, ×1.9 Enigma

*Filled* cells cost marking time, *empty* ones little, and *passes* (how many sweeps the line solver needs) is the thinking. The numbers were fitted to about 200 real timed solves of two players, 5×5 to 20×20 (`tools/calibrate-rating.mjs` checks them against solves from a server's saves). With them, a player scores about the same against par on 5×5, 10×10, 15×15 and big sparse pictures alike, so no kind of puzzle raises PixELO or points by itself. A few par times: a simple 5×5 about 6 s, a 10×10 that needs some thinking 1–2 min, a hard 15×15 10–15 min.

Colour mode uses the black-and-white solution for the par time. Torus counts the passes of the torus line solver (every Torus puzzle is line-solvable). The factors of Torus and the six clue modes are first guesses until there are timed solves to fit them to; their points grow with them (×1.2 to ×1.7).

### Points: everything you've solved

Points only go up. Every puzzle is worth **its best result, once**:

- **Base** from the effort, the par time: 5 · (1 + ln(par / 10 s)), at least 5.
- **× medal** (flair multiplier on the points): 🥉 bronze ×1, 🥈 silver ×2, 🥇 gold ×3, 💠 platinum ×4. Lazy mode on Gold scores as Silver.
- **+ speed bonus:** up to +50 % for a time under par (none at par or slower). Gold and platinum keep **separate** best times so a later gold run cannot inflate a platinum’s speed bonus.
- **× 1.25** for Mega and Torus puzzles.

When you do better later, you get only the difference. A daily clear records on the **original** puzzle once (the daily UI links there).

### PixELO: how good you are

PixELO is a rating like in chess: every rated solve is a game against a 1000 player, the one the par times are made for. How hard a puzzle is is already in its par time, so a big puzzle isn't a stronger opponent as well (that would count its difficulty twice). Everyone starts at **500**.

1. **Which solves count:** only the **first solve of a puzzle**, under whatever rules it was played (after it you know the picture). Replays are unrated, but they can still improve your times, medal and points; leaving a puzzle costs nothing.
2. **Your score for a solve,** between 0 and 1, from your time against the par time: score = 1 / (1 + (time / par)^1.5). At par you score 0.5. Help makes the time count longer: Bronze (mistakes caught for you) ×1.5, logic hints ×1.2, each hint-roulette spin +30 s.
3. **What was expected** of you: expected = 1 / (1 + 10^((1000 − you) / 400)).
4. **The change:** K · (score − expected), rounded. K is 40 for your first 15 rated solves and 20 after that. Until then PixELO is *provisional* ("?"). Floor 100.

Each rated solve is stored with everything its score came from (time, first-try time, mistakes, penalties, help used, rules), and replays keep their times too. So when the formula changes (`RATING.version`), the app works points and rated solves out again from the stored data, for every puzzle whose game is on the device. Until then, older rated solves don't count, so devices and the server never mix two formulas. Constants live in `src/game/rating.ts` (`RATING`).

## Platforms

Every push that changes the version builds a release on GitHub, for all of these:

| Platform | Download | Notes |
|---|---|---|
| **Browser** | [emil007.github.io/MomoGram](https://emil007.github.io/MomoGram/) | Chrome, Edge, Firefox, Safari. Install it as an app (*Add to Home Screen*), works offline. |
| **Android** | `MomoGram-<version>-Android.apk` | Allow installing from your browser / file manager, then open the APK. |
| **iPhone / iPad** | the browser version | Share → *Add to Home Screen* gives a full-screen app. |
| **Windows** | `MomoGram-<version>-Windows-x64-Setup.exe` or the `.zip` (x64 / arm64) | Windows 10 or newer. Unsigned: on the SmartScreen warning choose *More info → Run anyway*. |
| **macOS** | `MomoGram-<version>-macOS-arm64.dmg` (Apple Silicon) or `-x64.dmg` (Intel) | macOS 12 or newer. Not notarized: the first time, right-click the app → **Open**, or run `xattr -cr /Applications/MomoGram.app`. |
| **Linux** | `MomoGram-<version>-Linux-x86_64.AppImage` or `.tar.gz` (x64 / arm64) | `chmod +x` the AppImage. ARM64 runs on Raspberry Pi and ARM handhelds. |
| **Steam Deck** | the Linux AppImage | Add it to Steam as a non-Steam game; it starts fullscreen in Gaming Mode. |

The desktop app takes `--rom <file.nds>` (or a ROM dropped on the program) to load a ROM at start, and
`--fullscreen`.

## Pack files

A pack is a single `.momopack` file: a zip with `pack.json` (the puzzles, plus a hidden version) and `assets/` (music, pictures, the game's icon). Double-clicking one opens it in the desktop app, or in the installed web version where the browser supports it. The format is described in [docs/momopack-format.md](docs/momopack-format.md).

**A whole dump folder at once, with every CPU core:** checking every picture for every mode takes a while for a big collection (a 30×30 picture a few tenths of a second). `tools/momopacks.sh` (Windows: `tools\momopacks.cmd`) makes the same packs as *Add a folder* on the command line, one worker per core, and writes one `.momopack` per game into a folder; adding those in the app then takes seconds:

```
tools/momopacks.sh "<dump folder>" "<output folder>" [--jobs N]
```

It needs Node 20+ (it runs `npm install` the first time); `.7z` and `.rar` archives need 7-Zip on the PATH.

## Your own server

If you want to, you can run a small server on your own web space (PHP with MySQL, e.g. Plesk). It keeps progress, the paused puzzle and settings in sync between your devices. It also keeps packs for everyone with an account there (each file stored once, music optional when downloading; a download that's interrupted, for example when the phone goes to sleep, continues where it stopped) and shows high scores (points, PixELO, puzzles solved, medals, fastest times, practice records). Up to 10 accounts. Accounts need an invite code that you choose. Download `MomoGram-…-server.zip` from the releases and follow [server/README.md](server/README.md).

**What the account keeps the same on every device, and what stays on each device:**

| Synced with your account | Kept on each device |
|---|---|
| Progress of every puzzle: solved, medals, times per rules, points, PixELO | The server address and the login |
| Boards you started (and the paused puzzle) | Your games and packs themselves (download them from the server's shelf) |
| Practice records (per game and mode) | Music on/off, music volume, sound effects, the music style per rule set |
| Language, hint roulette, logic hints, lazy mode, *Just for fun*, unlock all levels, difficulty, timer shown, how music is picked, the games' own music and colors, Mega mark, which tutorials were offered | Light / dark mode, left-handed layout, tools on the right |
| How the library is arranged (order, folders, hidden games) | The mode that is on |

When both sides changed something, the better result wins per puzzle and per practice game. For settings, the newest change wins.

## Controls

| | Touch / mouse | Keyboard | Gamepad / Steam Deck |
|---|---|---|---|
| Fill | tap / drag (stays on its row or column) | `Z` / Space, hold and move to paint | A |
| Cross out | ✕ tool, or right click | `X` | B |
| Move | | arrows / WASD | D-pad |
| Zoom / move | pinch (stepless), two fingers to move, wheel, 🔍 (hold and move to look around) | `C` | Y |
| Mark | ⬚ (third tool) | | |
| Undo | ↶ | `U`, Ctrl+Z | L |
| Try it out (Gold) | ✎ | | R |
| Menu | ☰ | Esc | Start |

## Building

```sh
npm ci
npm run build                 # web app in dist/web: static files for any web host
cp -r dist/web electron/web
cd electron && npm install && npx electron-builder --publish never   # desktop builds in dist/desktop
```

The GitHub Actions in `.github/workflows` do the rest: `ci.yml` (typecheck and build), `pages.yml`
(web version on GitHub Pages) and `release.yml` (web, Windows, macOS, Linux x64/arm64 and the Android
APK via Capacitor, released when `version` in `package.json` changes).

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

Every interface language is one file in [`src/i18n/`](src/i18n): `en.json`, `de.json`, `fr.json`, `es.json`, `it.json`, `ja.json`. To add a language, copy `en.json` to the new language's code (`nl.json`, …), translate the texts and set `_name` (the language's own name) and `_textOrder` (in which languages the games' own texts – puzzle names, level and game titles – are looked for, e.g. `nl,en,ja`). The build picks the file up; a text missing in a file falls back to English.

## License

GPL-3.0-or-later for MomoGram's own code and its starter puzzles (the build includes the GPL Oodle decoder ooz-wasm for Unreal Engine games, see [LICENSE](LICENSE)). Picross is a trademark of Nintendo; the game titles
named in the table of supported games are trademarks of their owners (Nintendo, Jupiter, Hudson, Success and others). MomoGram is an
unofficial fan project, not affiliated with or endorsed by them.
