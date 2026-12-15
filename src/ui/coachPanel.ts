import { THEMES } from '../core/types.ts';
import type { Claim, Explanation, ReviewedMove, Theme } from '../core/types.ts';
import type { App } from './app.ts';
import { h } from './dom.ts';

const ERRORS: Record<string, string> = {
  not_granted: 'The Coach needs your permission to use Claude. Reload the page to be asked again.',
  rate_limited: "You've reached a Claude usage limit. Try again in a little while.",
  session_expired: 'Sign in to Claude again, then retry.',
  invalid_json: "The Coach's answer came back garbled. Try again.",
};
const errorText = (e: unknown) => ERRORS[(e as { code?: string })?.code ?? ''] ?? "The Coach couldn't answer. Try again.";

const claimList = (claims: Claim[]) => h('ul', { class: 'claims' }, ...claims.map((c) =>
  h('li', {}, h('span', { class: `tag ${c.confidence.toLowerCase()}` }, c.confidence), ' ', c.text)));

/** The Coach's side of one move: a question first, then the Explanation and follow-ups. */
export function coachPanel(app: App, id: string, move: ReviewedMove, onShow: (e: Explanation) => void): HTMLElement {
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
    const answers = h('div'), input = h('input', { id: 'follow-up', placeholder: 'Ask about this move', maxlength: 300, autocomplete: 'off' });
    const send = h('button', {}, 'Ask');
    const form = h('form', {
      class: 'row', onsubmit: async (ev: Event) => {
        ev.preventDefault();
        const q = input.value.trim();
        if (!q || !app.coach || send.disabled) return;
        const out = h('div', {}, h('p', { class: 'asked' }, q), h('p', { class: 'quiet' }, 'Thinking…'));
        answers.append(out); send.disabled = true; input.value = '';
        try { out.lastChild!.replaceWith(claimList(await app.coach.followUp(move, e, q))); }
        catch (err) { out.lastChild!.replaceWith(h('p', { class: 'error' }, errorText(err))); }
        send.disabled = false;
      },
    }, h('label', { class: 'hidden', for: 'follow-up' }, 'Ask about this move'), input, send);
    const parts: (HTMLElement | null)[] = [claimList(e.claims), e.summary ? h('p', { class: 'summary' }, e.summary) : null, themePicker(), answers, app.coach ? form : null];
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
      box.replaceChildren(h('p', { class: 'question' }, e.question), h('button', { type: 'button', class: 'main', onclick: () => full(e) }, 'Show the answer'));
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
