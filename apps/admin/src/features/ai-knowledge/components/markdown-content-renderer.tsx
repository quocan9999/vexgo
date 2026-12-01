'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface MarkdownContentRendererProps {
  content: string;
  compact?: boolean;
  className?: string;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    if (!part) return null;

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={index}
          className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[0.88em] font-medium text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={index} className="font-semibold text-slate-900">
          {renderInlineMarkdown(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={index} className="italic text-slate-700">
          {part.slice(1, -1)}
        </em>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2];
      if (/^https?:\/\//i.test(href)) {
        return (
          <a
            key={index}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline decoration-blue-300 underline-offset-2 hover:text-blue-700"
          >
            {label}
          </a>
        );
      }
      return label;
    }

    return part;
  });
}

function isTableDividerLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function MarkdownContentRenderer({
  content,
  compact = false,
  className,
}: MarkdownContentRendererProps) {
  if (!content || !content.trim()) {
    return null;
  }

  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```...```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={`code-${blocks.length}`}
          className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[12px] leading-relaxed text-slate-100"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule --- / ***
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${blocks.length}`}
          className={cn('border-slate-200', compact ? 'my-1.5' : 'my-3')}
        />,
      );
      i += 1;
      continue;
    }

    // Headings # .. ####
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h1
            key={`h1-${blocks.length}`}
            className={cn(
              'font-bold tracking-tight text-slate-900',
              compact ? 'text-[14px] pt-1' : 'text-base pt-2 first:pt-0 pb-1 border-b border-slate-200',
            )}
          >
            {renderInlineMarkdown(headingText)}
          </h1>,
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={`h2-${blocks.length}`}
            className={cn(
              'font-bold text-slate-900',
              compact ? 'text-[13.5px] pt-1' : 'text-[14.5px] pt-2 first:pt-0',
            )}
          >
            {renderInlineMarkdown(headingText)}
          </h2>,
        );
      } else {
        blocks.push(
          <h3
            key={`h3-${blocks.length}`}
            className={cn(
              'font-semibold text-blue-700',
              compact ? 'text-[13px] pt-0.5' : 'text-[13.5px] pt-1.5 first:pt-0',
            )}
          >
            {renderInlineMarkdown(headingText)}
          </h3>,
        );
      }
      i += 1;
      continue;
    }

    // Markdown table block
    if (trimmed.includes('|') && i + 1 < lines.length && isTableDividerLine(lines[i + 1])) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`table-${blocks.length}`}
          className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-2xs"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                {headers.map((head, hIdx) => (
                  <th
                    key={hIdx}
                    className="border-b border-slate-200 px-3 py-2 font-semibold whitespace-nowrap"
                  >
                    {renderInlineMarkdown(head)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="even:bg-slate-50/60">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top">
                      {renderInlineMarkdown(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote > ...
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`quote-${blocks.length}`}
          className="rounded-r-md border-l-2 border-blue-500 bg-blue-50/50 py-1.5 pl-3 pr-2 text-slate-700"
        >
          {quoteLines.map((qLine, qIdx) => (
            <p key={qIdx} className="leading-relaxed">
              {renderInlineMarkdown(qLine)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list (- , * , + )
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${blocks.length}`}
          className={cn(
            'list-disc space-y-1 pl-5 text-slate-700 marker:text-blue-500',
            compact ? 'text-[13px]' : 'text-[13.5px]',
          )}
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. , 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${blocks.length}`}
          className={cn(
            'list-decimal space-y-1 pl-5 text-slate-700 marker:font-semibold marker:text-slate-600',
            compact ? 'text-[13px]' : 'text-[13.5px]',
          )}
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph (group contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const candidate = lines[i].trim();
      if (
        !candidate ||
        candidate.startsWith('#') ||
        candidate.startsWith('>') ||
        candidate.startsWith('```') ||
        /^[-*_]{3,}$/.test(candidate) ||
        /^[-*+]\s+/.test(candidate) ||
        /^\d+[.)]\s+/.test(candidate) ||
        (candidate.includes('|') &&
          i + 1 < lines.length &&
          isTableDividerLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(candidate);
      i += 1;
    }

    if (paraLines.length > 0) {
      blocks.push(
        <p
          key={`p-${blocks.length}`}
          className={cn(
            'leading-relaxed text-slate-700',
            compact ? 'text-[13px]' : 'text-[13.5px]',
          )}
        >
          {paraLines.map((pLine, pIdx) => (
            <span key={pIdx}>
              {renderInlineMarkdown(pLine)}
              {pIdx < paraLines.length - 1 ? <br /> : null}
            </span>
          ))}
        </p>,
      );
    }
  }

  return (
    <div
      className={cn(
        'text-slate-700 break-words',
        compact ? 'space-y-2' : 'space-y-3',
        className,
      )}
    >
      {blocks}
    </div>
  );
}
