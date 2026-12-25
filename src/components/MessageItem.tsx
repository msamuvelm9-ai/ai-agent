import { useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink } from 'lucide-react';
import type { ChatMessage } from '../types.ts';
import { MarkdownText } from './MarkdownText.tsx';
import { StepTrace } from './StepTrace.tsx';

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function MessageItem({ message }: { message: ChatMessage }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end">
        <div className="max-w-[82%] rounded-xl rounded-tr-sm bg-[#EEF2F7] px-4 py-3 text-[15px] leading-[1.6] text-[#111827] whitespace-pre-wrap">
          {message.content}
        </div>
        <div className="mt-1 px-1 text-[11.5px] text-[#6B7280] tabular-nums">
          You · {formatTime(message.createdAt)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start w-full">
      <div className="w-full max-w-full">
        <StepTrace
          steps={message.steps ?? []}
          isStreaming={message.isStreaming}
          durationMs={message.durationMs}
          toolCallCount={message.toolCallCount}
        />

        {message.error ? (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 flex items-start gap-2.5 text-sm text-[#991B1B]">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#B91C1C]" />
            <div className="min-w-0 flex-1">
              <div className="font-medium text-[#7F1D1D]">Could not complete request</div>
              <p className="mt-0.5 text-[#991B1B] leading-relaxed">{message.error}</p>
            </div>
          </div>
        ) : (
          message.content && (
            <div className="text-[#1F2937]">
              <MarkdownText content={message.content} />
            </div>
          )
        )}

        {message.sources && message.sources.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E2E6EC]">
            <div className="text-xs font-medium text-[#4B5563] mb-2">Sources</div>
            <div className="flex flex-col gap-1.5">
              {message.sources.map((src, idx) => {
                let hostname = '';
                try {
                  hostname = new URL(src.url).hostname.replace(/^www\./, '');
                } catch {
                  hostname = src.url;
                }
                return (
                  <a
                    key={`${src.url}-${idx}`}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-2 text-xs text-[#374151] hover:text-[#1D4ED8] transition-colors max-w-full"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#9CA3AF] group-hover:text-[#1D4ED8] shrink-0" />
                    <span className="truncate font-medium">{src.title || hostname}</span>
                    <span aria-hidden="true" className="text-[#D1D5DB] shrink-0">
                      ·
                    </span>
                    <span className="text-[#6B7280] font-mono text-[11px] truncate shrink-0">{hostname}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {!message.isStreaming && (message.content || message.error) && (
          <div className="mt-2 flex items-center gap-3 text-[11.5px] text-[#6B7280] tabular-nums">
            <span>Relay · {formatTime(message.createdAt)}</span>
            {message.content && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 hover:text-[#111827] transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
