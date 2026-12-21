// Opt-in play recordings (Options → "Help with the difficulty"): every move of a solve with its time, sent to the
// server's telemetry.php after the puzzle is solved. Used offline (tools/) to fit the par times to how people
// really play, and to find where the controls trip people up. Nothing is recorded unless the option is on.
//
// An event is [ms since the start, code, ...data]. Codes:
//   f x m e  fill / cross / mark / erase a cell: x, y, result (0 ok, 1 mistake caught, 2 no change), colour, on the trial layer (1)
//   u        undo (1 done, 0 nothing to undo)          T K D   trial: start / keep / discard
//   F C      marks filled in / cleared (pause menu)     L       finished lines crossed by lazy mode
//   s        stroke start: input (m mouse, t touch, p pen, k keys or pad), x, y, tool (f x m), button
//   S X      stroke end / cancelled by a second finger  z       pinch or pan of the view
//   t        tool chosen: f x m                         c       colour chosen: index
//   q        tap beside the board (quick tool switch)   Z       zoom lens on/off
//   p r      pause menu opened / closed                 h v     app hidden / visible again
//   g l w    logic hints on/off, lazy on/off, mistakes shown   R   hint roulette spin
//
// A recording (app.ts solved, v 2) also carries what can't be worked out later from the rest: mx (the variant's
// data), daily / via (played in a daily or a mix), elo and rated (the player's PixELO and rated solves in the mode
// before this one), par, pr and points (as shown and given), design and cell (CSS px at the first move and at the
// end), platform and dpr, tz (minutes east of UTC), uptime (minutes since the app started), session (solves so far),
// week (played in the mode of the week) and note (the mode's two sentences were on the start screen).
export type RecEvent = Array<string | number>;
export const REC_MAX_EVENTS = 20000;

export class PlayRecorder {
  private readonly t0 = performance.now();
  readonly ev: RecEvent[] = [];
  /** the board as it was when recording began (crosses on empty lines, a resumed board) */
  start = '';
  log = (...a: Array<string | number>) => {
    if (this.ev.length < REC_MAX_EVENTS) this.ev.push([Math.round(performance.now() - this.t0), ...a]);
  };
}
