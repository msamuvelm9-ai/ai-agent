import { Plus, StickyNote, Trash2, X } from 'lucide-react';
import type { ConversationThread } from '../types.ts';

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / 86400000);
    if (diffDays <= 0) {
      return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date);
    }
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
  } catch {
    return '';
  }
}

export function Sidebar({
  threads,
  activeThreadId,
  noteCount,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onOpenNotes,
  onCloseMobile,
}: {
  threads: ConversationThread[];
  activeThreadId: string;
  noteCount: number;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onDeleteThread: (id: string) => void;
  onOpenNotes: () => void;
  onCloseMobile?: () => void;
}) {
  return (
    <aside className="flex flex-col h-full w-[260px] shrink-0 bg-[#FFFFFF] border-r border-[#E2E6EC]">
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#EEF2F6]">
        <span className="font-display text-[16px] font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
          Relay Agent
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F5F8] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewThread();
            onCloseMobile?.();
          }}
          className="w-full h-10 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New chat</span>
        </button>
      </div>

      <div className="px-4 pt-2 pb-1.5 text-xs font-medium text-[#6B7280]">History</div>

      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
        {threads.map((thread) => {
          const isActive = thread.id === activeThreadId;
          return (
            <div
              key={thread.id}
              className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                isActive ? 'bg-[#EFF6FF] text-[#1E3A8A]' : 'text-[#374151] hover:bg-[#F3F5F8]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectThread(thread.id);
                  onCloseMobile?.();
                }}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="text-[13.5px] font-medium truncate leading-snug">{thread.title}</div>
                <div className="text-[11.5px] text-[#6B7280] tabular-nums mt-0.5">
                  {thread.messages.length > 0
                    ? `${thread.messages.length} msg · ${formatRelativeDate(thread.updatedAt)}`
                    : 'Empty'}
                </div>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteThread(thread.id);
                }}
                aria-label={`Delete ${thread.title}`}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1.5 rounded-md text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-[#EEF2F6]">
        <button
          type="button"
          onClick={() => {
            onOpenNotes();
            onCloseMobile?.();
          }}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-[#374151] hover:bg-[#F3F5F8] hover:text-[#111827] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-[#6B7280]" />
            <span className="font-medium">Saved notes</span>
          </span>
          <span className="font-mono text-xs text-[#6B7280] tabular-nums">{noteCount}</span>
        </button>
      </div>
    </aside>
  );
}
