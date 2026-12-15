import { readNotation, type MoveIndex, type Shown } from '../core/notation.ts';

type Child = Node | string | number | false | null | undefined;
type Props = Record<string, unknown>;

/** Builds an element. Text children are always set as text, never markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string | number => c !== false && c !== null && c !== undefined).map((c) => (typeof c === 'number' ? String(c) : c)));
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, props: Record<string, string | number> = {}, ...children: Node[]): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** Text with its notation tappable. */
export function notated(text: string, index: MoveIndex, onTap: (s: Shown) => void): HTMLElement {
  return h('span', {}, ...readNotation(text, index).map((s) => (s.show
    ? h('button', { type: 'button', class: 'san', 'aria-label': `Show ${s.text} on the board`, onclick: () => onTap(s.show!) }, s.text) : s.text)));
}

/** A button that needs a second tap, in place of a confirm dialog. */
export function confirmButton(label: string, again: string, act: () => void): HTMLButtonElement {
  let armed = false;
  const b = h('button', {
    type: 'button', onclick: () => {
      if (armed) return act();
      armed = true; b.textContent = again;
      setTimeout(() => { armed = false; b.textContent = label; }, 3000);
    },
  }, label);
  return b;
}
