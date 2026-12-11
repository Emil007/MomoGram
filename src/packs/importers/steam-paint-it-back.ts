// Paint it Back (Steam) — a “paint-by-whitespace” nonogram from its old Unity data.
//
// Like SherloCAT, the game derives the puzzle grid from a solution image. The 162 built-in
// paintings live as Texture2D assets in `<game>_Data/resources.assets` (Unity 4.7, no type
// tree). Each texture is named after the painting title, and the room/title order is stored
// in the game's own code (`RoomsInfo` in Assembly-CSharp.dll), which is read at import time (rom/dotnet.ts):
// nothing of the game's content is kept in this file.
//
// Reading: every object is a serialized Texture2D whose embedded image (m_CompleteImageSize)
// is at the end of the object. A cell is filled when its pixel is NOT (near-)white, matching
// the in-game rule (`GridcelsManager`: `pixel != Color.white` → GRIDCELSTATE_FULL). Wall of
// the artwork is painted in more than one color, so pure RGB24 reading is not enough; the
// shared reader (src/rom/unity-texture.ts) already handles RGB24, Alpha8, ARGB32, RGB565,
// RGBA4444. A near-white threshold of 250 (not plain 200) is the correct value here: the art
// uses light-gray/beige fills that still count as painted cells (measuring with the repo's
// puzzleScore: 157/158 RGB24 puzzles are line-solvable at 250 vs only 123 at 200).
//
// A few portraits are stored as ETC_RGB4 (format 10), which needs an ETC1 decoder; they are skipped.
//
//   File (recognised by)                  Puzzles
//   resources.assets (serialized, v9)     158 nonograms across 15 exhibit rooms
//          (162 built-ins – 4 ETC_RGB4 portraits)
//
// No mega-picross and no color-picross: the rule is purely “fill the non-white cells”.

import { registerSetImporter, GameFiles } from './index';
import { Pack, PackLevel, Text } from '../format';
import { serializedFiles, readSerialized } from '../../rom/unity';
import { objectName, textureSize, gridFromTexture } from '../../rom/unity-texture';
import { ldstrLiterals } from '../../rom/dotnet';

interface RoomDef { id: string; title: string; paintings: Array<{ file: string; title: string }> }

/**
 * The exhibit rooms, read from the game's code: RoomsInfo loads a path "Paintings/<NNN><room>/" and then, per
 * painting, its texture name and its display title as two string literals. The literals of one room follow
 * each other closely in the code; a long gap ends the last room.
 */
