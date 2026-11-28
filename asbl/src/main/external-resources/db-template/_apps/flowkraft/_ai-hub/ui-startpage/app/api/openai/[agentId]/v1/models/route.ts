import { handleModels } from '../../../../../../src/services/letta-code/openaiHandler';

/** GET /api/openai/<agent>/v1/models: the agents as OpenAI models, `letta:<agent>` (src/services/letta-code/openaiHandler.ts). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return handleModels();
}
