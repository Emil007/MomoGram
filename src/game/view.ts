// Canvas view of a puzzle: clues pinned to the edges, zoom/pan for large grids, mouse/touch/keyboard/gamepad input.
import type { Tok, Variant } from './variants';
import { bandSlots } from './mega';
import { Board, CROSS, EMPTY, FILL, MARK, Cell, blank } from './board';
import { inkOn } from './color';

export type Tool = 'fill' | 'cross' | 'mark';

export interface ViewEvents {
  onChange(result: 'ok' | 'mistake'): void;
  onStroke?(): void;
  /** a tap beside the puzzle (not on its grid or clues), with the whole board in view */
  onFree?(): void;
  /** a torus board was rolled */
  onRoll?(): void;
}

export interface Theme {
  bg: string; grid: string; grid5: string; cell: string; cellDither: string; fill: string; fillDither: string; trialFill: string; cross: string; mistake: string; mark?: string;
  clueBg: string; clueBgAlt: string; clue: string; clueOutline: string; clueDone: string; hl: string; cursor: string; hint: string; roulette: string; outline: string;
  // ---- shape of the board (a game's skin); left out: MomoGram's own look
  /** clue areas: fading stripes on every other line (default), full stripes (clueBg / clueBgAlt), or flat with
   *  a line every 5 like the grid */
  clueBands?: 'fade' | 'stripes' | 'flat';
  /** background of the clue areas when flat (and of every other line, if set) */
  clueArea?: string; clueAreaAlt?: string;
  /** empty cells: dithered (default), plain, or bevelled (light top left, dark bottom right) */
  cellStyle?: 'dither' | 'solid' | 'bevel';
  /** filled cells: dithered (default), plain, an inset square, bevelled, or a glossy block */
  fillStyle?: 'dither' | 'solid' | 'inset' | 'bevel' | 'gloss';
  /** light and dark edge colours for bevelled cells / filled cells */
  cellBevel?: [string, string]; fillBevel?: [string, string];
  /** distance of the cross from the cell edge, as a share of the cell */
  crossMargin?: number;
  /** the cursor line's clue background (flat clue areas) */
  clueFocusBg?: string;
  /** cross lines: width as a share of the cell, and their ends */
  crossWidth?: number; crossCap?: CanvasLineCap;
  /** guide line width every 5 cells, as a share of the cell */
  grid5Width?: number;
  /** cursor box: a single colour instead of black and white */
  cursorBox?: string;
  /** clue numbers: font weight and family */
  clueFont?: string;
  /** the game's own board graphics (pack theme skin): drawn instead of the shapes above where present */
  sprites?: Sprites | null;
}

/** one picture of a skin, ready to draw */
/** tint: a white picture drawn in a colour of the board (white digits always are; others when the skin says so) */
export interface Sprite { img: CanvasImageSource; w: number; h: number; tint?: boolean }
/**
 * A game's board graphics: filled cell, ✕, mark and cursor as drawn on a cell of `cell` pixels, and its digits
 * (number → picture) for normal clues (n), solved ones (d) and those on the cursor's line (c).
 */
export interface Sprites {
  cell: number; fill?: Sprite; cross?: Sprite; mark?: Sprite; cursor?: Sprite;
  /** white pictures, drawn in the board's colours (✕ in the cross colour, digits in the clue colours …) */
  tint?: boolean;
  digits?: { n: Map<number, Sprite>; d: Map<number, Sprite>; c: Map<number, Sprite> };
}

// MomoGram's own sky-blue look: striped clue bands, dithered cells, orange 5-cell guides
const THEME: Theme = {
  bg: '#ffffff', grid: '#9fd6f2', grid5: '#f39a2c', cell: '#dff3fd', cellDither: '#cfecfb', fill: '#2b9fe0', fillDither: '#2291d2',
  trialFill: '#f0a040', cross: '#7cc4ea', mistake: '#e04040',
  clueBg: '#b5e3fa', clueBgAlt: '#b5e3fa', clue: '#1d2a36', clueOutline: '#ffffff', clueDone: '#a9b7c2',
  hl: 'rgba(255, 196, 70, 0.42)', cursor: '#f08a10', hint: '#1565e0', roulette: 'rgba(240, 140, 30, 0.5)', outline: '#1a1a1a',
};

