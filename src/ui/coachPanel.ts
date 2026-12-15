import { THEMES } from '../core/types.ts';
import type { Claim, Explanation, ReviewedMove, Theme } from '../core/types.ts';
import type { App } from './app.ts';
import { indexFor, type MoveIndex, type Shown } from '../core/notation.ts';
import { h, notated } from './dom.ts';

const ERRORS: Record<string, string> = {
  not_granted: 'The Coach needs your permission to use Claude. Reload the page to be asked again.',
  rate_limited: "You've reached a Claude usage limit. Try again in a little while.",
  session_expired: 'Sign in to Claude again, then retry.',
  invalid_json: "The Coach's answer came back garbled. Try again.",
};
export const errorText = (e: unknown) => ERRORS[(e as { code?: string })?.code ?? ''] ?? "The Coach couldn't answer. Try again.";

export const claimList = (claims: Claim[], index: MoveIndex, onTap: (s: Shown) => void) => h('ul', { class: 'claims' }, ...claims.map((c) =>
  h('li', {}, h('span', { class: `tag ${c.confidence.toLowerCase()}` }, c.confidence), ' ', notated(c.text, index, onTap))));

/** A question box that keeps its answers above it. */
export function askBox(label: string, ask: (question: string) => Promise<{ claims: Claim[]; index: MoveIndex }>, onTap: (s: Shown) => void): HTMLElement {
  const answers = h('div', { 'aria-live': 'polite' }), send = h('button', {}, 'Ask');
  const input = h('input', { id: 'follow-up', placeholder: label, maxlength: 500, autocomplete: 'off' });
  const submit = async (ev: Event) => {
    ev.preventDefault();
    const q = input.value.trim();
    if (!q || send.disabled) return;
    const wait = h('p', { class: 'quiet' }, 'Thinking…');
    answers.append(h('p', { class: 'asked' }, q), wait);
    send.disabled = true; input.value = '';
    try { const { claims, index } = await ask(q); wait.replaceWith(claimList(claims, index, onTap)); }
    catch (err) { wait.replaceWith(h('p', { class: 'error' }, errorText(err))); input.value ||= q; }
    send.disabled = false;
  };
  return h('div', {}, answers, h('form', { class: 'row', onsubmit: submit }, h('label', { class: 'hidden', for: 'follow-up' }, label), input, send));
}

/** The Coach's side of one move: a question first, then the Explanation and follow-ups. */
export function coachPanel(app: App, id: string, move: ReviewedMove, onShow: (e: Explanation) => void, onTap: (s: Shown) => void): HTMLElement {
  const index = indexFor(move);
  const box = h('section', { class: 'coach', 'aria-live': 'polite' });
  const mistake = () => app.data.mistakes.get(id);

  const themePicker = () => {
    const m = mistake();
    if (!m) return null;
    const pick = h('select', { id: 'theme', onchange: () => app.setTheme(id, pick.value as Theme, true) },
      h('option', { value: '', disabled: true }, 'Not tagged yet'), ...THEMES.map((t) => h('option', { value: t }, t)));
    pick.value = m.theme ?? '';
    return h('label', { class: 'theme' }, 'Theme', pick);
  };

  const full = (e: Explanation) => {
    onShow(e);
    const coach = app.coach;
    const questions = coach && askBox('Ask about this move', async (q) => ({ claims: await coach.followUp(move, e, q), index }), onTap);
    const parts: (HTMLElement | null)[] = [claimList(e.claims, index, onTap), e.summary ? h('p', { class: 'summary' }, notated(e.summary, index, onTap)) : null, themePicker(), questions];
    box.replaceChildren(...parts.filter((x) => x !== null));
  };

  const ask = async () => {
    if (!app.coach) return;
    box.replaceChildren(h('p', { class: 'quiet' }, 'The Coach is looking at this move…'));
    try {
      const e = await app.coach.explain(id, move, app.profile);
      app.save('explanations', e);
      if (e.theme) app.setTheme(id, e.theme, false);
      if (!e.question) return full(e);
      box.replaceChildren(h('p', { class: 'question' }, notated(e.question, index, onTap)), h('button', { type: 'button', class: 'main', onclick: () => full(e) }, 'Show the answer'));
    } catch (err) {
      box.replaceChildren(h('p', { class: 'error' }, errorText(err)), h('button', { type: 'button', onclick: ask }, 'Try again'));
    }
  };

  const saved = app.data.explanations.get(id);
  if (saved) full(saved);
  else if (app.coach) box.append(h('button', { type: 'button', class: 'main', onclick: ask }, `Ask the Coach about ${move.san}`), ...[themePicker()].filter((x) => !!x));
  else box.append(h('p', { class: 'quiet' }, 'The Coach is only available when this page is open in Claude.'), ...[themePicker()].filter((x) => !!x));
  return box;
}
