export type ToolId =
  | 'web_search'
  | 'url_reader'
  | 'calculator'
  | 'current_time'
  | 'unit_converter'
  | 'scratchpad'
  | 'text_inspector';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface AgentNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

export interface SourceLink {
  url: string;
  title?: string;
}

export type TraceStep =
  | { kind: 'thought'; id: string; text: string }
  | { kind: 'search'; id: string; queries: string[] }
  | { kind: 'url'; id: string; urls: string[] }
  | {
      kind: 'tool';
      id: string;
      name: string;
      args: Record<string, unknown>;
      result?: Record<string, unknown>;
      durationMs?: number;
      status: 'running' | 'ok' | 'error';
    };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  steps?: TraceStep[];
  sources?: SourceLink[];
  durationMs?: number;
  toolCallCount?: number;
  error?: string;
  isStreaming?: boolean;
}

export interface ConversationThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface AgentConfig {
  systemInstruction: string;
  enabledTools: ToolId[];
  thinkingLevel: ThinkingLevel;
  activePresetId: string;
}

export interface ToolMetadata {
  id: ToolId;
  label: string;
  description: string;
  functionName?: string;
}

export interface AgentPreset {
  id: string;
  label: string;
  description: string;
  systemInstruction: string;
  enabledTools: ToolId[];
  thinkingLevel: ThinkingLevel;
}

export type AgentStreamEvent =
  | { type: 'thought'; id: string; text: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | {
      type: 'tool_result';
      id: string;
      name: string;
      result: Record<string, unknown>;
      durationMs: number;
      ok: boolean;
    }
  | { type: 'search_step'; id: string; queries: string[] }
  | { type: 'url_step'; id: string; urls: string[] }
  | { type: 'notes_updated'; notes: AgentNote[] }
  | { type: 'output'; text: string; sources: SourceLink[] }
  | { type: 'done'; durationMs: number; toolCallCount: number }
  | { type: 'error'; message: string };