export class BoardView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  board: Board;
  tool: Tool = 'fill';
  /** colour puzzles: the colour the fill tool paints with */
  color = 0;
  private ev: ViewEvents;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  // camera: cell size and scroll offset (in css px, of the grid area)
  private cell = 20;
  /** the size of a cell on screen now, in CSS pixels (play recordings) */
  get cellPx() { return this.cell; }
  private fitCell = 20;
  private scrollX = 0;
  private scrollY = 0;
  private clueW = 0;
  private clueH = 0;
  private padX = 0;
  private padY = 0;
  cursorX = 0;
  cursorY = 0;
  showCursor = false;
  private mistakeFlash = new Map<number, number>();
  /** mark every wrong cell (a fill outside the picture, a ✕ on it) while this is on */
  showWrong = false;
  /** lines a tutorial points at (drawn like the cursor's row and column) */
  focus: { rows: number[]; cols: number[] } | null = null;
  // stroke state
  // px, py, touch: where and how it began (a finger must really move before the stroke leaves its first cell)
  private stroke: null | { x0: number; y0: number; axis: 0 | 1 | 2; value: Cell; erase: Cell; eraseColor: number; pointer: number;
    px: number; py: number; touch: boolean } = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: null | { d: number; cell: number; cx: number; cy: number; sx: number; sy: number; gx?: number; gy?: number } = null;
  private raf = 0;
  private dirty = true;
  /**
   * Torus puzzles: the board can be rolled around (the numbers and cells move together, the puzzle stays the same):
   * `rollX` / `rollY` are the board column / row shown first. The player drags the column numbers sideways or the row
   * numbers up and down; a double tap on them rolls back. Everything is stored in board coordinates.
   */
  rollX = 0;
  rollY = 0;
  /** where a torus puzzle starts (and a double tap rolls back to): shifted, so the picture's own position isn't given away */
  private startX = 0;
  private startY = 0;
  private rolling: null | { axis: 'x' | 'y' | 'xy'; start: number; from: number; pointer: number; moved: boolean; sy?: number; fromY?: number } = null;
  /** beside the grid: a tap switches the tool; held a moment and dragged, it rolls a torus board */
  private hold: null | { pointer: number; x: number; y: number; timer: number } = null;
  private get tor() { return this.board.torus; }
  /** shown column / row → board column / row, and back */
  private bx(x: number) { return this.tor ? (x + this.rollX) % this.board.w : x; }
  private by(y: number) { return this.tor ? (y + this.rollY) % this.board.h : y; }
  private sx(x: number) { return this.tor ? (x - this.rollX + this.board.w) % this.board.w : x; }
  private sy(y: number) { return this.tor ? (y - this.rollY + this.board.h) % this.board.h : y; }
  /** roll the torus board: the cells move dx columns right, dy rows down (keyboard and gamepad) */
  roll(dx: number, dy: number) {
    if (!this.tor) return;
    const b = this.board;
    this.rollX = ((this.rollX - dx) % b.w + b.w) % b.w;
    this.rollY = ((this.rollY - dy) % b.h + b.h) % b.h;
    b.rec?.('o', this.rollX, this.rollY);
    this.dirty = true;
    this.ev.onRoll?.();
  }
  resetRoll() {
    if (this.rollX === this.startX && this.rollY === this.startY) return;
    this.rollX = this.startX; this.rollY = this.startY;
    this.board.rec?.('o', this.rollX, this.rollY); this.dirty = true; this.ev.onRoll?.();
  }
  /**
   * A torus puzzle's start: rolled by an amount from `seed` (the puzzle's id), the same for every player but different
   * for every puzzle, never 0 (the picture's own position would show where the edges are).
   */
  startRoll(seed: string) {
    if (!this.tor) return;
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    h >>>= 0;
    const b = this.board;
    this.startX = this.rollX = b.w > 1 ? 1 + (h % (b.w - 1)) : 0;
    this.startY = this.rollY = b.h > 1 ? 1 + ((h >>> 12) % (b.h - 1)) : 0;
    this.dirty = true;
  }
  /** Torus: the strips beside the grid (right, below) that show the cells on the other side of the edge */
  private get ghost() { return this.tor && !this.zoomed ? Math.max(5, Math.round(this.cell * 0.32)) : 0; }

  constructor(canvas: HTMLCanvasElement, board: Board, ev: ViewEvents) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.board = board;
    this.ev = ev;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    // iOS doesn't always honour touch-action: a drag on the board could still scroll the page under it (seen in the
    // home-screen web app: the whole game slid up under the status bar). Cancelling the touches stops that; the
    // pointer events above still arrive.
    const noScroll = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    canvas.addEventListener('touchstart', noScroll, { passive: false });
    canvas.addEventListener('touchmove', noScroll, { passive: false });
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.dirty || this.mistakeFlash.size) this.draw(); };
    loop();
  }

  destroy() { cancelAnimationFrame(this.raf); }
  private theme: Theme = { ...THEME };
  /** colours of the pack's original game (null = MomoGram's own) */
  setTheme(t: Partial<Theme> | null) { this.theme = { ...THEME, ...(t ?? {}) }; this.inkCache.clear(); this.dirty = true;
    // (the numbers' width can differ: room for the clues again)
    if (this.cssW) this.layout(!this.zoomed); }

  /** a skin picture on the cell at px, py (cs wide): scaled like the cell, centred on it; pixel art stays sharp */
  private sprite(sp: Sprite, px: number, py: number, cs: number, color?: string) {
    // (a picture bigger than the design's cell is shrunk to fit: nothing reaches over the grid lines)
    const sc = cs / Math.max(this.theme.sprites!.cell, sp.w, sp.h), w = sp.w * sc, h = sp.h * sc;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = sc < 1.5;
    ctx.drawImage(color ? this.tinted(sp, color) : sp.img, px + (cs - w) / 2, py + (cs - h) / 2, w, h);
    ctx.imageSmoothingEnabled = true;
  }
  /** a white skin picture in a colour (made once per colour) */
  private tints = new WeakMap<Sprite, Map<string, CanvasImageSource>>();
  tinted(sp: Sprite, color: string): CanvasImageSource {
    if (!(sp.tint ?? this.theme.sprites?.tint)) return sp.img;
    let m = this.tints.get(sp);
    if (!m) this.tints.set(sp, m = new Map());
    let c = m.get(color);
    if (!c) {
      const cv = document.createElement('canvas'); cv.width = sp.w; cv.height = sp.h;
      const g = cv.getContext('2d')!;
      g.drawImage(sp.img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, sp.w, sp.h);
      m.set(color, c = cv);
    }
    return c;
  }
  /** logic hints: clue numbers turn blue when their line allows a new deduction (like the 3DS / Switch games) */
  logicHints = false;
  /** only the row clues are shown (lessons about one line: the columns would give the answer away) */
  rowsOnly = false;
  private spin: { row: number; col: number; flash: boolean } | null = null;
  get spinning() { return !!this.spin; }

  /** Hint roulette: a row and a column spin, slow down and stop on the target. */
  roulette(targetRow: number, targetCol: number, onTick?: () => void): Promise<void> {
    const b = this.board;
    return new Promise(res => {
      const steps = 22 + Math.floor(Math.random() * 6);
      let k = 0;
      // start so that the last step lands on the target
      const r0 = ((targetRow - steps) % b.h + b.h * 100) % b.h, c0 = ((targetCol - steps * 3) % b.w + b.w * 100) % b.w;
      const step = () => {
        k++;
        this.spin = { row: (r0 + k) % b.h, col: (c0 + k * 3) % b.w, flash: false };
        this.dirty = true;
        onTick?.();
        if (k < steps) setTimeout(step, 35 + Math.pow(k / steps, 3) * 260);
        else {
          let f = 0;
          const blink = () => {
            f++;
            this.spin = f % 2 ? { row: targetRow, col: targetCol, flash: true } : { row: targetRow, col: targetCol, flash: false };
            this.dirty = true;
            if (f < 5) setTimeout(blink, 140); else { this.spin = null; this.dirty = true; res(); }
          };
          setTimeout(blink, 200);
        }
      };
      step();
    });
  }
  get width() { return this.cssW; }
  get height() { return this.cssH; }
  invalidate() { this.dirty = true; }

  resize(w: number, h: number) {
    this.dpr = window.devicePixelRatio || 1;
    this.cssW = w; this.cssH = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.layout(true);
  }

  /** the colour behind the clues of a line (stripes alternate; the cursor's line may have a bar) */
  private clueBgOf(line: number, cue: number): string {
    const T = this.theme;
    // (the cursor's bar is often see-through: what the eye gets is the bar over the stripe)
    if (line === cue) return over(T.clueFocusBg ?? T.hl, this.clueBgOf(line, -9));
    if (T.clueBands === 'stripes') return line % 2 === 0 ? T.clueBg : T.clueBgAlt;
    if (T.clueBands === 'flat') return (line % 2 ? T.clueAreaAlt : undefined) ?? T.clueArea ?? T.bg;
    return line % 2 === 0 ? T.clueBg : T.bg;
  }
  private inkCache = new Map<string, string>();
  /** a puzzle colour that hardly shows on the empty cells or the clue stripes (white on white) */
  private faint(c: string): boolean {
    const T = this.theme, k = 'F' + c;
    let v = this.inkCache.get(k);
    if (v === undefined) {
      v = [T.cell, T.clueBg, T.clueBgAlt, T.bg].some(bg => bg && contrastOf(c, bg) < 1.3) ? '1' : '';
      this.inkCache.set(k, v);
    }
    return v === '1';
  }
  /** a grid line that can be told from the cells (1.35:1 at least: faint designs stay faint, invisible ones don't) */
  private line(color: string, cell: string): string {
    const k = 'L' + color + cell;
    let v = this.inkCache.get(k);
    if (!v) { v = readable(color, cell, 1.35); this.inkCache.set(k, v); }
    return v;
  }
  /**
   * A clue colour on its stripe. Open numbers at least 5.5:1 (some games' colours don't give that on every stripe:
   * dark olive, stone, a mid blue-grey: then towards black or white, whichever gets further). Greyed-out (done)
   * numbers on the open numbers' side of the stripe but much nearer the stripe, by lightness as the eye sees it
   * (CIE L*): a third of the way from the stripe to the open numbers, at least 14 L* off the stripe, in the done
   * colour's own hue. (By contrast ratios alone, done numbers on a mid-tone stripe, light green say, came out
   * nearly as dark as the open ones.)
   */
  private ink(color: string, bg: string, done = false): string {
    const k = color + bg + done;
    let v = this.inkCache.get(k);
    if (!v) {
      if (done) {
        const open = readable(this.theme.clue, bg, 5.5);
        v = doneInk(color, open, bg);
      } else v = readable(color, bg, 5.5);
      this.inkCache.set(k, v);
    }
    return v;
  }

  /** the places a number takes in a row's clue: the games' own digits can be much wider than the plain font's (a place is
   *  1.03 of the font's height, the gap to the next number about 0.4 of it) */
  private numPlaces = (n: number): number => {
    const ds = this.theme.sprites?.digits?.n;
    if (!ds) return textPlaces(n);
    const w = (v: number) => { const g = ds.get(v); return g ? g.w / g.h * 0.95 : undefined; };
    const parts = w(n) === undefined && n > 9 ? [...String(n)].map(c => w(+c)) : [w(n)];
    if (parts.some(x => x === undefined)) return textPlaces(n);
    return Math.max(1, (parts.reduce<number>((a, x) => a + x!, 0) + (parts.length - 1) * 0.04 + 0.42) / 1.03);
  };

  private maxClues() {
    const b = this.board;
    // a pair of lines (Mega) needs one place per slot of its clue
    const len = (band: ReturnType<Board['rowBand']>, c: number[], wide: boolean) => (band ? slotUnits(bandSlots(band), wide ? this.numPlaces : null).total : wide ? numUnits(c, this.numPlaces).total : c.length);
    if (b.variant) return { r: Math.max(1, ...b.variant.rowTok.map(t => tokUnits(t, b.variant!.letters, this.numPlaces).total)), c: this.rowsOnly ? 0 : Math.max(1, ...b.variant.colTok.map(t => t.length)) };
    if (b.color) return { r: Math.max(1, ...b.rowColorClues.map(l => numUnits(l.map(q => q.n), textPlaces).total)), c: this.rowsOnly ? 0 : Math.max(1, ...b.colColorClues.map(l => l.length)) };
    return { r: Math.max(1, ...b.rowClues.map((c, y) => len(b.rowBand(y), c, true))), c: this.rowsOnly ? 0 : Math.max(1, ...b.colClues.map((c, x) => len(b.colBand(x), c, false))) };
  }

  /** Fit the whole puzzle; on small screens the cell size is clamped and the view becomes pannable. */
  private layout(reset: boolean) {
    const { r, c } = this.maxClues();
    const b = this.board;
    // clue numbers are ~0.62 (wide) / 0.66 (tall) of a cell, but never larger than 26 px each
    // leave room for the outer frame
    const W = this.cssW - 10, H = this.cssH - 10;
    const gh = this.board.torus ? 0.32 : 0;
    // (the gap between clues and grid is about 0.32 cell + 4 px, the frame round the grid 0.1 cell)
    let fit = Math.min(W / (b.w + r * 0.62 + 0.42 + gh), H / (b.h + c * 0.66 + 0.42 + gh));
    // capped clue numbers: their width and the gap's 13 px are fixed, the gap's and the frame's 0.1 cell each grow
    if (fit * 0.62 > 26) fit = Math.min((W - r * 26 - 13) / (b.w + 0.2 + gh), (H - c * 28 - 13) / (b.h + 0.2 + gh));
    this.fitCell = Math.max(6, Math.floor(fit));
    if (reset) this.cell = this.fitCell;
    this.updateClueArea();
    this.clampScroll();
    this.dirty = true;
    this.onLayout?.();
  }

  /** Height the whole puzzle needs when it is fitted to `width` (portrait layout gives the rest to the top screen). */
  naturalHeight(width: number): number {
    const { r, c } = this.maxClues();
    const b = this.board;
    const gh = b.torus ? 0.32 : 0;
    let fit = width / (b.w + r * 0.62 + 0.42 + gh);
    if (fit * 0.62 > 26) fit = (width - r * 26 - 13) / (b.w + 0.2 + gh);
    const cell = Math.max(6, Math.floor(fit));
    const cc = Math.max(cell, 14);
    const clueH = Math.ceil(c * Math.min(cc * 0.66, 28) + Math.min(cc * 0.3, 10));
    return clueH + b.h * cell + Math.max(2, cell / 10) + 4 + (b.torus ? Math.max(5, Math.round(cell * 0.32)) : 0);
  }

  private updateClueArea() {
    const { r, c } = this.maxClues();
    const cc = Math.max(this.cell, 14);
    const gap = Math.max(2, cc / 10) + Math.max(4, Math.min(cc * 0.22, 9)) + 4;
    this.clueW = Math.ceil(r * Math.min(cc * 0.62, 26) + gap);
    this.clueH = this.rowsOnly ? 4 : Math.ceil(c * Math.min(cc * 0.66, 28) + gap);
  }

  get zoomed() { return this.cell > this.fitCell + 0.5; }
  /** how far zoom goes: 64 px cells, or twice the fitted size where cells are big already (tablets: the button
   *  always does something) */
  private get maxCell() { return Math.max(64, this.fitCell * 2); }

  /** the clue corner (top-left), where the tool pad sits */
  cornerRect() { return { x: this.padX, y: this.padY, w: this.clueW, h: this.clueH }; }
  /** visible part of the grid, in cells (for the zoom frame on the top screen) */
  visibleCells() {
    const b = this.board, cs = this.cell;
    const vw = this.cssW - this.padX * 2 - this.clueW, vh = this.cssH - this.padY * 2 - this.clueH;
    return { x: Math.max(0, this.scrollX / cs), y: Math.max(0, this.scrollY / cs), w: Math.min(b.w, vw / cs), h: Math.min(b.h, vh / cs) };
  }
  onLayout: (() => void) | null = null;
  /** length of the current drag, shown in a bubble */
  private dragLen = 0;
  private dragAt: { x: number; y: number } | null = null;

  setZoom(cell: number, cx = this.cssW / 2, cy = this.cssH / 2) {
    const old = this.cell;
    const nc = Math.max(this.fitCell, Math.min(this.maxCell, cell));
    // keep the grid point under (cx,cy) fixed
    const gx = (cx - this.padX - this.clueW + this.scrollX) / old, gy = (cy - this.padY - this.clueH + this.scrollY) / old;
    this.cell = nc;
    this.updateClueArea();
    this.clampScroll();
    this.scrollX = gx * nc - (cx - this.padX - this.clueW);
    this.scrollY = gy * nc - (cy - this.padY - this.clueH);
    this.clampScroll();
    this.dirty = true;
  }

  /** move the zoomed view (zoom button held and moved like a joystick) */
  panBy(dx: number, dy: number) {
    this.scrollX += dx; this.scrollY += dy;
    this.clampScroll();
    this.dirty = true;
  }

  toggleZoom() {
    if (this.zoomed) this.setZoom(this.fitCell);
    else {
      const target = Math.max(28, this.fitCell * 2);
      const cx = this.padX + this.clueW + (this.sx(this.cursorX) + 0.5) * this.cell - this.scrollX;
      const cy = this.padY + this.clueH + (this.sy(this.cursorY) + 0.5) * this.cell - this.scrollY;
      this.setZoom(target, cx, cy);
    }
  }

  private clampScroll() {
    const b = this.board;
    // the frame round the grid is part of the picture: scrolled to the end it shows, unscrolled it fits
    const fw = Math.max(2, this.cell / 10);
    const maxX = Math.max(0, b.w * this.cell + fw - (this.cssW - this.clueW));
    const maxY = Math.max(0, b.h * this.cell + fw - (this.cssH - this.clueH));
    this.scrollX = Math.max(0, Math.min(maxX, this.scrollX));
    this.scrollY = Math.max(0, Math.min(maxY, this.scrollY));
    // centre the whole puzzle (clues + grid) when it is smaller than the view
    this.padX = Math.max(0, Math.floor((this.cssW - this.clueW - b.w * this.cell - fw - this.ghost) / 2));
    // horizontally centred; vertically close to the top screen (thumb reach on phones), centred on wide screens
    const freeY = Math.max(0, this.cssH - this.clueH - b.h * this.cell - fw - this.ghost);
    this.padY = Math.floor(freeY / 2);
    this.onLayout?.();
  }

  private ensureVisible(x: number, y: number) {
    const gx = x * this.cell - this.scrollX, gy = y * this.cell - this.scrollY;
    const vw = this.cssW - this.clueW, vh = this.cssH - this.clueH;
    if (gx < 0) this.scrollX += gx;
    if (gx + this.cell > vw) this.scrollX += gx + this.cell - vw;
    if (gy < 0) this.scrollY += gy;
    if (gy + this.cell > vh) this.scrollY += gy + this.cell - vh;
    this.clampScroll();
  }

  /** a tap just beside the grid's right or bottom edge (within half a cell, at most 14 px: big cells of a small
   *  puzzle would leave hardly any room beside it for the tool switch): the edge cell */
  private edgeCell(px: number, py: number): { x: number; y: number } | null {
    if (this.zoomed) return null;
    const gx = px - this.padX - this.clueW, gy = py - this.padY - this.clueH, b = this.board, lim = Math.min(this.cell * 0.5, 14);
    if (gx < 0 || gy < 0 || gx > b.w * this.cell + lim || gy > b.h * this.cell + lim) return null;
    return { x: Math.min(b.w - 1, Math.floor(gx / this.cell)), y: Math.min(b.h - 1, Math.floor(gy / this.cell)) };
  }
  private cellAt(px: number, py: number): { x: number; y: number } | null {
    px -= this.padX; py -= this.padY;
    const gx = px - this.clueW + this.scrollX, gy = py - this.clueH + this.scrollY;
    if (px < this.clueW || py < this.clueH) return null;
    const x = Math.floor(gx / this.cell), y = Math.floor(gy / this.cell);
    if (x < 0 || y < 0 || x >= this.board.w || y >= this.board.h) return null;
    return { x, y };
  }

  private local(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** when a pen last touched or hovered: a hand resting on the screen meanwhile must not paint */
  private penAt = -1e9;
  /** an active pen's side button: 'hold' = the other tool while held, 'toggle' = each press switches the tool */
  penButton: 'hold' | 'toggle' = 'hold';
  private down(e: PointerEvent) {
    if (e.pointerType === 'pen') this.penAt = performance.now();
    else if (e.pointerType === 'touch' && performance.now() - this.penAt < 1500) return; // palm while writing
    if (this.showWrong) { this.showWrong = false; this.dirty = true; } // one look at the mistakes, then the next touch plays normally
    if (this.spin) return; // no marks while the hint roulette spins
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      // second finger: cancel the stroke, start pinch / pan
      if (this.stroke) { this.board.rec?.('X'); this.board.undo(); this.stroke = null; this.dirty = true; }
      this.board.rec?.('z');
      const [a, b] = [...this.pointers.values()];
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      // the grid point between the fingers stays between them while they move apart, together or around
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cell: this.cell, cx, cy, sx: this.scrollX, sy: this.scrollY,
        gx: (cx - this.padX - this.clueW + this.scrollX) / this.cell, gy: (cy - this.padY - this.clueH + this.scrollY) / this.cell };
      return;
    }
    if (this.pointers.size > 2) return;
    // torus: a finger or the mouse on the numbers rolls the board
    if (this.tor && (e.button === 0 || e.pointerType !== 'mouse')) {
      const qx = p.x - this.padX, qy = p.y - this.padY, b = this.board;
      const onCols = qy >= 0 && qy < this.clueH && qx >= this.clueW && qx < this.clueW + b.w * this.cell;
      const onRows = qx >= 0 && qx < this.clueW && qy >= this.clueH && qy < this.clueH + b.h * this.cell;
      if (onCols || onRows) {
        this.rolling = onCols ? { axis: 'x', start: p.x, from: this.rollX, pointer: e.pointerId, moved: false } : { axis: 'y', start: p.y, from: this.rollY, pointer: e.pointerId, moved: false };
        return;
      }
    }
    // middle mouse: pan
    if (e.button === 1) { this.board.rec?.('z'); this.pinch = { d: 0, cell: this.cell, cx: p.x, cy: p.y, sx: this.scrollX, sy: this.scrollY }; return; }
    // beside the puzzle: a free tap (quick tool switch). A tap up to half a cell beside the grid's edge still means the
    // edge cell (a slightly missed tap must not switch the tool). On a torus board, holding there and dragging rolls it.
    const bx = p.x - this.padX, by = p.y - this.padY, slack = Math.min(this.cell * 0.5, 14);
    // a tap on the numbers (or the corner between them) switches the tool too
    const onClues = (bx >= 0 && bx < this.clueW) || (by >= 0 && by < this.clueH);
    const beside = onClues || bx < 0 || by < 0 || bx > this.clueW + this.board.w * this.cell + slack || by > this.clueH + this.board.h * this.cell + slack;
    if (!this.zoomed && beside && (e.button === 0 || e.pointerType !== 'mouse')) {
      if (this.tor) {
        const pointer = e.pointerId;
        this.hold = { pointer, x: p.x, y: p.y, timer: window.setTimeout(() => {
          if (this.hold?.pointer !== pointer) return;
          // held: from now on the finger rolls the board both ways
          this.rolling = { axis: 'xy', start: this.hold.x, sy: this.hold.y, from: this.rollX, fromY: this.rollY, pointer, moved: false };
          this.hold = null;
          this.canvas.style.cursor = 'grabbing';
          navigator.vibrate?.(12);
        }, 280) };
        return;
      }
      if (this.ev.onFree) { this.ev.onFree(); return; }
    }
    const c = this.cellAt(p.x, p.y) ?? this.edgeCell(p.x, p.y);
    // zoomed in: dragging on the clues or beside the grid moves the view (one finger / left mouse button)
    if (!c) { if (this.zoomed) { this.board.rec?.('z'); this.pinch = { d: 0, cell: this.cell, cx: p.x, cy: p.y, sx: this.scrollX, sy: this.scrollY }; } return; }
    this.showCursor = false;
    // the other tool with a mouse's right button, or a pen's side button (held, or one press switches: Options)
    const barrel = e.pointerType === 'pen' && (e.button === 2 || (e.buttons & 2) !== 0);
    if (barrel && this.penButton === 'toggle') { this.ev.onFree?.(); return; }
    const other = (e.button === 2 && e.pointerType === 'mouse') || barrel;
    const tool: Tool = other ? (this.tool === 'fill' ? 'cross' : 'fill') : this.tool;
    // c is where it is shown; the board's own cell (rolled torus board) for everything else
    const X = this.bx(c.x), Y = this.by(c.y);
    const cur = this.board.at(X, Y);
    const value = this.valueAt(tool, X, Y);
    if (value === null) return;
    this.board.rec?.('s', (e.pointerType || '?')[0], X, Y, tool[0], e.button);
    this.board.pushUndo();
    this.stroke = { x0: c.x, y0: c.y, axis: 0, value, erase: cur, eraseColor: this.board.colorAt(X, Y), pointer: e.pointerId,
      px: p.x, py: p.y, touch: e.pointerType !== 'mouse' };
    this.cursorX = X; this.cursorY = Y;
    this.paint(c.x, c.y);
    e.preventDefault();
  }

  private move(e: PointerEvent) {
    const p = this.local(e);
    // a pen above the screen: the cell under it is shown (and a resting palm stays ignored)
    if (e.pointerType === 'pen') {
      this.penAt = performance.now();
      if (!e.buttons && !this.stroke) {
        const c = this.cellAt(p.x, p.y);
        if (c) { const X = this.bx(c.x), Y = this.by(c.y); if (X !== this.cursorX || Y !== this.cursorY || !this.showCursor) { this.cursorX = X; this.cursorY = Y; this.showCursor = true; this.dirty = true; } }
        return;
      }
    }
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    const hd = this.hold;
    // moved before the hold took: neither a tap nor a roll
    if (hd && hd.pointer === e.pointerId && Math.hypot(p.x - hd.x, p.y - hd.y) > 10) { clearTimeout(hd.timer); this.hold = null; return; }
    const rl = this.rolling;
    if (rl && rl.pointer === e.pointerId && rl.axis === 'xy') {
      const b = this.board, dx = Math.round((p.x - rl.start) / this.cell), dy = Math.round((p.y - rl.sy!) / this.cell);
      if (dx || dy) rl.moved = true;
      const vx = ((rl.from - dx) % b.w + b.w) % b.w, vy = ((rl.fromY! - dy) % b.h + b.h) % b.h;
      if (vx !== this.rollX || vy !== this.rollY) { this.rollX = vx; this.rollY = vy; this.dirty = true; this.ev.onRoll?.(); }
      return;
    }
    if (rl && rl.pointer === e.pointerId) {
      const n = rl.axis === 'x' ? this.board.w : this.board.h;
      const d = Math.round(((rl.axis === 'x' ? p.x : p.y) - rl.start) / this.cell);
      if (d) rl.moved = true;
      const v = ((rl.from - d) % n + n) % n;
      if (rl.axis === 'x' ? v !== this.rollX : v !== this.rollY) { if (rl.axis === 'x') this.rollX = v; else this.rollY = v; this.dirty = true; this.ev.onRoll?.(); }
      return;
    }
    if (this.pinch) {
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        // stepless: the cell size follows the finger distance exactly
        this.cell = Math.max(this.fitCell, Math.min(this.maxCell, this.pinch.cell * (d / Math.max(1, this.pinch.d))));
        this.updateClueArea();
        this.scrollX = (this.pinch.gx ?? 0) * this.cell - (cx - this.padX - this.clueW);
        this.scrollY = (this.pinch.gy ?? 0) * this.cell - (cy - this.padY - this.clueH);
        this.clampScroll();
        this.dirty = true;
      } else {
        this.scrollX = this.pinch.sx - (p.x - this.pinch.cx);
        this.scrollY = this.pinch.sy - (p.y - this.pinch.cy);
        this.clampScroll();
        this.dirty = true;
      }
      return;
    }
    const s = this.stroke;
    if (!s || s.pointer !== e.pointerId) return;
    const c = this.cellAt(Math.max(this.padX + this.clueW + 1, p.x), Math.max(this.padY + this.clueH + 1, p.y));
    if (!c) return;
    // a tap near the edge of a cell: the finger rolls a few pixels over the line into the next cell, which painted
    // that cell too (a mistake, under the rules). Until it has moved half a cell, a touch stays on its first cell.
    if (s.axis === 0 && s.touch && Math.hypot(p.x - s.px, p.y - s.py) < Math.max(8, this.cell * 0.5)) return;
    // lock to the row or column of the first movement
    if (s.axis === 0 && (c.x !== s.x0 || c.y !== s.y0)) s.axis = Math.abs(c.x - s.x0) >= Math.abs(c.y - s.y0) ? 1 : 2;
    let tx = c.x, ty = c.y;
    if (s.axis === 1) ty = s.y0; else if (s.axis === 2) tx = s.x0;
    // fill every cell between the start and the pointer
    const [a, b] = s.axis === 1 ? [s.x0, tx] : [s.y0, ty];
    const step = a <= b ? 1 : -1;
    for (let i = a; i !== b + step; i += step) {
      if (s.axis === 1) this.paint(i, s.y0); else this.paint(s.x0, i);
      // a caught mistake ended the stroke: the rest of this move must not be painted (one fast swipe jumps many
      // cells in a single event, iOS especially)
      if (this.stroke !== s) break;
    }
    this.cursorX = this.bx(tx); this.cursorY = this.by(ty);
    if (this.zoomed) this.ensureVisible(tx, ty); // follow a stroke that leaves the visible part
    this.dragLen = Math.abs(b - a) + 1;
    // filling: count the whole block in this line the stroke is part of (filled cells already next to it too)
    if (s.value === FILL && this.stroke) {
      const col = (i: number) => s.axis === 1 ? this.board.colorAt(this.bx(i), this.by(s.y0)) : this.board.colorAt(this.bx(s.x0), this.by(i));
      const at0 = (i: number) => s.axis === 1 ? this.board.at(this.bx(i), this.by(s.y0)) : this.board.at(this.bx(s.x0), this.by(i));
      // colour puzzles: only cells of the same colour belong to the block
      const at = (i: number) => (at0(i) === FILL && (!this.board.color || col(i) === this.color) ? FILL : EMPTY);
      const n = s.axis === 1 ? this.board.w : this.board.h;
      let lo = Math.min(a, b), hi = Math.max(a, b);
      if ([...Array(hi - lo + 1)].every((_, k) => at(lo + k) === FILL)) {
        while (lo > 0 && at(lo - 1) === FILL) lo--;
        while (hi < n - 1 && at(hi + 1) === FILL) hi++;
        this.dragLen = hi - lo + 1;
      }
    }
    this.dragAt = { x: p.x, y: p.y };
    this.dirty = true;
  }

  private lifted: Array<() => void> = [];
  /** when no finger (or mouse button) is on the board any more */
  released(): Promise<void> { return this.pointers.size ? new Promise(r => { this.lifted.push(r); }) : Promise.resolve(); }

  private up(e: PointerEvent) {
    this.lift(e);
    if (!this.pointers.size) for (const r of this.lifted.splice(0)) r();
  }

  private lift(e: PointerEvent) {
    const hd = this.hold;
    if (hd && hd.pointer === e.pointerId) {
      // a short tap beside the grid: the quick tool switch
      clearTimeout(hd.timer); this.hold = null; this.pointers.delete(e.pointerId);
      if (e.type !== 'pointercancel') this.ev.onFree?.();
      return;
    }
    const rl = this.rolling;
    if (rl && rl.pointer === e.pointerId) {
      this.rolling = null;
      this.pointers.delete(e.pointerId);
      this.canvas.style.cursor = '';
      if (rl.axis === 'xy') { if (rl.moved) this.board.rec?.('o', this.rollX, this.rollY); return; }
      if (rl.moved) this.board.rec?.('o', this.rollX, this.rollY);
      // a short tap on the numbers: the quick tool switch, as beside the grid
      else if (e.type !== 'pointercancel') this.ev.onFree?.();
      return;
    }
    if (this.dragAt) { this.dragAt = null; this.dragLen = 0; this.dirty = true; }
    this.pointers.delete(e.pointerId);
    // pinch ended with one finger still down: keep moving the view with it
    if (this.pointers.size === 1 && this.pinch && this.pinch.d) {
      const q = [...this.pointers.values()][0];
      this.pinch = { d: 0, cell: this.cell, cx: q.x, cy: q.y, sx: this.scrollX, sy: this.scrollY };
    } else if (this.pointers.size < 2 && this.pinch && this.pinch.d) this.pinch = null;
    if (this.pinch && !this.pinch.d && this.pointers.size === 0) this.pinch = null;
    // the line marks go with the finger: redrawn without them at once (a tap left them on until the next change)
    if (this.stroke && this.stroke.pointer === e.pointerId) { this.board.rec?.('S'); this.stroke = null; this.dirty = true; this.ev.onStroke?.(); }
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const p = { x: e.offsetX, y: e.offsetY };
    // Ctrl + wheel / trackpad pinch zooms; when zoomed in the wheel scrolls (Shift = sideways), otherwise it zooms in
    if (e.ctrlKey || !this.zoomed) this.setZoom(this.cell * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
    else {
      if (e.shiftKey) this.scrollX += e.deltaY || e.deltaX;
      else { this.scrollX += e.deltaX; this.scrollY += e.deltaY; }
      this.clampScroll(); this.dirty = true;
    }
  }

  private paint(sxp: number, syp: number) {
    const s = this.stroke;
    if (!s) return; // only a stroke paints (it ends on a caught mistake)
    // where it is shown → the board's cell (a rolled torus board)
    const x = this.bx(sxp), y = this.by(syp);
    const cur = this.board.at(x, y);
    // what a stroke does is decided by the cell it starts on (valueFor): from an empty cell it fills / marks the
    // empty cells and leaves everything else, ✕s included; from a ✕ it only clears ✕s; from a filled cell it only
    // clears filled cells (of that colour)
    if (s) {
      // fills and crosses go over marks; marks only onto empty cells
      // colour: the first cell may be painted over in another colour (a tap recolours a cell)
      const recolor = this.board.color && s.value === FILL && cur === FILL && x === s.x0 && y === s.y0;
      if (!recolor && (s.value === MARK ? cur !== EMPTY : s.value !== EMPTY && !blank(cur))) return;
      if (s.value === EMPTY && cur !== s.erase) return;
      if (s.value === EMPTY && this.board.color && cur === FILL && this.board.colorAt(x, y) !== s.eraseColor) return;
    }
    const r = this.board.set(x, y, s ? s.value : FILL, this.color);
    if (r === 'nochange') return;
    if (r === 'mistake') {
      this.mistakeFlash.set(y * this.board.w + x, performance.now());
      // a caught mistake ends the stroke
      this.stroke = null;
    }
    this.dirty = true;
    this.ev.onChange(r);
  }

  // keyboard / gamepad
  moveCursor(dx: number, dy: number, painting: Cell | null) {
    this.showCursor = true;
    const b = this.board;
    if (this.tor) {
      // around the torus: the cursor goes on at the other side
      this.cursorX = ((this.cursorX + dx) % b.w + b.w) % b.w;
      this.cursorY = ((this.cursorY + dy) % b.h + b.h) % b.h;
    } else {
      this.cursorX = Math.max(0, Math.min(b.w - 1, this.cursorX + dx));
      this.cursorY = Math.max(0, Math.min(b.h - 1, this.cursorY + dy));
    }
    if (painting !== null) this.applyAtCursor(painting, true);
    if (this.zoomed) this.ensureVisible(this.sx(this.cursorX), this.sy(this.cursorY));
    this.dirty = true;
  }

  /** what a held A/B erases (the kind of cell it was pressed on), and whether a caught mistake ended the hold */
  private keyErase: { cell: Cell; color: number } | null = null;
  private keyStopped = false;

  /** Press A/B: like a tap with that tool. Holding and moving continues with the same value; null: nothing to do
   * (then moving the cursor must not paint either). */
  pressAtCursor(tool: Tool): Cell | null {
    if (this.showWrong) { this.showWrong = false; this.dirty = true; }
    if (this.spin) return null;
    this.showCursor = true;
    const value = this.valueAt(tool, this.cursorX, this.cursorY);
    if (value === null) return null;
    this.board.rec?.('s', 'k', this.cursorX, this.cursorY, tool[0], 0);
    this.board.pushUndo();
    this.keyStopped = false;
    this.keyErase = { cell: this.board.at(this.cursorX, this.cursorY), color: this.board.colorAt(this.cursorX, this.cursorY) };
    this.applyAtCursor(value, false);
    return value;
  }

  /** what a tap does here: like valueFor, but in colour puzzles a fill of another colour is painted over */
  private valueAt(tool: Tool, x: number, y: number): Cell | null {
    const cur = this.board.at(x, y);
    if (this.board.color && tool === 'fill' && cur === FILL && this.board.colorAt(x, y) !== this.color) return FILL;
    return valueFor(tool, cur);
  }

  private applyAtCursor(value: Cell, continuing: boolean) {
    // like a pointer stroke: a caught mistake ends the hold
    if (continuing && this.keyStopped) return;
    const cur = this.board.at(this.cursorX, this.cursorY);
    // like a pointer stroke: holding fill passes over ✕s and leaves them
    if (continuing && (value === MARK ? cur !== EMPTY : value !== EMPTY && !blank(cur))) return;
    if (continuing && value === EMPTY && cur === EMPTY) return;
    // erasing only takes cells of the kind it started on (like a pointer stroke)
    if (continuing && value === EMPTY && this.keyErase && (cur !== this.keyErase.cell ||
      (this.board.color && cur === FILL && this.board.colorAt(this.cursorX, this.cursorY) !== this.keyErase.color))) return;
    const r = this.board.set(this.cursorX, this.cursorY, value, this.color);
    if (r === 'mistake') { this.mistakeFlash.set(this.cursorY * this.board.w + this.cursorX, performance.now()); this.keyStopped = true; }
    if (r !== 'nochange') { this.dirty = true; this.ev.onChange(r); }
  }

  // dither patterns, rebuilt when colours or the pixel size change
  private pats = new Map<string, CanvasPattern | string>();
  private dither(a: string, b: string, px: number): CanvasPattern | string {
    const key = a + b + px;
    let p = this.pats.get(key);
    if (!p) {
      const c = document.createElement('canvas');
      c.width = c.height = px * 2;
      const g = c.getContext('2d')!;
      g.fillStyle = a; g.fillRect(0, 0, px * 2, px * 2);
      g.fillStyle = b; g.fillRect(0, 0, px, px); g.fillRect(px, px, px, px);
      p = this.ctx.createPattern(c, 'repeat') ?? a;
      if (this.pats.size > 40) this.pats.clear();
      this.pats.set(key, p);
    }
    return p;
  }

  draw() {
    this.dirty = false;
    const ctx = this.ctx, b = this.board, T = this.theme, cs = this.cell, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.translate(this.padX, this.padY);
    const viewW = this.cssW - this.padX * 2, viewH = this.cssH - this.padY * 2;
    const ox = this.clueW - this.scrollX, oy = this.clueH - this.scrollY;
    const vx0 = Math.max(0, Math.floor(this.scrollX / cs)), vy0 = Math.max(0, Math.floor(this.scrollY / cs));
    const vx1 = Math.min(b.w, Math.ceil((this.scrollX + viewW - this.clueW) / cs));
    const vy1 = Math.min(b.h, Math.ceil((this.scrollY + viewH - this.clueH) / cs));
    const gw = Math.min(b.w * cs, viewW - this.clueW), gh = Math.min(b.h * cs, viewH - this.clueH);
    // dither dot size in device pixels: a fine texture
    const dp = Math.max(1, Math.round(cs * dpr / 14));
    const pat = (a: string, c: string) => { const p = this.dither(a, c, dp); if (typeof p !== 'string') p.setTransform(new DOMMatrix().scale(1 / dpr)); return p; };
    const now = performance.now();
    // the row and column being drawn in (or where the cursor is) are marked, clues included
    const cue = this.showCursor || this.spin || this.stroke;
    // (where they are shown: a rolled torus board moves them)
    const cueX = cue ? this.sx(this.spin ? this.spin.col : this.cursorX) : -1;
    const cueY = cue ? this.sy(this.spin ? this.spin.row : this.cursorY) : -1;
    const BX = (x: number) => this.bx(x), BY = (y: number) => this.by(y);

    // ---- clue areas: flat (with a line every 5, like the grid) or alternating stripes that fade out
    if (T.clueBands === 'flat' || T.clueBands === 'stripes') {
      ctx.fillStyle = T.clueArea ?? T.bg;
      ctx.fillRect(0, this.clueH, this.clueW, gh); ctx.fillRect(this.clueW, 0, gw, this.clueH);
      const alt = T.clueBands === 'stripes' ? T.clueBgAlt : T.clueAreaAlt;
      const first = T.clueBands === 'stripes' ? T.clueBg : null;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, this.clueH, this.clueW, gh); ctx.rect(this.clueW, 0, gw, this.clueH); ctx.clip();
      for (let y = vy0; y < vy1; y++) { const c = y % 2 === 0 ? first : alt; if (c) { ctx.fillStyle = c; ctx.fillRect(0, oy + y * cs, this.clueW, cs); } }
      for (let x = vx0; x < vx1; x++) { const c = x % 2 === 0 ? first : alt; if (c) { ctx.fillStyle = c; ctx.fillRect(ox + x * cs, 0, cs, this.clueH); } }
      ctx.restore();
      if (cueY >= 0 && T.clueFocusBg) { ctx.fillStyle = T.clueFocusBg; ctx.fillRect(0, oy + cueY * cs, this.clueW, cs); }
      if (cueX >= 0 && T.clueFocusBg) { ctx.fillStyle = T.clueFocusBg; ctx.fillRect(ox + cueX * cs, 0, cs, this.clueH); }
      ctx.save();
      ctx.beginPath(); ctx.rect(0, this.clueH, this.clueW, gh); ctx.rect(this.clueW, 0, gw, this.clueH); ctx.clip();
      if (T.clueBands === 'stripes') ctx.globalAlpha = 0; // stripes: no lines in the clues
      ctx.fillStyle = T.grid;
      for (let y = vy0; y <= vy1; y++) ctx.fillRect(0, Math.round(oy + y * cs) - 0.5, this.clueW, 1);
      for (let x = vx0; x <= vx1; x++) ctx.fillRect(Math.round(ox + x * cs) - 0.5, 0, 1, this.clueH);
      ctx.fillStyle = T.grid5;
      const w5 = Math.max(1.5, cs * (T.grid5Width ?? 1 / 12));
      for (let y = vy0; y <= vy1; y++) if (y % 5 === 0 && y > 0 && y < b.h) ctx.fillRect(0, oy + y * cs - w5 / 2, this.clueW, w5);
      for (let x = vx0; x <= vx1; x++) if (x % 5 === 0 && x > 0 && x < b.w) ctx.fillRect(ox + x * cs - w5 / 2, 0, w5, this.clueH);
      ctx.restore();
    }
    // (fading out right at the edge only: the first number of a long clue stands there, in the stripe's ink)
    const bandH = ctx.createLinearGradient(0, 0, this.clueW, 0);
    bandH.addColorStop(0, T.clueBg + '00'); bandH.addColorStop(0.1, T.clueBg); bandH.addColorStop(1, T.clueBg);
    const bandV = ctx.createLinearGradient(0, 0, 0, this.clueH);
    bandV.addColorStop(0, T.clueBg + '00'); bandV.addColorStop(0.1, T.clueBg); bandV.addColorStop(1, T.clueBg);
    if (!T.clueBands || T.clueBands === 'fade') {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, this.clueH, this.clueW, gh); ctx.clip();
      for (let y = vy0; y < vy1; y++) if (y % 2 === 0) { ctx.fillStyle = bandH; ctx.fillRect(0, oy + y * cs, this.clueW, cs); }
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(this.clueW, 0, gw, this.clueH); ctx.clip();
      for (let x = vx0; x < vx1; x++) if (x % 2 === 0) { ctx.fillStyle = bandV; ctx.fillRect(ox + x * cs, 0, cs, this.clueH); }
      ctx.restore();
    }

    // ---- cells
    ctx.save();
    ctx.beginPath(); ctx.rect(this.clueW, this.clueH, gw, gh); ctx.clip();
    ctx.fillStyle = T.cellStyle && T.cellStyle !== 'dither' ? T.cell : pat(T.cell, T.cellDither);
    ctx.fillRect(ox + vx0 * cs, oy + vy0 * cs, (vx1 - vx0) * cs, (vy1 - vy0) * cs);
    const fillPat = !T.fillStyle || T.fillStyle === 'dither' ? pat(T.fill, T.fillDither) : T.fill, trialPat = pat(T.trialFill, T.trialFill);
    const edge = Math.max(1, cs / 9);
    /** light top and left edge, dark bottom and right edge */
    const bevel = (px: number, py: number, [lt, dk]: [string, string], inset = 0) => {
      const a = px + inset, b2 = py + inset, w = cs - inset * 2;
      ctx.fillStyle = lt; ctx.fillRect(a, b2, w, edge); ctx.fillRect(a, b2, edge, w);
      ctx.fillStyle = dk; ctx.fillRect(a, b2 + w - edge, w, edge); ctx.fillRect(a + w - edge, b2, edge, w);
    };
    for (let y = vy0; y < vy1; y++) for (let x = vx0; x < vx1; x++) {
      const X = BX(x), Y = BY(y);
      const v = b.at(X, Y), px = ox + x * cs, py = oy + y * cs, i = Y * b.w + X;
      const trial = b.isTrialCell(X, Y);
      if (v !== FILL && T.cellStyle === 'bevel' && T.cellBevel) bevel(px, py, T.cellBevel);
      if (v === FILL && b.color) {
        // colour puzzles: the cell in its colour, a soft light edge; trial cells with a dashed frame
        const c = b.color.palette[b.colorAt(X, Y)] ?? T.fill;
        ctx.fillStyle = c; ctx.fillRect(px, py, cs, cs);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'; ctx.fillRect(px, py, cs, Math.max(1, cs / 10)); ctx.fillRect(px, py, Math.max(1, cs / 10), cs);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)'; ctx.fillRect(px, py + cs - Math.max(1, cs / 10), cs, Math.max(1, cs / 10)); ctx.fillRect(px + cs - Math.max(1, cs / 10), py, Math.max(1, cs / 10), cs);
        // a colour much like the empty cell (white on white): a thin ring so the filled cell shows
        if (this.faint(c)) { ctx.save(); ctx.globalAlpha = 0.45; ctx.strokeStyle = inkOn(c); ctx.lineWidth = Math.max(1, cs / 16); const m = Math.max(1, cs * 0.06); ctx.strokeRect(px + m, py + m, cs - 2 * m, cs - 2 * m); ctx.restore(); }
        if (trial) { ctx.save(); ctx.strokeStyle = inkOn(c); ctx.setLineDash([cs / 6, cs / 8]); ctx.lineWidth = Math.max(1, cs / 14); ctx.strokeRect(px + cs * 0.15, py + cs * 0.15, cs * 0.7, cs * 0.7); ctx.restore(); }
      } else if (v === FILL && !trial && T.sprites?.fill) {
        this.sprite(T.sprites.fill, px, py, cs, T.fill);
      } else if (v === FILL) {
        const col = trial ? T.trialFill : T.fill;
        if (T.fillStyle === 'inset') {
          // a square inside the cell, like the Game Boy games
          const m = Math.max(1, Math.round(cs * 0.12));
          ctx.fillStyle = col; ctx.fillRect(px + m, py + m, cs - 2 * m, cs - 2 * m);
        } else if (T.fillStyle === 'bevel') {
          ctx.fillStyle = col; ctx.fillRect(px, py, cs, cs);
          if (!trial && T.fillBevel) bevel(px, py, T.fillBevel);
        } else if (T.fillStyle === 'gloss') {
          // a shiny block: lighter at the top, darker at the bottom (the "ds" board design)
          const g = ctx.createLinearGradient(0, py, 0, py + cs);
          const [lt, dk] = trial ? [T.trialFill, T.trialFill] : T.fillBevel ?? [T.fill, T.fillDither];
          g.addColorStop(0, lt); g.addColorStop(0.45, col); g.addColorStop(1, dk);
          ctx.fillStyle = g; ctx.fillRect(px, py, cs, cs);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'; ctx.fillRect(px + cs * 0.12, py + cs * 0.1, cs * 0.76, Math.max(1, cs * 0.12));
        } else {
          ctx.fillStyle = trial ? trialPat : fillPat;
          ctx.fillRect(px, py, cs, cs);
        }
      } else if (v === MARK) {
        // the player's own note: a soft dot that the picture can't be mistaken for
        const m = cs * 0.27;
        ctx.fillStyle = T.mark ?? '#a874d8';
        ctx.beginPath(); ctx.roundRect(px + m, py + m, cs - 2 * m, cs - 2 * m, cs * 0.12); ctx.fill();
      } else if (v === CROSS) {
        const t = this.mistakeFlash.get(i);
        let col = trial ? T.trialFill : T.cross;
        if (t !== undefined) { if (now - t > 1200) this.mistakeFlash.delete(i); else col = T.mistake; }
        if (col === T.cross && T.sprites?.cross) { this.sprite(T.sprites.cross, px, py, cs, T.cross); continue; }
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.5, cs * (T.crossWidth ?? 1 / 7));
        ctx.lineCap = T.crossCap ?? 'round';
        const m = cs * (T.crossMargin ?? 0.24);
        ctx.beginPath();
        ctx.moveTo(px + m, py + m); ctx.lineTo(px + cs - m, py + cs - m);
        ctx.moveTo(px + cs - m, py + m); ctx.lineTo(px + m, py + cs - m);
        ctx.stroke();
      }
    }
    // thin cell lines, then the orange guide lines every 5 cells (made visible against the cells when a design's
    // own colours are too close)
    ctx.fillStyle = this.line(T.grid, T.cell);
    for (let x = vx0; x <= vx1; x++) ctx.fillRect(Math.round(ox + x * cs) - 0.5, oy + vy0 * cs, 1, (vy1 - vy0) * cs);
    for (let y = vy0; y <= vy1; y++) ctx.fillRect(ox + vx0 * cs, Math.round(oy + y * cs) - 0.5, (vx1 - vx0) * cs, 1);
    ctx.fillStyle = this.line(T.grid5, T.cell);
    const g5 = Math.max(1.5, cs * (T.grid5Width ?? 1 / 12));
    // guide lines every 5 cells. On a torus board they stay where they are on screen while the cells roll under them:
    // lines tied to the board (or its edge) would show where the picture really starts.
    const gx5 = (x: number) => (this.tor ? x : BX(x)), gy5 = (y: number) => (this.tor ? y : BY(y));
    for (let x = vx0; x <= vx1; x++) if (x > 0 && x < b.w && gx5(x) % 5 === 0) ctx.fillRect(ox + x * cs - g5 / 2, oy + vy0 * cs, g5, (vy1 - vy0) * cs);
    for (let y = vy0; y <= vy1; y++) if (y > 0 && y < b.h && gy5(y) % 5 === 0) ctx.fillRect(ox + vx0 * cs, oy + y * cs - g5 / 2, (vx1 - vx0) * cs, g5);
    if (this.showWrong) {
      ctx.save();
      ctx.strokeStyle = T.mistake; ctx.lineWidth = Math.max(2, cs / 8);
      for (let y = vy0; y < vy1; y++) for (let x = vx0; x < vx1; x++) {
        const i = BY(y) * b.w + BX(x);
        const v = b.trial?.[i] || b.cells[i];
        const col = b.trial?.[i] ? (b.trialColors?.[i] ?? 0) : b.colors[i];
        const wrongFill = v === FILL && (!b.solution[i] || (b.color && b.solColor(i) !== col));
        const wrongCross = v === CROSS && !!b.solution[i];
        if (wrongFill || wrongCross) {
          ctx.fillStyle = T.mistake; ctx.globalAlpha = 0.4; ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
          ctx.globalAlpha = 1;
          // a light ring, then the error colour: still visible when the theme itself is red
          const inset = Math.max(1.5, cs / 10);
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, cs / 8);
          ctx.strokeRect(ox + x * cs + 1, oy + y * cs + 1, cs - 2, cs - 2);
          ctx.strokeStyle = T.mistake; ctx.lineWidth = Math.max(2, cs / 12);
          ctx.strokeRect(ox + x * cs + inset, oy + y * cs + inset, cs - 2 * inset, cs - 2 * inset);
        }
      }
      ctx.restore();
    }
    if (this.focus) {
      ctx.fillStyle = 'rgba(255, 170, 40, 0.30)';
      for (const y0 of this.focus.rows) { const y = this.sy(y0); ctx.fillRect(ox, oy + y * cs, b.w * cs, cs); ctx.fillRect(0, oy + y * cs, this.clueW, cs); }
      for (const x0 of this.focus.cols) { const x = this.sx(x0); ctx.fillRect(ox + x * cs, oy, cs, b.h * cs); ctx.fillRect(ox + x * cs, 0, cs, this.clueH); }
    }
    // roulette / cursor beams over the grid
    if (cueY >= 0) {
      ctx.fillStyle = this.spin?.flash ? 'rgba(255, 200, 60, 0.7)' : this.spin ? T.roulette : T.hl;
      ctx.fillRect(ox, oy + cueY * cs, b.w * cs, cs);
      ctx.fillRect(ox + cueX * cs, oy, cs, b.h * cs);
    }
    if (this.showCursor && !this.spin) {
      // black-and-white cursor box
      const x = ox + this.sx(this.cursorX) * cs, y = oy + this.sy(this.cursorY) * cs, lw = Math.max(2, cs / 9);
      if (T.sprites?.cursor) this.sprite(T.sprites.cursor, x, y, cs, T.cursorBox ?? T.cursor);
      else if (T.cursorBox) { ctx.lineWidth = lw * 1.4; ctx.strokeStyle = T.cursorBox; ctx.strokeRect(x + lw * 0.7, y + lw * 0.7, cs - lw * 1.4, cs - lw * 1.4); }
      else {
        ctx.lineWidth = lw * 2; ctx.strokeStyle = '#fff'; ctx.strokeRect(x + lw, y + lw, cs - lw * 2, cs - lw * 2);
        ctx.lineWidth = lw; ctx.strokeStyle = T.outline; ctx.strokeRect(x + lw / 2, y + lw / 2, cs - lw, cs - lw);
      }
    }
    ctx.restore();
    // torus: beside the right and the bottom edge, a strip with the cells of the other side (the left column, the
    // top row as shown): what a block at the edge goes on into
    const gs = this.ghost;
    if (gs) {
      const fw = Math.max(2, cs / 10), gx = ox + b.w * cs + fw, gy = oy + b.h * cs + fw, gl = gs - fw / 2;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = T.cell; ctx.fillRect(gx, oy, gl, b.h * cs); ctx.fillRect(ox, gy, b.w * cs, gl);
      ctx.fillStyle = T.fill;
      for (let y = 0; y < b.h; y++) if (b.at(BX(0), BY(y)) === FILL) ctx.fillRect(gx, oy + y * cs + 1, gl, cs - 2);
      for (let x = 0; x < b.w; x++) if (b.at(BX(x), BY(0)) === FILL) ctx.fillRect(ox + x * cs + 1, gy, cs - 2, gl);
      ctx.restore();
    }
    // outer frame
    ctx.strokeStyle = T.outline;
    ctx.lineWidth = Math.max(2, cs / 10);
    ctx.strokeRect(this.clueW - ctx.lineWidth / 2 + Math.min(0, ox - this.clueW), this.clueH - ctx.lineWidth / 2 + Math.min(0, oy - this.clueH),
      b.w * cs + ctx.lineWidth, b.h * cs + ctx.lineWidth);
    // the frame may run under the clues when scrolled: repaint the clue areas' backgrounds where needed
    // (clues are drawn on top below)

    // ---- clue numbers: plain, tabular digits with a clear gap to the grid frame
    const fs = Math.max(9, Math.min(cs * 0.6, 25));
    ctx.font = `${T.clueFont ?? '600'} ${fs}px "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const frameW = Math.max(2, cs / 10);
    const gap = frameW + Math.max(4, Math.min(cs * 0.22, 9));
    const text = (str: string, x: number, y: number, col: string) => { ctx.fillStyle = col; ctx.fillText(str, x, y); };
    /** a clue number in the game's own digits (skin), else as text; state: normal, solved, or a new step is possible (the
     *  3DS games' blue digits: not on the cursor's coloured bar, where they can hardly be read) */
    const digits = T.sprites?.digits;
    // fit: the box a number must stay inside (Sigma's circle and square), else it is as big as the clue font
    const clueNum = (n: number, x: number, y: number, col: string, state: 'n' | 'd' | 'c', fit?: { w: number; h: number }) => {
      const pick = (v: number) => digits?.[state].get(v) ?? digits?.n.get(v);
      const g = pick(n);
      if (!g) {
        // a number the game has no picture for (Mega clues go past 20): its digits side by side
        const parts = digits && n > 9 ? [...String(n)].map(c => pick(+c)) : [];
        if (!parts.length || parts.some(p => !p)) {
          if (!fit) { text(String(n), x, y, col); return; }
          // (the plain font's digits already fit their frame as drawn: only a wide number is made narrower)
          const w = ctx.measureText(String(n)).width, k = Math.min(1, fit.w / Math.max(1, w));
          ctx.save(); if (k < 1) ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${Math.round(fs * k * 10) / 10}px`); text(String(n), x, y, col); ctx.restore();
          return;
        }
        let sc = fs * 0.95 / parts[0]!.h; const gapX = fs * 0.04;
        if (fit) { const w0 = parts.reduce((a, p) => a + p!.w * sc, 0) + gapX * (parts.length - 1); sc *= Math.min(1, fit.h / (parts[0]!.h * sc), fit.w / w0); }
        const total = parts.reduce((a, p) => a + p!.w * sc, 0) + gapX * (parts.length - 1);
        let px = x - total / 2;
        ctx.imageSmoothingEnabled = sc < 1.5;
        for (const p of parts) { ctx.drawImage(this.tinted(p!, col), px, y - 1 - p!.h * sc / 2, p!.w * sc, p!.h * sc); px += p!.w * sc + gapX; }
        ctx.imageSmoothingEnabled = true;
        return;
      }
      // as tall as the font, at least; pixel digits stay sharp when enlarged
      let sc = fs * 0.95 / g.h;
      if (fit) sc *= Math.min(1, fit.h / (g.h * sc), fit.w / (g.w * sc));
      const w = g.w * sc, hh = g.h * sc;
      ctx.imageSmoothingEnabled = sc < 1.5;
      ctx.drawImage(this.tinted(g, col), x - w / 2, y - 1 - hh / 2, w, hh);
      ctx.imageSmoothingEnabled = true;
    };
    /** a colour clue number: a chip in the block's colour (faded when done, ringed on the cursor's line) */
    const chip = (str: string, x: number, y: number, ci: number, done: boolean, cur: boolean, blue: boolean, wide: number, tall: number, bg: string) => {
      const c = b.color!.palette[ci] ?? '#000';
      ctx.save();
      ctx.globalAlpha = done ? 0.28 : 1;
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.roundRect(x - wide / 2, y - tall / 2, wide, tall, Math.min(wide, tall) * 0.25); ctx.fill();
      if (this.faint(c)) { ctx.globalAlpha = done ? 0.3 : 0.5; ctx.strokeStyle = inkOn(c); ctx.lineWidth = Math.max(1, cs / 20); ctx.stroke(); }
      if (cur || blue) { ctx.globalAlpha = 1; ctx.strokeStyle = cur ? T.cursor : T.hint; ctx.lineWidth = Math.max(1.5, cs / 12); ctx.stroke(); }
      // (done: a paler chip, its number in a deeper shade of the same colour)
      ctx.globalAlpha = 1;
      ctx.fillStyle = done ? readable(c, mix(bg, c, 0.28), 2.4) : inkOn(c); ctx.fillText(str, x, y + 1);
      ctx.restore();
    };
    const cc = Math.max(cs, 14);
    ctx.save();
    ctx.beginPath(); ctx.rect(this.clueW, 0, viewW - this.clueW, this.clueH - frameW); ctx.clip();
    if (cueX >= 0 && (this.spin || !T.clueFocusBg)) { ctx.fillStyle = this.spin ? T.roulette : T.hl; ctx.fillRect(ox + cueX * cs, 0, cs, this.clueH); }
    const stepV = Math.min(cc * 0.66, 28, fs * 1.15);
    // (a wide number is drawn smaller rather than into the next column)
    const inCol = { w: Math.max(cs, 14) * 0.94, h: fs };
    // a mega number: drawn over both lines of its pair, in a rounded box (its ink is made for the box, not for a stripe)
    const boxBg = T.clueArea ?? T.bg;
    // what a pair's numbers sit on: the box, or the stripe of their own line (a: the first, b: the second)
    const bandBg = (kind: 'a' | 'b' | 'm', l0: number, cue: number) => (kind === 'm' ? boxBg : this.clueBgOf(kind === 'a' ? l0 : l0 + 1, cue));
    const megaBox = (cx: number, cy: number, bw: number, bh: number, n: number, col: string, st: 'n' | 'd' | 'c') => {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = Math.min(3, Math.max(1.2, cs / 14));
      ctx.fillStyle = boxBg;
      const r = Math.min(bw, bh) * 0.28;
      ctx.beginPath(); ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, r); ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
      ctx.restore();
      clueNum(n, cx, cy + 1, col, st);
    };
    // a clue variant's token (game/variants.ts): a number, in a circle (two blocks) or a square (three or more), a gap
    // (inverted), a joker "?", a letter (with the player's note for it) or the "sorted" mark
    const V = b.variant;
    const tok = (tk: Tok, x: number, y: number, col: string, st: 'n' | 'd' | 'c', wide: number, tall: number, bg: string) => {
      const r = Math.min(wide, tall) * 0.5;
      ctx.save();
      switch (tk.s) {
        case 'n': ctx.restore(); clueNum(+tk.v, x, y, col, st, { w: Math.max(wide, inCol.w), h: fs }); return;
        case 'o': ctx.strokeStyle = col; ctx.lineWidth = Math.min(3, Math.max(1.2, cs / 14)); ctx.beginPath(); ctx.arc(x, y - 1, r * 0.98, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); clueNum(+tk.v, x, y, col, st, { w: r * 1.3, h: r * 1.2 }); return;
        case 'q': ctx.strokeStyle = col; ctx.lineWidth = Math.min(3, Math.max(1.2, cs / 14)); ctx.strokeRect(x - r * 0.92, y - 1 - r * 0.92, r * 1.84, r * 1.84); ctx.restore(); clueNum(+tk.v, x, y, col, st, { w: r * 1.5, h: r * 1.4 }); return;
        case 'g': ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x - wide * 0.46, y - 1 - tall * 0.44, wide * 0.92, tall * 0.88, r * 0.35); ctx.fill(); ctx.fillStyle = bg; ctx.fillText(tk.v, x, y); break;
        case '?': ctx.fillStyle = col; ctx.fillText('?', x, y); break;
        case 'x': ctx.fillStyle = col; ctx.globalAlpha = 0.85; ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${Math.round(fs * 0.8)}px`); ctx.fillText('⇅', x, y); break;
        case 'e': {
          // a letter with a length (given, or noted by the player): the length big, as a number, and the letter small at
          // its lower right (a code cracked reads like a normal clue); without one just the letter
          const id = V!.letters!.name.indexOf(tk.v), note = V!.letters!.given[id] ? V!.letters!.len[id] : b.decoder.get(id);
          if (!note) { ctx.fillStyle = col; ctx.fillText(tk.v, x, y); break; }
          ctx.restore(); clueNum(note, x - wide * 0.08, y, V!.letters!.given[id] || st === 'd' ? col : this.ink(T.hint, bg), st, note >= 10 || this.numPlaces(note) > 1 ? { w: wide * 0.8, h: tall } : undefined); // (done: grey like the others)
          ctx.save(); ctx.font = `800 ${Math.round(fs * 0.45)}px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = col; ctx.globalAlpha = 0.75; ctx.fillText(tk.v, x + wide * 0.36, y + tall * 0.3);
          break;
        }
      }
      ctx.restore();
    };
    /** Duo: a bracket round the pool of a pair of lines */
    // (filled with the first line's stripe: the numbers sit across both stripes, their ink is made for that one)
    const pairBox = (x0: number, y0: number, bw: number, bh: number, col: string, bg: string) => {
      ctx.save(); ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, Math.min(bw, bh) * 0.2); ctx.fill();
      ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.min(2.5, Math.max(1, cs / 16));
      ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, Math.min(bw, bh) * 0.2); ctx.stroke(); ctx.restore();
    };
    // include one cell past the scroll edge so mega pairs that straddle the viewport still draw full boxes
    const cx0 = Math.max(0, vx0 - 1), cy0 = Math.max(0, vy0 - 1);
    for (let x = cx0; x < (this.rowsOnly ? cx0 : vx1); x++) {
      if (V) {
        const p = V.colPair[x];
        if (p >= 0 && p !== x && x !== cx0) continue;
        const x0 = p >= 0 ? p : x, toks = V.colTok[x0], dn = b.colDone(x0), done = dn.length > 0 && dn.every(Boolean), blue = this.logicHints && b.colCanProgress(x0);
        const cue = x0 === cueX || (p >= 0 && x0 + 1 === cueX);
        const col = this.ink(done ? T.clueDone : cue ? T.cursor : blue ? T.hint : T.clue, this.clueBgOf(x0, cueX), done), st = done ? 'd' : blue && !cue ? 'c' : 'n';
        const cx = p >= 0 ? ox + (x0 + 1) * cs : ox + x0 * cs + cs / 2;
        if (p >= 0) pairBox(ox + x0 * cs + 2, this.clueH - gap - toks.length * stepV - 2, cs * 2 - 4, toks.length * stepV + 2, col, this.clueBgOf(x0, cueX));
        toks.forEach((tk, k) => tok(tk, cx, this.clueH - gap - (toks.length - k - 0.5) * stepV + 1, ...(dn[k] && !done ? [this.ink(T.clueDone, this.clueBgOf(x0, cueX), true), 'd' as const] as const : [col, st] as const), cs * 0.86, stepV * 0.92, this.clueBgOf(x0, cueX)));
        continue;
      }
      const band = b.colBand(x);
      if (band) {
        if (b.colPair[x] !== x && x !== cx0) continue; // drawn with the pair's first column
        const x0 = b.colPair[x], dn = b.colDone(x0), done = dn.length ? dn.every(Boolean) : true, blue = this.logicHints && b.colCanProgress(x0);
        const raw = done ? T.clueDone : x0 === cueX || x0 + 1 === cueX ? T.cursor : blue ? T.hint : T.clue, col = this.ink(raw, this.clueBgOf(x0, cueX), done);
        const slots = bandSlots(band), st = done ? 'd' : blue && x0 !== cueX && x0 + 1 !== cueX ? 'c' : 'n';
        // a single number whose block is certainly done greys out on its own
        const one = (sl: { k: number[] }, kind: 'a' | 'b' | 'm'): [string, 'n' | 'd' | 'c'] => { const i = sl.k.find(j => band[j].kind === kind); const bg = bandBg(kind, x0, cueX); return i !== undefined && dn[i] && !done ? [this.ink(T.clueDone, bg, true), 'd'] : [this.ink(raw, bg, done), st]; };
        slots.forEach((sl, k) => {
          const y = this.clueH - gap - (slots.length - k - 0.5) * stepV + 1;
          if (sl.m !== undefined) megaBox(ox + (x0 + 1) * cs, y, cs * 1.7, stepV * 0.95, sl.m, ...one(sl, 'm'));
          if (sl.a !== undefined) clueNum(sl.a, ox + x0 * cs + cs / 2, y, ...one(sl, 'a'), inCol);
          if (sl.b !== undefined) clueNum(sl.b, ox + (x0 + 1) * cs + cs / 2, y, ...one(sl, 'b'), inCol);
        });
        if (!slots.length) clueNum(0, ox + (x0 + 1) * cs, this.clueH - gap - stepV / 2 + 1, col, st);
        continue;
      }
      const X = BX(x), clues = b.colClues[X], done = b.colDone(X), blue = this.logicHints && b.colCanProgress(X);
      if (b.color) {
        const cl = b.colColorClues[x];
        cl.forEach((q, k) => chip(String(q.n), ox + x * cs + cs / 2, this.clueH - gap - (cl.length - k - 0.5) * stepV + 1, q.c, !!done[k], x === cueX, blue, cs * 0.86, stepV * 0.9, this.clueBgOf(x, cueX)));
        if (!cl.length) text('0', ox + x * cs + cs / 2, this.clueH - gap - stepV / 2 + 1, T.clueDone);
        continue;
      }
      for (let k = 0; k < clues.length; k++) {
        const col = this.ink(done[k] ? T.clueDone : x === cueX ? T.cursor : blue ? T.hint : T.clue, this.clueBgOf(x, cueX), done[k]);
        clueNum(clues[k] || 0, ox + x * cs + cs / 2, this.clueH - gap - (clues.length - k - 0.5) * stepV + 1, col, done[k] ? 'd' : blue && x !== cueX ? 'c' : 'n', inCol);
      }
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, this.clueH, this.clueW - frameW, viewH - this.clueH); ctx.clip();
    if (cueY >= 0 && (this.spin || !T.clueFocusBg)) { ctx.fillStyle = this.spin ? T.roulette : T.hl; ctx.fillRect(0, oy + cueY * cs, this.clueW, cs); }
    const stepH = Math.min(cc * 0.62, 26, fs * 1.05);
    for (let y = cy0; y < vy1; y++) {
      if (V) {
        const p = V.rowPair[y];
        if (p >= 0 && p !== y && y !== cy0) continue;
        const y0 = p >= 0 ? p : y, toks = V.rowTok[y0], dn = b.rowDone(y0), done = dn.length > 0 && dn.every(Boolean), blue = this.logicHints && b.rowCanProgress(y0);
        const cue = y0 === cueY || (p >= 0 && y0 + 1 === cueY);
        const col = this.ink(done ? T.clueDone : cue ? T.cursor : blue ? T.hint : T.clue, this.clueBgOf(y0, cueY), done), st = done ? 'd' : blue && !cue ? 'c' : 'n';
        const cy = p >= 0 ? oy + (y0 + 1) * cs : oy + y0 * cs + cs / 2;
        const u = tokUnits(toks, V.letters, this.numPlaces);
        if (p >= 0) pairBox(this.clueW - gap - u.total * stepH - 2, oy + y0 * cs + 2, u.total * stepH + 2, cs * 2 - 4, col, this.clueBgOf(y0, cueY));
        toks.forEach((tk, k) => tok(tk, this.clueW - gap - (u.total - u.start[k] - u.size[k] / 2) * stepH, cy + 1, ...(dn[k] && !done ? [this.ink(T.clueDone, this.clueBgOf(y0, cueY), true), 'd' as const] as const : [col, st] as const), stepH * (u.size[k] - 0.08), cs * 0.86, this.clueBgOf(y0, cueY)));
        continue;
      }
      const band = b.rowBand(y);
      if (band) {
        if (b.rowPair[y] !== y && y !== cy0) continue;
        const y0 = b.rowPair[y], dn = b.rowDone(y0), done = dn.length ? dn.every(Boolean) : true, blue = this.logicHints && b.rowCanProgress(y0);
        const raw = done ? T.clueDone : y0 === cueY || y0 + 1 === cueY ? T.cursor : blue ? T.hint : T.clue, col = this.ink(raw, this.clueBgOf(y0, cueY), done);
        const slots = bandSlots(band), u = slotUnits(slots, this.numPlaces), st = done ? 'd' : blue && y0 !== cueY && y0 + 1 !== cueY ? 'c' : 'n';
        const one = (sl: { k: number[] }, kind: 'a' | 'b' | 'm'): [string, 'n' | 'd' | 'c'] => { const i = sl.k.find(j => band[j].kind === kind); const bg = bandBg(kind, y0, cueY); return i !== undefined && dn[i] && !done ? [this.ink(T.clueDone, bg, true), 'd'] : [this.ink(raw, bg, done), st]; };
        slots.forEach((sl, k) => {
          // two-digit mega numbers get a wider place (they stand side by side in a row clue)
          const x = this.clueW - gap - (u.total - u.start[k] - u.size[k] / 2) * stepH;
          if (sl.m !== undefined) megaBox(x, oy + (y0 + 1) * cs, stepH * (u.size[k] - 0.05), cs * 1.7, sl.m, ...one(sl, 'm'));
          if (sl.a !== undefined) clueNum(sl.a, x, oy + y0 * cs + cs / 2 + 1, ...one(sl, 'a'));
          if (sl.b !== undefined) clueNum(sl.b, x, oy + (y0 + 1) * cs + cs / 2 + 1, ...one(sl, 'b'));
        });
        if (!slots.length) clueNum(0, this.clueW - gap - stepH / 2, oy + (y0 + 1) * cs + 1, col, st);
        continue;
      }
      const Y = BY(y), clues = b.rowClues[Y], done = b.rowDone(Y), blue = this.logicHints && b.rowCanProgress(Y);
      if (b.color) {
        const cl = b.rowColorClues[y], u = numUnits(cl.map(q => q.n), textPlaces);
        cl.forEach((q, k) => chip(String(q.n), this.clueW - gap - (u.total - u.start[k] - u.size[k] / 2) * stepH, oy + y * cs + cs / 2, q.c, !!done[k], y === cueY, blue, stepH * (u.size[k] - 0.08), cs * 0.86, this.clueBgOf(y, cueY)));
        if (!cl.length) text('0', this.clueW - gap - stepH / 2, oy + y * cs + cs / 2 + 1, T.clueDone);
        continue;
      }
      const u = numUnits(clues, this.numPlaces);
      for (let k = 0; k < clues.length; k++) {
        const col = this.ink(done[k] ? T.clueDone : y === cueY ? T.cursor : blue ? T.hint : T.clue, this.clueBgOf(y, cueY), done[k]);
        clueNum(clues[k] || 0, this.clueW - gap - (u.total - u.start[k] - u.size[k] / 2) * stepH, oy + y * cs + cs / 2 + 1, col, done[k] ? 'd' : blue && y !== cueY ? 'c' : 'n');
      }
    }
    ctx.restore();
    // corner stays plain
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, this.clueW - 2, this.clueH - 2);

    // (zoomed: the picture in small sits in the top left corner already, no second overview)

    if (this.dragAt && this.dragLen > 1) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bx = Math.min(this.cssW - 30, Math.max(30, this.dragAt.x)), by = Math.max(26, this.dragAt.y - 52);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = T.outline; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx, by, 21, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `800 21px "Nunito", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = T.outline; ctx.fillText(String(this.dragLen), bx, by + 1);
    }
  }

  /** zoomed in: the whole picture small in the bottom-right corner, a red frame round the part on screen */
  private drawOverview() {
    const ctx = this.ctx, b = this.board, T = this.theme;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const max = Math.max(48, Math.min(this.cssW, this.cssH) * 0.24);
    const px = Math.max(1, Math.min(max / b.w, max / b.h));
    const w = b.w * px, h = b.h * px, m = 8;
    const x0 = this.cssW - w - m, y0 = this.cssH - h - m;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = T.cell; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = T.fill;
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.at(this.bx(x), this.by(y)) === FILL) ctx.fillRect(x0 + x * px, y0 + y * px, Math.ceil(px), Math.ceil(px));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = T.outline; ctx.lineWidth = 1; ctx.strokeRect(x0 - 0.5, y0 - 0.5, w + 1, h + 1);
    // the visible part, in cells
    const vw = (this.cssW - this.padX - this.clueW) / this.cell, vh = (this.cssH - this.padY - this.clueH) / this.cell;
    const sx = this.scrollX / this.cell, sy = this.scrollY / this.cell;
    const rx = Math.max(0, sx), ry = Math.max(0, sy), rw = Math.min(b.w, sx + vw) - rx, rh = Math.min(b.h, sy + vh) - ry;
    ctx.strokeStyle = '#e02424'; ctx.lineWidth = 2;
    ctx.strokeRect(x0 + rx * px, y0 + ry * px, Math.max(2, rw * px), Math.max(2, rh * px));
  }
}

// ---- contrast (WCAG relative luminance)
/** colour `b` over `a`, `t` of it */
function mix(a: string, b: string, t: number): string {
  const x = rgbOf(a), y = rgbOf(b);
  return x && y ? hex(x.map((v, i) => v + (y[i] - v) * t) as [number, number, number]) : a;
}
/** what a colour that may be see-through (rgba(), #rrggbbaa) looks like on a background */
function over(top: string, bg: string): string {
  const h8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(top.trim()), ra = /rgba\(([^)]+)\)/.exec(top);
  const al = h8 ? parseInt(h8[2], 16) / 255 : ra ? parseFloat(ra[1].split(',')[3] ?? '1') : 1;
  return mix(bg, h8 ? '#' + h8[1] : top, al);
}
function rgbOf(c: string): [number, number, number] | null {
  const m = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) { const x = m[1].length === 3 ? [...m[1]].map(d => d + d).join('') : m[1]; return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)) as [number, number, number]; }
  const r = c.match(/rgba?\(([^)]+)\)/);
  if (r) { const [a, b, d] = r[1].split(',').map(n => parseFloat(n)); return [a, b, d]; }
  return null;
}
const lum = ([r, g, b]: [number, number, number]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a: [number, number, number], b: [number, number, number]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (c: [number, number, number]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** the colour, moved toward black or white (whichever the background allows) until it has the contrast */
/** the contrast of two colours (1 when one can't be read) */
export function contrastOf(a: string, b: string): number { const x = rgbOf(a), y = rgbOf(b); return x && y ? contrast(x, y) : 1; }
/** a colour moved to `target`:1 against its background: towards the background when it stands out more, away
 *  from it (to black or white) when less */
export function towards(color: string, bg: string, target: number, side?: 'dark' | 'light'): string {
  let c = rgbOf(color);
  const b = rgbOf(bg);
  if (!c || !b) return color;
  // on the wrong side of the background (a light done colour where the open numbers are dark): start from the
  // background, so the colour keeps its hue but ends up on the given side
  if (side && (side === 'dark') !== (lum(c) < lum(b))) c = b;
  const now = contrast(c, b);
  if (Math.abs(now - target) < 0.1) return hex(c);
  const to: [number, number, number] = now > target ? b : (side ? side === 'dark' : lum(b) > 0.179) ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0.025; t <= 1.001; t += 0.025) {
    const m = c.map((v, i) => v + (to[i] - v) * t) as [number, number, number];
    if (now > target ? contrast(m, b) <= target : contrast(m, b) >= target) return hex(m);
  }
  return hex(to);
}
/** CIE lightness (0 black, 100 white) of a relative luminance, and back */
const lstar = (y: number) => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
const unL = (l: number) => (l > 8 ? ((l + 16) / 116) ** 3 : l / 903.3);
/** a done clue's ink: see View.ink */
export function doneInk(color: string, open: string, bg: string): string {
  const o = rgbOf(open), b = rgbOf(bg), c = rgbOf(color);
  if (!o || !b || !c) return color;
  const lb = lstar(lum(b)), lo = lstar(lum(o)), dir = lo < lb ? -1 : 1;
  const want = Math.max(0, Math.min(100, lb + dir * Math.max(14, Math.abs(lb - lo) / 3))), y = unL(want);
  const target = (Math.max(y, lum(b)) + 0.05) / (Math.min(y, lum(b)) + 0.05);
  return towards(color, bg, target, dir < 0 ? 'dark' : 'light');
}
export function readable(color: string, bg: string, min: number): string {
  const c = rgbOf(color), b = rgbOf(bg);
  if (!c || !b || contrast(c, b) >= min) return color;
  // (towards black or white, whichever gives more contrast on this background)
  const target: [number, number, number] = lum(b) > 0.179 ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0.05; t <= 1.001; t += 0.05) {
    const m = c.map((v, i) => v + (target[i] - v) * t) as [number, number, number];
    if (contrast(m, b) >= min) return hex(m);
  }
  return hex(target);
}

/** how many places a number takes in a row's clue (BoardView.numPlaces), where the numbers stand side by side */
type Places = (n: number) => number;
/** places of a pair's clue slots (a column's: one each; in a row a Mega number of two digits takes a bit more, for its box) */
const slotUnits = (slots: ReturnType<typeof bandSlots>, of: Places | null) => places(slots.map(sl => (!of ? 1
  : Math.max((sl.m ?? 0) >= 10 ? 1.6 : 1, sl.m === undefined ? 1 : of(sl.m), sl.a === undefined ? 1 : of(sl.a), sl.b === undefined ? 1 : of(sl.b)))));
const numUnits = (ns: number[], of: Places) => places(ns.map(of));
/** the same for a clue variant's tokens (an Enigma letter: only when its length is given, a wide place would tell) */
const tokUnits = (toks: Tok[], letters: Variant['letters'], of: Places) => places(toks.map(tk => {
  if (tk.s === 'n') return of(+tk.v);
  if (tk.s === 'g') return textPlaces(+tk.v);
  if (tk.s !== 'e' || !letters) return 1;
  const id = letters.name.indexOf(tk.v);
  return letters.given[id] ? of(letters.len[id]) : 1;
}));
/** a number in the plain font: two digits need half as much again ("11 11", not "1111") */
const textPlaces: Places = n => (n >= 10 ? 1.5 : 1);
/** where each part of a clue starts, in places, and how many there are in all */
function places(size: number[]) {
  const start: number[] = [];
  let t = 0;
  for (const s of size) { start.push(t); t += s; }
  return { size, start, total: t };
}

/** what a tap with a tool does to a cell: set it, erase it, or nothing (null) */
function valueFor(tool: Tool, cur: Cell): Cell | null {
  // marking: a tap on a mark or a ✕ clears it (the next tap marks). It never turns a ✕ into a mark.
  // a stroke that starts on a ✕ only clears ✕s; one that starts on an empty cell leaves the ✕s on its way alone
  if (tool === 'mark') return cur === MARK || cur === CROSS ? EMPTY : cur === EMPTY ? MARK : null;
  // filling: the first tap on a ✕ clears it, the second fills the empty cell
  if (tool === 'fill' && cur === CROSS) return EMPTY;
  const want: Cell = tool === 'fill' ? FILL : CROSS;
  // tapping a cell that already has this mark erases (and the stroke keeps erasing); marks are written over
  return cur === want ? EMPTY : blank(cur) ? want : cur === FILL && tool === 'cross' ? EMPTY : want;
}
