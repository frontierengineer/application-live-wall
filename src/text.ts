import type { Failure, ToastInput, Unavailable } from '../../application';

interface Translator { translate(token: string, language?: string): string }

// The words for a token, with each {name} in them replaced by its value.
export function text(context: Translator, token: string, values: Record<string, string | number> = {}): string {
  return context.translate(token).replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

const asSentence = (said: string): string => {
  const trimmed = said.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

// What to say of a change the wall did not take.
export function notKept(context: Translator, answer: Failure | Unavailable): ToastInput {
  return { text: text(context, 'toast.not_kept', { reason: asSentence(answer.message) }), tone: 'danger' };
}
