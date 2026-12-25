import type { AgentConfig, AgentNote, ConversationThread } from '../types.ts';
import { DEFAULT_CONFIG } from './defaults.ts';

const THREADS_KEY = 'relay_agent_threads_v1';
const NOTES_KEY = 'relay_agent_notes_v1';
const CONFIG_KEY = 'relay_agent_config_v1';
const ACTIVE_THREAD_KEY = 'relay_agent_active_thread_v1';

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function createEmptyThread(): ConversationThread {
  const now = new Date().toISOString();
  return {
    id: `thread_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New chat',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function loadThreads(): ConversationThread[] {
  const stored = safeRead<ConversationThread[]>(THREADS_KEY, []);
  if (!Array.isArray(stored)) return [];
  return stored.map((t) => ({
    ...t,
    messages: Array.isArray(t.messages)
      ? t.messages.map((m) => ({ ...m, isStreaming: false }))
      : [],
  }));
}

export function saveThreads(threads: ConversationThread[]): void {
  safeWrite(THREADS_KEY, threads);
}

export function loadActiveThreadId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_THREAD_KEY);
  } catch {
    return null;
  }
}

export function saveActiveThreadId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_THREAD_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export function loadNotes(): AgentNote[] {
  const stored = safeRead<AgentNote[]>(NOTES_KEY, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveNotes(notes: AgentNote[]): void {
  safeWrite(NOTES_KEY, notes);
}

export function loadConfig(): AgentConfig {
  const stored = safeRead<Partial<AgentConfig>>(CONFIG_KEY, {});
  return {
    systemInstruction:
      typeof stored.systemInstruction === 'string'
        ? stored.systemInstruction
        : DEFAULT_CONFIG.systemInstruction,
    enabledTools: Array.isArray(stored.enabledTools)
      ? stored.enabledTools
      : [...DEFAULT_CONFIG.enabledTools],
    thinkingLevel:
      stored.thinkingLevel === 'low' ||
      stored.thinkingLevel === 'medium' ||
      stored.thinkingLevel === 'high'
        ? stored.thinkingLevel
        : DEFAULT_CONFIG.thinkingLevel,
    activePresetId:
      typeof stored.activePresetId === 'string'
        ? stored.activePresetId
        : DEFAULT_CONFIG.activePresetId,
  };
}

export function saveConfig(config: AgentConfig): void {
  safeWrite(CONFIG_KEY, config);
}
