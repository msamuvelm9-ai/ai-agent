import { GoogleGenAI } from '@google/genai';
import {
  buildToolsList,
  executeCustomTool,
  type AgentNote,
  type ToolId,
} from './tools.ts';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentRunRequest {
  prompt: string;
  history: HistoryTurn[];
  systemInstruction: string;
  enabledTools: ToolId[];
  thinkingLevel: ThinkingLevel;
  notes: AgentNote[];
}

export interface SourceLink {
  url: string;
  title?: string;
}

export type AgentEvent =
  | { type: 'thought'; id: string; text: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; result: Record<string, unknown>; durationMs: number; ok: boolean }
  | { type: 'search_step'; id: string; queries: string[] }
  | { type: 'url_step'; id: string; urls: string[] }
  | { type: 'notes_updated'; notes: AgentNote[] }
  | { type: 'output'; text: string; sources: SourceLink[] }
  | { type: 'done'; durationMs: number; toolCallCount: number }
  | { type: 'error'; message: string };

const MAX_AGENT_ITERATIONS = 6;
const MODEL_NAME = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check the Settings > Secrets panel and try again.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return 'The Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return 'Rate limit or quota reached for the Gemini API. Please wait a moment and try again, or check billing in Settings > Secrets.';
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return `Model "${MODEL_NAME}" was not found or is unavailable for this key.`;
  }
  return raw;
}

function extractThoughtText(step: Record<string, unknown>): string {
  const summary = step.summary;
  if (!Array.isArray(summary)) return '';
  return summary
    .filter((c): c is { type: string; text?: string } => Boolean(c) && typeof c === 'object')
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text ?? '')
    .join('')
    .trim();
}

function extractModelOutputAndSources(steps: Array<Record<string, unknown>>): {
  text: string;
  sources: SourceLink[];
} {
  let text = '';
  const sourceMap = new Map<string, SourceLink>();

  for (const step of steps) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'text' && typeof b.text === 'string') {
          text += b.text;
          if (Array.isArray(b.annotations)) {
            for (const ann of b.annotations) {
              if (!ann || typeof ann !== 'object') continue;
              const a = ann as Record<string, unknown>;
              if (a.type === 'url_citation' && typeof a.url === 'string' && /^https?:\/\//i.test(a.url)) {
                if (!sourceMap.has(a.url)) {
                  sourceMap.set(a.url, {
                    url: a.url,
                    title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : undefined,
                  });
                }
              }
            }
          }
        }
      }
    }
  }

  return {
    text: text.trim(),
    sources: Array.from(sourceMap.values()),
  };
}

function extractSearchQueries(step: Record<string, unknown>): string[] {
  const queries: string[] = [];
  const args = step.arguments as Record<string, unknown> | undefined;
  if (args && Array.isArray(args.queries)) {
    for (const q of args.queries) {
      if (typeof q === 'string' && q.trim()) queries.push(q.trim());
    }
  } else if (typeof step.query === 'string' && step.query.trim()) {
    queries.push(step.query.trim());
  }
  return queries;
}

function extractUrls(step: Record<string, unknown>): string[] {
  const urls: string[] = [];
  const args = step.arguments as Record<string, unknown> | undefined;
  if (args && Array.isArray(args.urls)) {
    for (const u of args.urls) {
      if (typeof u === 'string' && u.trim()) urls.push(u.trim());
    }
  }
  return urls;
}

