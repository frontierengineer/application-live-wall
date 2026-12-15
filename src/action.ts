import type { ActionContext, Failure, Unavailable } from '../../application';
import { addTile, isColor, LONGEST_TEXT, refused } from './tiles.ts';

// Puts a message on the wall, for a person from the palette or for an agent as a tool.
export async function putMessage(context: ActionContext, input: Record<string, unknown>): Promise<void | Failure | Unavailable> {
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (message === '') return refused(context.translate('action.empty'), 'message');
  if (message.length > LONGEST_TEXT) return refused(context.translate('action.long'), 'message');
  const color = isColor(input.color) ? input.color : null;
  const added = await addTile(context, message, color, { by: context.currentSurface.id, agent: context.sessionId !== null });
  if (!added.ok) return added;
  // A deck that shows the wall shows the message; anywhere else, the person is told it is there.
  const shown = await context.panels.inDeck();
  if (!shown.ok || shown.value.length === 0) await context.toasts.show({ text: context.translate('action.done'), tone: 'success' });
}
