import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: **bold**, `code`, [label](url), *italic*
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\)|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#111827]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="font-mono text-[0.86em] bg-[#EEF2F6] text-[#0F172A] px-1.5 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[') && token.includes('](')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const url = token.slice(splitIdx + 2, -1);
      if (isSafeUrl(url)) {
        nodes.push(
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1D4ED8] underline decoration-[#93C5FD] underline-offset-2 hover:text-[#1E40AF] hover:decoration-[#1D4ED8] transition-colors"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3 rounded-lg border border-[#E2E6EC] bg-[#FFFFFF] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#E2E6EC] bg-[#F3F5F8] text-xs text-[#4B5563]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs text-[#4B5563] hover:text-[#111827] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-[#0F172A]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownText({ content }: { content: string }) {
  const blocks: ReactNode[] = [];
  const lines = content.replaceAll('\r\n', '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push(<CodeBlock key={`cb-${blocks.length}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `h-${blocks.length}`;
      if (level === 1) {
        blocks.push(
          <h1 key={key} className="font-display text-xl font-semibold text-[#111827] mt-5 mb-2 tracking-tight">
            {renderInline(text, key)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={key} className="font-display text-lg font-semibold text-[#111827] mt-4 mb-2 tracking-tight">
            {renderInline(text, key)}
          </h2>
        );
      } else {
        blocks.push(
          <h3 key={key} className="font-display text-[15px] font-semibold text-[#111827] mt-3.5 mb-1.5">
            {renderInline(text, key)}
          </h3>
        );
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(\s*[-*_]\s*){3,}$/.test(line)) {
      blocks.push(<hr key={`hr-${blocks.length}`} className="my-4 border-t border-[#E2E6EC]" />);
      i++;
      continue;
    }

    // Table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const key = `tbl-${blocks.length}`;
      blocks.push(
        <div key={key} className="my-3 overflow-x-auto rounded-lg border border-[#E2E6EC] bg-[#FFFFFF]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#F3F5F8]">
                {headers.map((h, idx) => (
                  <th key={`${key}-th-${idx}`} className="px-3.5 py-2 font-medium text-[#374151] whitespace-nowrap">
                    {renderInline(h, `${key}-h-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {rows.map((row, rIdx) => (
                <tr key={`${key}-r-${rIdx}`} className="hover:bg-[#F9FAFB]">
                  {row.map((cell, cIdx) => (
                    <td key={`${key}-c-${rIdx}-${cIdx}`} className="px-3.5 py-2 text-[#1F2937] tabular-nums">
                      {renderInline(cell, `${key}-rc-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const key = `bq-${blocks.length}`;
      blocks.push(
        <blockquote
          key={key}
          className="my-3 rounded-lg border border-[#E2E6EC] bg-[#F3F5F8] px-4 py-2.5 text-[14.5px] text-[#374151] italic"
        >
          {renderInline(quoteLines.join(' '), key)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      const key = `ul-${blocks.length}`;
      blocks.push(
        <ul key={key} className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-[#9CA3AF]">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="text-[15px] leading-[1.65] text-[#1F2937]">
              {renderInline(item, `${key}-i-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      const key = `ol-${blocks.length}`;
      blocks.push(
        <ol key={key} className="my-2.5 space-y-1.5 pl-5 list-decimal marker:text-[#6B7280] marker:font-mono marker:text-xs">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="text-[15px] leading-[1.65] text-[#1F2937]">
              {renderInline(item, `${key}-i-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('>')
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const key = `p-${blocks.length}`;
    blocks.push(
      <p key={key} className="my-2 text-[15px] leading-[1.65] text-[#1F2937] whitespace-pre-wrap">
        {renderInline(paraLines.join('\n'), key)}
      </p>
    );
  }

  return <div className="space-y-0.5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">{blocks}</div>;
}