export async function runAgentLoop(
  req: AgentRunRequest,
  emit: (event: AgentEvent) => void,
  signal: AbortSignal
): Promise<void> {
  const startedAt = Date.now();
  let toolCallCount = 0;

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    emit({ type: 'error', message: formatErrorMessage(err) });
    return;
  }

  let currentNotes: AgentNote[] = Array.isArray(req.notes) ? [...req.notes] : [];
  const tools = buildToolsList(req.enabledTools);

  const systemParts: string[] = [];
  if (req.systemInstruction.trim()) {
    systemParts.push(req.systemInstruction.trim());
  }
  systemParts.push(
    'You are an autonomous AI agent with access to tools. When a task benefits from exact calculation, current time, unit conversion, web search, URL inspection, text analysis, or saving/reading notes, call the appropriate tool instead of guessing. Be concise, accurate, and clear in your final answer.'
  );
  if (req.enabledTools.includes('scratchpad') && currentNotes.length > 0) {
    const titles = currentNotes.slice(0, 12).map((n) => `"${n.title}"`).join(', ');
    systemParts.push(`The user currently has ${currentNotes.length} saved scratchpad note(s): ${titles}.`);
  }
  const fullSystemInstruction = systemParts.join('\n\n');

  // Construct stateless input replay array using prior conversation context + current prompt
  const replaySteps: Array<Record<string, unknown>> = [];
  const recentHistory = req.history.slice(-16);
  for (const turn of recentHistory) {
    if (!turn.content.trim()) continue;
    if (turn.role === 'user') {
      replaySteps.push({
        type: 'user_input',
        content: [{ type: 'text', text: turn.content }],
      });
    } else {
      replaySteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: turn.content }],
      });
    }
  }
  replaySteps.push({
    type: 'user_input',
    content: [{ type: 'text', text: req.prompt }],
  });

  const collectedSources = new Map<string, SourceLink>();
  let finalText = '';

  try {
    for (let iteration = 0; iteration < MAX_AGENT_ITERATIONS; iteration++) {
      if (signal.aborted) return;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: replaySteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: fullSystemInstruction,
        ...(tools.length > 0
          ? { tools: tools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'] }
          : {}),
        generation_config: {
          thinking_level: req.thinkingLevel,
        },
        store: false,
      });

      if (signal.aborted) return;

      const steps = (interaction.steps ?? []) as unknown as Array<Record<string, unknown>>;

      const functionCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];

      for (let idx = 0; idx < steps.length; idx++) {
        const step = steps[idx];
        const stepType = typeof step.type === 'string' ? step.type : '';

        if (stepType === 'thought') {
          const thoughtText = extractThoughtText(step);
          if (thoughtText) {
            emit({
              type: 'thought',
              id: `thought_${iteration}_${idx}`,
              text: thoughtText,
            });
          }
        } else if (stepType === 'google_search_call') {
          const queries = extractSearchQueries(step);
          toolCallCount++;
          emit({
            type: 'search_step',
            id: typeof step.id === 'string' ? step.id : `search_${iteration}_${idx}`,
            queries,
          });
        } else if (stepType === 'url_context_call') {
          const urls = extractUrls(step);
          toolCallCount++;
          emit({
            type: 'url_step',
            id: typeof step.id === 'string' ? step.id : `url_${iteration}_${idx}`,
            urls,
          });
        } else if (stepType === 'function_call') {
          const id = typeof step.id === 'string' ? step.id : `call_${iteration}_${idx}`;
          const name = typeof step.name === 'string' ? step.name : '';
          const args =
            step.arguments && typeof step.arguments === 'object'
              ? (step.arguments as Record<string, unknown>)
              : {};
          functionCalls.push({ id, name, args });
        }
      }

      const { text: stepOutput, sources } = extractModelOutputAndSources(steps);
      for (const s of sources) {
        if (!collectedSources.has(s.url)) collectedSources.set(s.url, s);
      }

      if (functionCalls.length === 0) {
        finalText =
          stepOutput ||
          (typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '');
        break;
      }

      // Append all returned steps to replay array to preserve thought signatures & tool calls
      replaySteps.push(...steps);

      // Execute each requested custom tool and append function_result steps
      const resultSteps: Array<Record<string, unknown>> = [];
      for (const call of functionCalls) {
        if (signal.aborted) return;
        toolCallCount++;
        emit({ type: 'tool_call', id: call.id, name: call.name, args: call.args });

        const toolStart = Date.now();
        const result = await executeCustomTool(call.name, call.args, {
          notes: currentNotes,
          onNotesChange: (next) => {
            currentNotes = next;
            emit({ type: 'notes_updated', notes: currentNotes });
          },
        });
        const durationMs = Date.now() - toolStart;
        const ok = result.ok !== false;

        emit({
          type: 'tool_result',
          id: call.id,
          name: call.name,
          result,
          durationMs,
          ok,
        });

        resultSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(result),
        });
      }

      replaySteps.push(...resultSteps);
    }

    if (signal.aborted) return;

    emit({
      type: 'output',
      text:
        finalText ||
        'I completed the requested tool steps but reached the iteration limit before producing a final summary.',
      sources: Array.from(collectedSources.values()),
    });

    emit({
      type: 'done',
      durationMs: Date.now() - startedAt,
      toolCallCount,
    });
  } catch (err) {
    if (signal.aborted) return;
    emit({ type: 'error', message: formatErrorMessage(err) });
  }
}
