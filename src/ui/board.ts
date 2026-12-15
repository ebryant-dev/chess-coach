import { targets } from '../core/game.ts';
import type { Shown } from '../core/notation.ts';
import type { Arrow, Colour } from '../core/types.ts';
import { h, svg } from './dom.ts';

const ART = import.meta.glob<string>('./pieces/*.svg', { query: '?raw', import: 'default', eager: true });
const pieceUrl = (code: string) => `data:image/svg+xml,${encodeURIComponent(ART[`./pieces/${code}.svg`])}`;
const URLS = Object.fromEntries(['w', 'b'].flatMap((c) => [...'KQRBNP'].map((p) => [c + p, pieceUrl(c + p)])));
const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

export interface BoardState {
  fen: string;
  side: Colour;
  last?: string;
  check?: boolean;
  /** A square to point out. */
  mark?: string;
  arrows?: (Arrow & { kind?: 'best' | 'coach' })[];
  /** Set while the learner may move. Receives UCI. */
  onMove?: (uci: string) => void;
}

function pieces(fen: string): Map<string, string> {
  const out = new Map<string, string>();
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const c of row) {
      if (/\d/.test(c)) { f += Number(c); continue; }
      out.set('abcdefgh'[f++] + (8 - r), (c === c.toUpperCase() ? 'w' : 'b') + c.toUpperCase());
    }
  });
  return out;
}

/** The board: tap a piece, then a square; or drag. Arrow keys move between squares. */
export class Board {
  readonly el = h('div', { class: 'board', role: 'grid', 'aria-label': 'Chessboard' });
  private state!: BoardState;
  private from: string | null = null;
  private promoting: string | null = null;
  private dragFrom: string | null = null;

  constructor() {
    this.el.addEventListener('click', (e) => this.tap(this.squareOf(e.target)));
    this.el.addEventListener('pointerdown', (e) => { this.dragFrom = this.squareOf(e.target); });
    this.el.addEventListener('pointerup', (e) => {
      const from = this.dragFrom, to = this.squareOf(document.elementFromPoint(e.clientX, e.clientY));
      this.dragFrom = null;
      if (!from || !to || from === to || !this.canPick(from)) return;
      this.from = from;
      this.tap(to);
    });
    this.el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
      const cells = [...this.el.querySelectorAll<HTMLElement>('[data-sq]')];
      const i = cells.indexOf(document.activeElement as HTMLElement);
      if (!step || i < 0) return;
      e.preventDefault(); e.stopPropagation();
      cells[i + step]?.focus();
    });
  }

  /** Shows tapped notation: a move as an arrow on its own position, or a square on this one. */
  show(s: Shown) {
    if ('square' in s) this.set({ ...this.state, mark: s.square });
    else this.set({ fen: s.fen, side: this.state.side, arrows: [{ from: s.uci.slice(0, 2), to: s.uci.slice(2, 4) }] });
    this.el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  private squareOf(t: EventTarget | null) { return t instanceof Element ? t.closest<HTMLElement>('[data-sq]')?.dataset.sq ?? null : null; }
  private canPick(sq: string) { return !!this.state.onMove && pieces(this.state.fen).get(sq)?.[0] === this.state.fen.split(' ')[1]; }

  set(state: BoardState) {
    if (state.fen !== this.state?.fen || !state.onMove) this.from = this.promoting = null;
    this.state = state;
    this.draw();
  }

  private tap(sq: string | null) {
    if (!sq || !this.state.onMove || this.promoting) return;
    const target = this.from && targets(this.state.fen, this.from).find((t) => t.to === sq);
    if (target && target.promotes) { this.promoting = sq; return this.draw(); }
    if (target) { const uci = this.from + sq; this.from = null; return this.state.onMove(uci); }
    this.from = this.canPick(sq) && sq !== this.from ? sq : null;
    this.draw();
  }

  private draw() {
    const { fen, side, last, check, mark, arrows = [], onMove } = this.state;
    const at = pieces(fen), turn = fen.split(' ')[1];
    const dots = new Set(this.from ? targets(fen, this.from).map((t) => t.to) : []);
    const focused = this.squareOf(document.activeElement);
    const files = side === 'w' ? [...'abcdefgh'] : [...'hgfedcba'];
    const ranks = side === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const rows = ranks.map((r, ri) => h('div', { role: 'row' }, ...files.map((f, fi) => {
      const sq = f + r, p = at.get(sq);
      const cls = [(fi + ri) % 2 ? 'dark' : 'light', (last?.slice(0, 2) === sq || last?.slice(2, 4) === sq) && 'last',
        this.from === sq && 'from', dots.has(sq) && (p ? 'take' : 'dot'), check && p === `${turn}K` && 'check', mark === sq && 'mark'].filter(Boolean).join(' ');
      const name = p ? `${sq}, ${p[0] === 'w' ? 'white' : 'black'} ${NAMES[p[1]]}` : sq;
      const tab = sq === (focused ?? files[0] + ranks[7]) ? 0 : -1;
      return h('button', { type: 'button', role: 'gridcell', class: cls, 'data-sq': sq, tabindex: tab, 'aria-label': name, 'aria-selected': this.from === sq ? 'true' : undefined },
        p && h('img', { src: URLS[p], alt: '', draggable: 'false' }),
        fi === 0 && h('i', { class: 'rank' }, r), ri === 7 && h('i', { class: 'file' }, f));
    })));
    const xy = (sq: string) => [files.indexOf(sq[0]) + 0.5, ranks.indexOf(Number(sq[1])) + 0.5];
    const layer = svg('svg', { viewBox: '0 0 8 8', class: 'arrows', 'aria-hidden': 'true' }, ...arrows.map((a) => {
      const [x1, y1] = xy(a.from), [x2, y2] = xy(a.to);
      const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      const bx = x2 - ux * 0.42, by = y2 - uy * 0.42;
      return svg('g', { class: a.kind ?? 'coach' },
        svg('line', { x1: x1 + ux * 0.2, y1: y1 + uy * 0.2, x2: bx, y2: by }),
        svg('polygon', { points: `${x2 - ux * 0.06},${y2 - uy * 0.06} ${bx - uy * 0.24},${by + ux * 0.24} ${bx + uy * 0.24},${by - ux * 0.24}` }));
    }));
    this.el.replaceChildren(...rows, layer);
    this.el.classList.toggle('live', !!onMove);
    if (this.promoting) {
      const move = this.from! + this.promoting;
      const pick = (code: string) => { this.from = this.promoting = null; if (code) this.state.onMove?.(move + code); else this.draw(); };
      this.el.append(h('div', { class: 'promote', role: 'dialog', 'aria-label': 'Promote to' },
        ...['q', 'r', 'b', 'n'].map((c) => h('button', { type: 'button', 'aria-label': NAMES[c.toUpperCase()], onclick: (e: Event) => { e.stopPropagation(); pick(c); } }, h('img', { src: URLS[turn + c.toUpperCase()], alt: '' }))),
        h('button', { type: 'button', onclick: (e: Event) => { e.stopPropagation(); pick(''); } }, 'Cancel')));
    }
    if (focused) this.el.querySelector<HTMLElement>(`[data-sq="${focused}"]`)?.focus();
  }
}