function roomsFromCode(dll: Uint8Array): RoomDef[] {
  const lits = ldstrLiterals(dll);
  const rooms: RoomDef[] = [];
  for (let i = 0; i < lits.length; i++) {
    const m = /^Paintings\/\d{3}(.+)\/$/.exec(lits[i].text);
    if (!m) continue;
    const room: RoomDef = { id: slug(m[1]), title: m[1], paintings: [] };
    let j = i + 1;
    while (j + 1 < lits.length && lits[j].at - lits[j - 1].at < 0x80 && lits[j + 1].at - lits[j].at < 0x80 && !/^Paintings\//.test(lits[j].text) && !/^Paintings\//.test(lits[j + 1].text)) {
      room.paintings.push({ file: lits[j].text, title: lits[j + 1].text });
      j += 2;
    }
    if (room.paintings.length) rooms.push(room);
    i = j - 1;
  }
  return rooms;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const WHITE = 250; // near-white only counts as empty; the art uses light beige/gray fills

registerSetImporter({
  // the packs' short codes for the puzzle ids players see ("PIB#12"): never change or reuse one
  codes: { 'steam-paint-it-back': 'PIB' },
  name: 'Paint it Back (Steam)',
  version: 3, // 2: flip the texture; Unity stores the bottom row first. 3: pixels from the image array itself (20 small pictures were shifted)
  find(names) {
    // this game's Unity player data, not every resources.assets (Picross S uses that name too)
    return names.filter(n => /(?:^|\/)(?:pib_Data|Paint it Back_Data)\/resources\.assets$/i.test(n))
      .map(n => n.split('/').slice(0, -1).join('/') || '.');
  },
  async read(files: GameFiles, root: string): Promise<Pack[]> {
    const candidates = files.names.filter(n => /resources\.assets$/i.test(n));
    if (!candidates.length) throw new Error('resources.assets not in the picked files.');
    for (const c of candidates) {
      const rootOf = c.split('/').slice(0, -1).join('/') || '.';
      if (rootOf !== root && rootOf !== '.') continue;
      const data = await files.get(c);
      if (!data) continue;
      const dllName = files.names.find(n => n === (rootOf === '.' ? '' : rootOf + '/') + 'Managed/Assembly-CSharp.dll');
      const dll = dllName ? await files.get(dllName) : null;
      if (!dll) throw new Error('Pick the whole game folder: the rooms are read from Managed/Assembly-CSharp.dll.');
      const rooms = roomsFromCode(dll);
      if (rooms.length < 5) throw new Error('The exhibit rooms were not found in Assembly-CSharp.dll.');
      try { return [await readPack(data, rooms)]; } catch { /* try the next candidate */ }
    }
    throw new Error('Paint it Back resources.assets could not be read.');
  },
});

function readPack(data: Uint8Array, ROOMS: RoomDef[]): Pack {
  const sf = serializedFiles(data);
  // index textures by normalized title (last occurrence wins; names are fairly unique)
  const tex = new Map<string, { o: any; w: number; h: number; fmt: number; complete?: number }>();
  for (const f of sf.files) {
    for (const o of readSerialized(f)) {
      if (o.classId !== 28) continue;                    // Texture2D
      const n = objectName(o); if (!n) continue;
      const t = textureSize(o); if (!t) continue;
      tex.set(norm(n), { o, w: t.w, h: t.h, fmt: t.format, complete: t.complete });
    }
  }
  const skipped: string[] = [];
  const levels: PackLevel[] = ROOMS.map((room, i) => {
    const puzzles: PackLevel['puzzles'] = [];
    for (const { file, title } of room.paintings) {
      const e = tex.get(norm(file)) ?? tex.get(norm(title));
      if (!e) { skipped.push(title); continue; }
      // ETC-compressed textures (a few portraits) can't be decoded: gridFromTexture returns null for them
      const rows = gridFromTexture(e.o, e.w, e.h, e.fmt, e.complete, WHITE, true);
      if (!rows) { skipped.push(title); continue; }
      const id = `pib-${room.id}-${i}-${slug(title)}`;
      puzzles.push({ id, width: e.w, height: e.h, rows: rows.map(r => r.map(c => c ? '#' : '.').join('')), name: { en: title } });
    }
    return {
      id: `pib-${room.id}`,
      title: { en: room.title } as Text,
      group: 'paint-it-back',
      groupTitle: { en: 'Paint it Back' } as Text,
      rules: 'normal' as const,
      unlockAfter: i === 0 ? undefined : 1,
      puzzles,
    };
  }).filter(l => l.puzzles.length);

  // report the counts in a comment-friendly way: the skipped list is not part of the pack schema,
  // so it is exposed as a source-level `year`-free debug note via a one-off file scan comment not
  // stored in the pack. We simply log it.
  if (skipped.length) console.warn(`[Paint it Back] skipped ${skipped.length}: ${skipped.join('; ')}`);

  return {
    format: 'momogram-pack',
    version: 1,
    id: 'steam-paint-it-back',
    title: { en: 'Paint it Back' },
    source: {
      game: 'Paint it Back', platform: 'Steam', developer: 'Dizzy! Entertainment',
    },
    theme: {
      palette: {
        accent: '#b4944a',  // gallery brass
        fill: '#3a2f28',    // deep gallery frame brown
        bg: '#efe8dc',      // canvas cream
        style: 'stone',
        grid: '#bfb199',
        clue: '#2c2319',
        cursor: '#c9a227',
      },
    },
    levels,
  };
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}
