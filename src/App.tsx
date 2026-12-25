import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Menu,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type {
  AgentConfig,
  AgentNote,
  AgentStreamEvent,
  ChatMessage,
  ConversationThread,
  TraceStep,
} from './types.ts';
import { AGENT_PRESETS, STARTER_PROMPTS } from './lib/defaults.ts';
import {
  createEmptyThread,
  loadActiveThreadId,
  loadConfig,
  loadNotes,
  loadThreads,
  saveActiveThreadId,
  saveConfig,
  saveNotes,
  saveThreads,
} from './lib/storage.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { Inspector, type InspectorTab } from './components/Inspector.tsx';
import { MessageItem } from './components/MessageItem.tsx';

function deriveThreadTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length > 48 ? `${cleaned.slice(0, 48).trimEnd()}…` : cleaned;
}

export default function App() {
  const [threads, setThreads] = useState<ConversationThread[]>(() => {
    const loaded = loadThreads();
    return loaded.length > 0 ? loaded : [createEmptyThread()];
  });

  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const loaded = loadThreads();
    const savedId = loadActiveThreadId();
    if (savedId && loaded.some((t) => t.id === savedId)) return savedId;
    if (loaded.length > 0) return loaded[0].id;
    return '';
  });

  const [config, setConfig] = useState<AgentConfig>(() => loadConfig());
  const [notes, setNotes] = useState<AgentNote[]>(() => loadNotes());
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('configure');

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Ensure activeThreadId always points to an existing thread
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];

  useEffect(() => {
    if (activeThread && activeThread.id !== activeThreadId) {
      setActiveThreadId(activeThread.id);
    }
  }, [activeThread, activeThreadId]);

  useEffect(() => {
    saveThreads(threads);
  }, [threads]);

  useEffect(() => {
    if (activeThread) {
      saveActiveThreadId(activeThread.id);
    }
  }, [activeThread]);

  useEffect(() => {
    saveConfig(config);
  }, [config]);

  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages.length, isRunning]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const updateAssistantMessage = (
    threadId: string,
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        return {
          ...t,
          updatedAt: new Date().toISOString(),
          messages: t.messages.map((m) => (m.id === messageId ? updater(m) : m)),
        };
      })
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  };

  const handleSend = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || isRunning || !activeThread) return;

    const threadId = activeThread.id;
    const nowIso = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      content: prompt,
      createdAt: nowIso,
    };

    const assistantMsgId = `msg_a_${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: nowIso,
      steps: [],
      sources: [],
      isStreaming: true,
    };

    // Snapshot conversation history prior to this turn
    const historyPayload = activeThread.messages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        const isFirstMessage = t.messages.length === 0;
        return {
          ...t,
          title: isFirstMessage ? deriveThreadTitle(prompt) : t.title,
          updatedAt: nowIso,
          messages: [...t.messages, userMsg, assistantMsg],
        };
      })
    );

    if (!overridePrompt) setInput('');
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          history: historyPayload,
          systemInstruction: config.systemInstruction,
          enabledTools: config.enabledTools,
          thinkingLevel: config.thinkingLevel,
          notes,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errorMessage = `Request failed (${response.status}).`;
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) errorMessage = data.error;
        } catch {
          // Keep default error message
        }
        updateAssistantMessage(threadId, assistantMsgId, (m) => ({
          ...m,
          error: errorMessage,
          isStreaming: false,
        }));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body is unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      const applyEvent = (event: AgentStreamEvent) => {
        if (event.type === 'notes_updated') {
          setNotes(event.notes);
          return;
        }

        if (event.type === 'thought') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            steps: [...(m.steps ?? []), { kind: 'thought', id: event.id, text: event.text }],
          }));
          return;
        }

        if (event.type === 'search_step') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            steps: [...(m.steps ?? []), { kind: 'search', id: event.id, queries: event.queries }],
          }));
          return;
        }

        if (event.type === 'url_step') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            steps: [...(m.steps ?? []), { kind: 'url', id: event.id, urls: event.urls }],
          }));
          return;
        }

        if (event.type === 'tool_call') {
          const step: TraceStep = {
            kind: 'tool',
            id: event.id,
            name: event.name,
            args: event.args,
            status: 'running',
          };
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            steps: [...(m.steps ?? []), step],
          }));
          return;
        }

        if (event.type === 'tool_result') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            steps: (m.steps ?? []).map((s) =>
              s.kind === 'tool' && s.id === event.id
                ? {
                    ...s,
                    result: event.result,
                    durationMs: event.durationMs,
                    status: event.ok ? 'ok' : 'error',
                  }
                : s
            ),
          }));
          return;
        }

        if (event.type === 'output') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            content: event.text,
            sources: event.sources,
          }));
          return;
        }

        if (event.type === 'done') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            durationMs: event.durationMs,
            toolCallCount: event.toolCallCount,
            isStreaming: false,
          }));
          return;
        }

        if (event.type === 'error') {
          updateAssistantMessage(threadId, assistantMsgId, (m) => ({
            ...m,
            error: event.message,
            isStreaming: false,
          }));
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const event = JSON.parse(jsonStr) as AgentStreamEvent;
            applyEvent(event);
          } catch {
            // Skip malformed SSE frame
          }
        }
      }

      // Ensure streaming flag is cleared when stream ends cleanly
      updateAssistantMessage(threadId, assistantMsgId, (m) =>
        m.isStreaming ? { ...m, isStreaming: false } : m
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        updateAssistantMessage(threadId, assistantMsgId, (m) => ({
          ...m,
          content: m.content || 'Stopped before finishing.',
          isStreaming: false,
        }));
      } else {
        updateAssistantMessage(threadId, assistantMsgId, (m) => ({
          ...m,
          error: err instanceof Error ? err.message : 'Unable to reach the agent server.',
          isStreaming: false,
        }));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsRunning(false);
    }
  };

  const handleNewThread = () => {
    if (isRunning) handleStop();
    const next = createEmptyThread();
    setThreads((prev) => [next, ...prev]);
    setActiveThreadId(next.id);
    setInput('');
  };

  const handleDeleteThread = (id: string) => {
    if (id === activeThreadId && isRunning) {
      handleStop();
    }
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (id === activeThreadId) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSaveNote = (title: string, content: string, existingId?: string) => {
    const nowIso = new Date().toISOString();
    setNotes((prev) => {
      if (existingId) {
        return prev.map((n) => (n.id === existingId ? { ...n, title, content, updatedAt: nowIso } : n));
      }
      return [
        {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title,
          content,
          updatedAt: nowIso,
        },
        ...prev,
      ];
    });
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleClearNotes = () => {
    setNotes([]);
  };

  const handleOpenNotes = () => {
    setInspectorTab('notes');
    setInspectorOpen(true);
  };

  const activePresetLabel =
    AGENT_PRESETS.find((p) => p.id === config.activePresetId)?.label ?? 'Custom';
  const depthLabel =
    config.thinkingLevel === 'low'
      ? 'Low depth'
      : config.thinkingLevel === 'medium'
        ? 'Medium depth'
        : 'High depth';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F7F8FA] text-[#111827]">
      {/* Desktop Left Sidebar */}
      <div className="hidden lg:flex h-full">
        <Sidebar
          threads={threads}
          activeThreadId={activeThread?.id ?? ''}
          noteCount={notes.length}
          onSelectThread={(id) => {
            if (isRunning) handleStop();
            setActiveThreadId(id);
          }}
          onNewThread={handleNewThread}
          onDeleteThread={handleDeleteThread}
          onOpenNotes={handleOpenNotes}
        />
      </div>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-[#111827]/25 cursor-default"
          />
          <div className="relative z-10 h-full">
            <Sidebar
              threads={threads}
              activeThreadId={activeThread?.id ?? ''}
              noteCount={notes.length}
              onSelectThread={(id) => {
                if (isRunning) handleStop();
                setActiveThreadId(id);
              }}
              onNewThread={handleNewThread}
              onDeleteThread={handleDeleteThread}
              onOpenNotes={handleOpenNotes}
              onCloseMobile={() => setSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Header */}
        <header className="h-14 px-4 lg:px-6 flex items-center justify-between gap-4 bg-[#FFFFFF] border-b border-[#E2E6EC] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F5F8] transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-[15px] font-semibold text-[#111827] truncate">
              {activeThread?.title || 'New chat'}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setInspectorOpen((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              inspectorOpen
                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]'
                : 'border-[#E2E6EC] bg-[#FFFFFF] text-[#374151] hover:bg-[#F9FAFB]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Agent settings</span>
          </button>
        </header>

        {/* Scrollable Message Stream */}
        <main className="flex-1 overflow-y-auto px-4 lg:px-8 py-6">
          <div className="max-w-3xl mx-auto">
            {activeThread && activeThread.messages.length === 0 ? (
              <div className="pt-8 md:pt-16 pb-6">
                <div className="mb-8">
                  <h2
                    className="font-display text-3xl md:text-[34px] font-semibold tracking-tight text-[#111827] leading-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    What should the agent work on?
                  </h2>
                  <p className="mt-2.5 text-[15px] text-[#4B5563] max-w-xl leading-relaxed">
                    Relay plans step by step and calls real tools—web search, URL reading, exact math, unit conversions, timezone lookup, text checks, and saved notes.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void handleSend(item.prompt)}
                      className="text-left p-4 rounded-xl border border-[#E2E6EC] bg-[#FFFFFF] hover:border-[#BFDBFE] hover:bg-[#FBFCFE] transition-colors cursor-pointer group"
                    >
                      <div className="text-[14px] font-semibold text-[#111827] group-hover:text-[#1D4ED8] transition-colors">
                        {item.title}
                      </div>
                      <p className="mt-1 text-[13px] text-[#4B5563] leading-relaxed">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-7 pb-4">
                {activeThread?.messages.map((msg) => (
                  <MessageItem key={msg.id} message={msg} />
                ))}
                <div ref={scrollEndRef} />
              </div>
            )}
          </div>
        </main>

        {/* Bottom Composer */}
        <footer className="px-4 lg:px-8 pb-4 pt-2 bg-[#F7F8FA] shrink-0">
          <div className="max-w-3xl mx-auto">
            <div className="rounded-xl border border-[#D8DEE6] bg-[#FFFFFF] focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#DBEAFE] transition-shadow">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={1}
                placeholder="Ask a question or give the agent a multi-step task…"
                disabled={isRunning}
                className="w-full px-4 pt-3.5 pb-2 bg-transparent text-[15px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none resize-none max-h-[180px] disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-3 px-3 pb-2.5 pt-1">
                <div className="flex items-center gap-2 text-xs text-[#6B7280] min-w-0 truncate tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('configure');
                      setInspectorOpen(true);
                    }}
                    className="hover:text-[#111827] transition-colors truncate cursor-pointer"
                  >
                    {activePresetLabel}
                  </button>
                  <span aria-hidden="true" className="text-[#D1D5DB]">
                    ·
                  </span>
                  <span className="whitespace-nowrap">{config.enabledTools.length} tools</span>
                  <span aria-hidden="true" className="hidden sm:inline text-[#D1D5DB]">
                    ·
                  </span>
                  <span className="hidden sm:inline whitespace-nowrap">{depthLabel}</span>
                </div>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="h-8 px-3 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!input.trim()}
                    aria-label="Send message"
                    className="h-8 w-8 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Desktop Right Inspector */}
      {inspectorOpen && (
        <div className="hidden xl:flex h-full">
          <Inspector
            tab={inspectorTab}
            onTabChange={setInspectorTab}
            config={config}
            onConfigChange={setConfig}
            notes={notes}
            onSaveNote={handleSaveNote}
            onDeleteNote={handleDeleteNote}
            onClearNotes={handleClearNotes}
            onClose={() => setInspectorOpen(false)}
          />
        </div>
      )}

      {/* Tablet/Mobile Right Inspector Overlay */}
      {inspectorOpen && (
        <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
          <button
            type="button"
            aria-label="Close agent settings"
            onClick={() => setInspectorOpen(false)}
            className="fixed inset-0 bg-[#111827]/25 cursor-default"
          />
          <div className="relative z-10 h-full max-w-full">
            <Inspector
              tab={inspectorTab}
              onTabChange={setInspectorTab}
              config={config}
              onConfigChange={setConfig}
              notes={notes}
              onSaveNote={handleSaveNote}
              onDeleteNote={handleDeleteNote}
              onClearNotes={handleClearNotes}
              onClose={() => setInspectorOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
