import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Globe,
  Link2,
  Loader2,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { TraceStep } from '../types.ts';
import { TOOL_LABEL_BY_FN } from '../lib/defaults.ts';

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function StepTrace({
  steps,
  isStreaming,
  durationMs,
  toolCallCount,
}: {
  steps: TraceStep[];
  isStreaming?: boolean;
  durationMs?: number;
  toolCallCount?: number;
}) {
  const [expanded, setExpanded] = useState(Boolean(isStreaming));

  if (steps.length === 0 && !isStreaming) return null;

  const isOpen = isStreaming ? true : expanded;
  const computedTools =
    toolCallCount ??
    steps.filter((s) => s.kind === 'tool' || s.kind === 'search' || s.kind === 'url').length;
  const thoughtCount = steps.filter((s) => s.kind === 'thought').length;

  const summaryParts: string[] = [];
  if (isStreaming) {
    summaryParts.push(steps.length === 0 ? 'Thinking…' : 'Running steps…');
  } else {
    summaryParts.push('Activity trace');
    if (computedTools > 0) {
      summaryParts.push(`${computedTools} tool ${computedTools === 1 ? 'call' : 'calls'}`);
    } else if (thoughtCount > 0) {
      summaryParts.push(`${thoughtCount} reasoning ${thoughtCount === 1 ? 'note' : 'notes'}`);
    }
    if (typeof durationMs === 'number' && durationMs > 0) {
      summaryParts.push(`${(durationMs / 1000).toFixed(1)}s`);
    }
  }

  return (
    <div className="mb-3 rounded-lg border border-[#E2E6EC] bg-[#FFFFFF] overflow-hidden">
      <button
        type="button"
        onClick={() => !isStreaming && setExpanded((prev) => !prev)}
        disabled={Boolean(isStreaming)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-xs text-[#4B5563] hover:bg-[#F9FAFB] disabled:hover:bg-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-default"
      >
        <span className="flex items-center gap-2 min-w-0">
          {isStreaming ? (
            <Loader2 className="w-3.5 h-3.5 text-[#1D4ED8] animate-spin shrink-0" />
          ) : isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
          )}
          <span className="flex items-center gap-1.5 truncate tabular-nums">
            {summaryParts.map((part, idx) => (
              <span key={idx} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-[#9CA3AF]">
                    ·
                  </span>
                )}
                <span className={idx === 0 ? 'font-medium text-[#374151]' : 'text-[#6B7280]'}>
                  {part}
                </span>
              </span>
            ))}
          </span>
        </span>
      </button>

      {isOpen && steps.length > 0 && (
        <div className="border-t border-[#EEF2F6] divide-y divide-[#EEF2F6] bg-[#FBFCFE]">
          {steps.map((step) => {
            if (step.kind === 'thought') {
              return (
                <div key={step.id} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-[#6B7280] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[#374151] mb-0.5">Reasoning</div>
                    <p className="text-[#4B5563] leading-relaxed whitespace-pre-wrap">{step.text}</p>
                  </div>
                </div>
              );
            }

            if (step.kind === 'search') {
              return (
                <div key={step.id} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                  <Globe className="w-3.5 h-3.5 text-[#1D4ED8] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[#374151] mb-0.5">Web search</div>
                    <p className="text-[#4B5563] font-mono text-[11.5px] leading-relaxed">
                      {step.queries.length > 0 ? step.queries.join(' · ') : 'Searched the web'}
                    </p>
                  </div>
                </div>
              );
            }

            if (step.kind === 'url') {
              return (
                <div key={step.id} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                  <Link2 className="w-3.5 h-3.5 text-[#1D4ED8] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[#374151] mb-0.5">URL reader</div>
                    <p className="text-[#4B5563] font-mono text-[11.5px] break-all">
                      {step.urls.length > 0 ? step.urls.join(', ') : 'Inspected provided URL'}
                    </p>
                  </div>
                </div>
              );
            }

            const toolTitle = TOOL_LABEL_BY_FN[step.name] ?? step.name;
            return (
              <div key={step.id} className="px-3.5 py-2.5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Wrench className="w-3.5 h-3.5 text-[#4B5563] shrink-0" />
                    <span className="font-medium text-[#1F2937] truncate">{toolTitle}</span>
                    <span className="text-[#9CA3AF] font-mono text-[11px] truncate">{step.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {typeof step.durationMs === 'number' && (
                      <span className="font-mono text-[11px] text-[#6B7280]">{step.durationMs}ms</span>
                    )}
                    {step.status === 'running' && (
                      <span className="inline-flex items-center gap-1 text-[#B45309]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Running</span>
                      </span>
                    )}
                    {step.status === 'ok' && (
                      <span className="inline-flex items-center gap-1 text-[#15803D]">
                        <Check className="w-3 h-3" />
                        <span>Done</span>
                      </span>
                    )}
                    {step.status === 'error' && (
                      <span className="inline-flex items-center gap-1 text-[#B91C1C]">
                        <AlertCircle className="w-3 h-3" />
                        <span>Failed</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="rounded bg-[#F3F5F8] px-2.5 py-1.5 overflow-x-auto">
                    <div className="text-[11px] text-[#6B7280] mb-0.5">Input</div>
                    <pre className="font-mono text-[11px] text-[#1F2937] whitespace-pre-wrap break-all">
                      {formatJson(step.args)}
                    </pre>
                  </div>
                  {step.result !== undefined && (
                    <div className="rounded bg-[#F3F5F8] px-2.5 py-1.5 overflow-x-auto">
                      <div className="text-[11px] text-[#6B7280] mb-0.5">Output</div>
                      <pre className="font-mono text-[11px] text-[#1F2937] whitespace-pre-wrap break-all max-h-40 overflow-y-auto">
                        {formatJson(step.result)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
