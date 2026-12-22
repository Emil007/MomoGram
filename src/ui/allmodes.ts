// The "all modes" medal: a picture solved in every mode it can be played in. A picture with a single mode has none.
import { t } from '../i18n';
import { Pack } from '../packs/format';
import { ALL_MODES, Mode, modeOf, solvedPuzzles } from '../store';
import * as Sync from '../sync';
import { h, storedPacks, viewOf } from '../app';

const base = (pz: string) => pz.replace(/@[a-z]+$/, '');

/** how many modes each picture of a game is in: worked out once per game, when it is first asked for */
const counted = new WeakMap<Pack, Map<string, number>>();
function modesIn(pack: Pack): Map<string, number> {
  let n = counted.get(pack);
  if (!n) {
    counted.set(pack, n = new Map());
    for (const k of ALL_MODES) {
      const ids = new Set(viewOf(pack, k).levels.flatMap(lv => lv.puzzles.map(z => base(z.id))));
      for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1);
    }
  }
  return n;
}

export interface ModeTally { /** solved in n of all modes (all: 0 when the game isn't on this device) */ of(pack: string, pz: string): { n: number; all: number }; /** pictures solved in all their modes */ full: number }

/** a player's pictures and the modes they are solved in (yours from this device, others' from the server's best times) */
export function modeTally(name: string, self: boolean): ModeTally {
  const packs = new Map(storedPacks().map(p => [p.id, p])), solved = new Map<string, Set<Mode>>();
  const add = (pack: string, pz: string) => { const k = pack + '/' + base(pz); let x = solved.get(k); if (!x) solved.set(k, x = new Set()); x.add(modeOf(pz)); };
  if (self) { for (const k of ALL_MODES) for (const [pid, pz] of solvedPuzzles(k)) add(pid, pz); }
  else for (const [key, l] of Object.entries(Sync.scores()?.best ?? {})) if (l.some(x => x[0] === name)) { const i = key.indexOf('/'); add(key.slice(0, i), key.slice(i + 1)); }
  const of = (pack: string, pz: string) => {
    const p = packs.get(pack), all = p ? modesIn(p).get(base(pz)) ?? 0 : 0;
    return { n: Math.min(all, solved.get(pack + '/' + base(pz))?.size ?? 0), all };
  };
  let full = 0;
  for (const [k, x] of solved) if (x.size > 1) { const i = k.indexOf('/'), c = of(k.slice(0, i), k.slice(i + 1)); if (c.all > 1 && c.n === c.all) full++; }
  return { of, full };
}
export const allModesMedal = () => h('span', { class: 'medal allmodes', title: t('allModesHelp') });
/** "7/10": solved in so many of a picture's modes; all of them: with the medal */
export const modesChip = (n: number, all: number) => h('span', { class: 'sr-modes' + (n === all ? ' full' : ''), title: t('modesSolvedHelp') }, n === all ? allModesMedal() : null, `${n}/${all}`);
