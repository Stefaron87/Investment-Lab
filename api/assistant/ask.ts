import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import {
  askEnginesAssistant,
  AssistantChatMessage,
  AssistantWorkspaceSnapshot,
} from '../_lib/assistantProvider.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';

export async function handleAssistantAskRequest(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Metodo non consentito. Usa POST.' });
    return;
  }

  try {
    await verifyOwnerRequest(req);
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(401).json({ error: 'Autenticazione non valida.' });
    return;
  }

  const body = parseJsonBody<{
    messages?: unknown;
    contextSnapshot?: unknown;
  }>(req);

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'Richiesta non valida: manca la cronologia messaggi.' });
    return;
  }

  const messages: AssistantChatMessage[] = body.messages
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as { role?: unknown }).role === 'user' ||
          (item as { role?: unknown }).role === 'assistant') &&
        typeof (item as { content?: unknown }).content === 'string'
    )
    .slice(-12);

  if (messages.length === 0) {
    res.status(400).json({ error: 'Nessun messaggio valido fornito.' });
    return;
  }

  const contextSnapshot =
    body.contextSnapshot && typeof body.contextSnapshot === 'object'
      ? (body.contextSnapshot as AssistantWorkspaceSnapshot)
      : ({} as AssistantWorkspaceSnapshot);

  try {
    const result = await askEnginesAssistant({ messages, contextSnapshot });
    res.status(200).json(result);
  } catch (err) {
    const statusCode =
      err instanceof Error && typeof (err as Error & { statusCode?: number }).statusCode === 'number'
        ? (err as Error & { statusCode?: number }).statusCode!
        : 503;
    const message =
      err instanceof Error ? err.message : 'Errore interno dell’assistente.';
    res.status(statusCode).json({ error: message });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleAssistantAskRequest(req, res);
}
