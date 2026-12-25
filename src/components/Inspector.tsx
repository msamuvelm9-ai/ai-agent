import { useState } from 'react';
import { Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { AgentConfig, AgentNote, ThinkingLevel, ToolId } from '../types.ts';
import { AGENT_PRESETS, DEFAULT_CONFIG, TOOL_CATALOG } from '../lib/defaults.ts';

export type InspectorTab = 'configure' | 'notes';

export function Inspector({
  tab,
  onTabChange,
  config,
  onConfigChange,
  notes,
  onSaveNote,
  onDeleteNote,
  onClearNotes,
  onClose,
}: {
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  config: AgentConfig;
  onConfigChange: (next: AgentConfig) => void;
  notes: AgentNote[];
  onSaveNote: (title: string, content: string, existingId?: string) => void;
  onDeleteNote: (id: string) => void;
  onClearNotes: () => void;
  onClose: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const toggleTool = (id: ToolId) => {
    const exists = config.enabledTools.includes(id);
    const nextTools = exists
      ? config.enabledTools.filter((t) => t !== id)
      : [...config.enabledTools, id];
    onConfigChange({ ...config, enabledTools: nextTools, activePresetId: 'custom' });
  };

  const applyPreset = (presetId: string) => {
    const preset = AGENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onConfigChange({
      systemInstruction: preset.systemInstruction,
      enabledTools: [...preset.enabledTools],
      thinkingLevel: preset.thinkingLevel,
      activePresetId: preset.id,
    });
  };

  const handleSaveDraft = () => {
    const trimmedTitle = draftTitle.trim();
    if (!trimmedTitle) return;
    onSaveNote(trimmedTitle, draftContent, editingId ?? undefined);
    setDraftTitle('');
    setDraftContent('');
    setEditingId(null);
    setShowNewForm(false);
  };

  const startEdit = (note: AgentNote) => {
    setEditingId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setShowNewForm(true);
  };

  const cancelDraft = () => {
    setDraftTitle('');
    setDraftContent('');
    setEditingId(null);
    setShowNewForm(false);
  };

  return (
    <aside className="flex flex-col h-full w-[320px] shrink-0 bg-[#FFFFFF] border-l border-[#E2E6EC]">
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#EEF2F6]">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg">
          <button
            type="button"
            onClick={() => onTabChange('configure')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'configure'
                ? 'bg-[#FFFFFF] text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Configure
          </button>
          <button
            type="button"
            onClick={() => onTabChange('notes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'notes'
                ? 'bg-[#FFFFFF] text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Notes ({notes.length})
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F5F8] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {tab === 'configure' ? (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          {/* Role presets */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-[#374151]">Role preset</h3>
              <button
                type="button"
                onClick={() => onConfigChange({ ...DEFAULT_CONFIG, enabledTools: [...DEFAULT_CONFIG.enabledTools] })}
                className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#111827] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {AGENT_PRESETS.map((preset) => {
                const active = config.activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]'
                        : 'border-[#E2E6EC] bg-[#FFFFFF] text-[#374151] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{preset.label}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Reasoning depth */}
          <section>
            <h3 className="text-xs font-semibold text-[#374151] mb-2">Reasoning depth</h3>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3F5F8] rounded-lg">
              {(['low', 'medium', 'high'] as ThinkingLevel[]).map((level) => {
                const active = config.thinkingLevel === level;
                const label = level === 'low' ? 'Low' : level === 'medium' ? 'Medium' : 'High';
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() =>
                      onConfigChange({ ...config, thinkingLevel: level, activePresetId: 'custom' })
                    }
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FFFFFF] text-[#111827] shadow-xs'
                        : 'text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11.5px] text-[#6B7280] leading-relaxed">
              Higher depth gives the agent more reasoning steps on complex multi-tool tasks.
            </p>
          </section>

          {/* System instructions */}
          <section>
            <label htmlFor="agent-instructions" className="block text-xs font-semibold text-[#374151] mb-2">
              System instructions
            </label>
            <textarea
              id="agent-instructions"
              value={config.systemInstruction}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  systemInstruction: e.target.value,
                  activePresetId: 'custom',
                })
              }
              rows={5}
              placeholder="Describe how the agent should behave and prioritize tasks..."
              className="w-full rounded-lg border border-[#E2E6EC] bg-[#FBFCFE] px-3 py-2 text-[13px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE] focus:border-[#1D4ED8] resize-y"
            />
          </section>

          {/* Tools */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-[#374151]">Enabled tools</h3>
              <span className="text-[11.5px] font-mono text-[#6B7280] tabular-nums">
                {config.enabledTools.length}/{TOOL_CATALOG.length}
              </span>
            </div>
            <div className="divide-y divide-[#EEF2F6] border-t border-b border-[#EEF2F6]">
              {TOOL_CATALOG.map((tool) => {
                const enabled = config.enabledTools.includes(tool.id);
                return (
                  <label
                    key={tool.id}
                    className="flex items-start justify-between gap-3 py-2.5 cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#1F2937] group-hover:text-[#111827]">
                        {tool.label}
                      </div>
                      <div className="text-[11.5px] text-[#6B7280] leading-snug mt-0.5">
                        {tool.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={(e) => {
                        e.preventDefault();
                        toggleTool(tool.id);
                      }}
                      className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
                        enabled ? 'bg-[#1D4ED8]' : 'bg-[#D1D5DB]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          enabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </button>
                  </label>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[#374151]">Workspace scratchpad</h3>
            <div className="flex items-center gap-2">
              {notes.length > 0 && (
                <button
                  type="button"
                  onClick={onClearNotes}
                  className="text-xs text-[#6B7280] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              )}
              {!showNewForm && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDraftTitle('');
                    setDraftContent('');
                    setShowNewForm(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add note</span>
                </button>
              )}
            </div>
          </div>

          {showNewForm && (
            <div className="mb-4 p-3 rounded-lg border border-[#E2E6EC] bg-[#FBFCFE] space-y-2.5">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Note title"
                className="w-full rounded-md border border-[#E2E6EC] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE] focus:border-[#1D4ED8]"
              />
              <textarea
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                rows={4}
                placeholder="Write content the agent can read later..."
                className="w-full rounded-md border border-[#E2E6EC] bg-[#FFFFFF] px-2.5 py-1.5 text-xs leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE] focus:border-[#1D4ED8] resize-y"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={cancelDraft}
                  className="px-2.5 py-1 text-xs font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={!draftTitle.trim()}
                  className="px-3 py-1.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {editingId ? 'Update' : 'Save'}
                </button>
              </div>
            </div>
          )}

          {notes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
              <p className="text-sm font-medium text-[#374151]">No saved notes yet</p>
              <p className="mt-1 text-xs text-[#6B7280] leading-relaxed">
                Ask the agent to remember or save a result, or add a note manually for it to read.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2F6] border-t border-b border-[#EEF2F6]">
              {notes.map((note) => (
                <div key={note.id} className="py-3 group">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(note)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-[13px] font-medium text-[#111827] group-hover:text-[#1D4ED8] truncate">
                        {note.title}
                      </div>
                      <p className="mt-1 text-xs text-[#4B5563] whitespace-pre-wrap leading-relaxed line-clamp-4">
                        {note.content}
                      </p>
                      <div className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                        {new Intl.DateTimeFormat('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        }).format(new Date(note.updatedAt))}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label={`Delete note ${note.title}`}
                      className="p-1.5 rounded-md text-[#9CA3AF] hover:text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
