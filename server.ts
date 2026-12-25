import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAgentLoop, type AgentEvent, type AgentRunRequest, type ThinkingLevel } from './server/agent.ts';
import type { AgentNote, ToolId } from './server/tools.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TOOLS = new Set<ToolId>([
  'web_search',
  'url_reader',
  'calculator',
  'current_time',
  'unit_converter',
  'scratchpad',
  'text_inspector',
]);

const VALID_THINKING = new Set<ThinkingLevel>(['low', 'medium', 'high']);

function validateAgentRequest(body: unknown): AgentRunRequest | { error: string } {
  if (!body || typeof body !== 'object') {
    return { error: 'Invalid request body.' };
  }
  const b = body as Record<string, unknown>;
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (!prompt) {
    return { error: 'Prompt cannot be empty.' };
  }
  if (prompt.length > 20000) {
    return { error: 'Prompt is too long (maximum 20,000 characters).' };
  }

  const rawHistory = Array.isArray(b.history) ? b.history : [];
  const history = rawHistory
    .filter((item): item is { role: 'user' | 'assistant'; content: string } => {
      if (!item || typeof item !== 'object') return false;
      const h = item as Record<string, unknown>;
      return (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string';
    })
    .map((h) => ({ role: h.role, content: h.content.slice(0, 12000) }));

  const systemInstruction =
    typeof b.systemInstruction === 'string' ? b.systemInstruction.slice(0, 6000) : '';

  const rawTools = Array.isArray(b.enabledTools) ? b.enabledTools : [];
  const enabledTools = rawTools.filter(
    (t): t is ToolId => typeof t === 'string' && VALID_TOOLS.has(t as ToolId)
  );

  const thinkingLevel: ThinkingLevel =
    typeof b.thinkingLevel === 'string' && VALID_THINKING.has(b.thinkingLevel as ThinkingLevel)
      ? (b.thinkingLevel as ThinkingLevel)
      : 'medium';

  const rawNotes = Array.isArray(b.notes) ? b.notes : [];
  const notes: AgentNote[] = rawNotes
    .filter((n): n is AgentNote => {
      if (!n || typeof n !== 'object') return false;
      const obj = n as Record<string, unknown>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.title === 'string' &&
        typeof obj.content === 'string' &&
        typeof obj.updatedAt === 'string'
      );
    })
    .slice(0, 100);

  return {
    prompt,
    history,
    systemInstruction,
    enabledTools,
    thinkingLevel,
    notes,
  };
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '2mb' }));

  app.post('/api/agent/run', async (req: Request, res: Response) => {
    const parsed = validateAgentRequest(req.body);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const controller = new AbortController();
    let closed = false;

    req.on('close', () => {
      closed = true;
      controller.abort();
    });

    const emit = (event: AgentEvent) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      await runAgentLoop(parsed, emit, controller.signal);
    } catch (err) {
      emit({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unexpected server error.',
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Relay Agent server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
