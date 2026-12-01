import mammoth from 'mammoth';

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
export const SUPPORTED_DOCUMENT_EXTENSIONS = ['.txt', '.md', '.docx', '.pdf'] as const;

export type DocumentParseErrorCode =
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'EMPTY_CONTENT'
  | 'SCANNED_PDF_UNSUPPORTED'
  | 'PASSWORD_PROTECTED'
  | 'PARSE_FAILED';

export class DocumentParseError extends Error {
  readonly code: DocumentParseErrorCode;

  constructor(message: string, code: DocumentParseErrorCode = 'PARSE_FAILED') {
    super(message);
    this.name = 'DocumentParseError';
    this.code = code;
  }
}

export interface ParsedDocumentResult {
  content: string;
  defaultTitle: string;
  fileExtension: string;
  characterCount: number;
  suggestedHierarchyPath: string;
  pageCount?: number;
}

export interface PdfRawTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  isBold: boolean;
}

export interface PdfExtractedPage {
  pageNumber: number;
  items: PdfRawTextItem[];
}

interface PdfLine {
  y: number;
  text: string;
  columns: string[];
  avgFontSize: number;
  isBold: boolean;
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&ndash;': '–',
    '&mdash;': '—',
  };

  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|#39);/gi, (match) => {
      const lower = match.toLowerCase();
      return named[lower] ?? match;
    })
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function normalizeExtractedMarkdown(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/^[ \t]*[•●▪◦‣][ \t]*/gm, '- ')
    .replace(/[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, (match, offset: number, full: string) => {
      const before = full.slice(Math.max(0, offset - 2), offset);
      return before.endsWith('\n') ? match : ' ';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatMarkdownTable(rows: string[][]): string {
  const validRows = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (validRows.length === 0) return '';

  const colCount = Math.max(...validRows.map((r) => r.length));
  const normalizeRow = (row: string[]) =>
    Array.from({ length: colCount }, (_, idx) =>
      (row[idx] ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim(),
    );

  const header = normalizeRow(validRows[0]);
  const separator = Array.from({ length: colCount }, () => '---');
  const body = validRows.slice(1).map(normalizeRow);

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map((row) => `| ${row.join(' | ')} |`),
  ];

  return `\n${lines.join('\n')}\n\n`;
}

function inlineHtmlToMarkdown(html: string): string {
  let text = html;

  // Strip embedded images and non-text markup
  text = text.replace(/<img\b[^>]*>/gi, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');

  // Anchor links (chỉ giữ liên kết web an toàn)
  text = text.replace(
    /<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_, href: string, inner: string) => {
      const cleanInner = inlineHtmlToMarkdown(inner).trim();
      const trimmedHref = href.trim();
      if (/^https?:\/\//i.test(trimmedHref) && cleanInner) {
        return `[${cleanInner}](${trimmedHref})`;
      }
      return cleanInner;
    },
  );

  text = text.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => {
    const clean = inlineHtmlToMarkdown(inner).trim();
    return clean ? ` **${clean}** ` : '';
  });

  text = text.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => {
    const clean = inlineHtmlToMarkdown(inner).trim();
    return clean ? ` *${clean}* ` : '';
  });

  text = text.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner: string) => {
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).trim();
    return clean ? ` \`${clean}\` ` : '';
  });

  // Strip remaining inline tags
  text = text.replace(/<[^>]+>/g, '');
  text = decodeHtmlEntities(text);

  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

/**
 * Chuyển đổi HTML xuất ra từ Mammoth (Word .docx) sang Markdown sạch,
 * giữ nguyên headings (#/##/###), danh sách có/không thứ tự và bảng Markdown.
 */
export function htmlToCleanMarkdown(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return '';

  let working = rawHtml
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<img\b[^>]*>/gi, '');

  // 1. Convert HTML tables cleanly into Markdown tables
  working = working.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableInner: string) => {
    const rows: string[][] = [];
    const rowMatches = tableInner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);
    for (const rowMatch of rowMatches) {
      const cells: string[] = [];
      const cellMatches = rowMatch[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi);
      for (const cellMatch of cellMatches) {
        cells.push(inlineHtmlToMarkdown(cellMatch[2]).replace(/\n+/g, ' ').trim());
      }
      if (cells.length > 0) {
        rows.push(cells);
      }
    }
    return formatMarkdownTable(rows);
  });

  // 2. Convert ordered and unordered lists
  working = working.replace(/<(ol|ul)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, listTag: string, inner: string) => {
    const isOrdered = listTag.toLowerCase() === 'ol';
    const items: string[] = [];
    let index = 1;
    const liMatches = inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi);
    for (const liMatch of liMatches) {
      const content = inlineHtmlToMarkdown(liMatch[1]).replace(/\n+/g, ' ').trim();
      if (!content) continue;
      if (isOrdered) {
        items.push(`${index}. ${content}`);
        index += 1;
      } else {
        items.push(`- ${content}`);
      }
    }
    return items.length > 0 ? `\n${items.join('\n')}\n\n` : '\n';
  });

  // 3. Convert headings h1-h6
  working = working.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, levelStr: string, inner: string) => {
    const level = Math.min(6, Math.max(1, Number.parseInt(levelStr, 10)));
    const text = inlineHtmlToMarkdown(inner).replace(/\n+/g, ' ').trim();
    if (!text) return '';
    return `\n${'#'.repeat(level)} ${text}\n\n`;
  });

  // 4. Convert blockquotes & horizontal rules
  working = working.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner: string) => {
    const clean = inlineHtmlToMarkdown(inner);
    if (!clean) return '';
    return `\n${clean
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n')}\n\n`;
  });
  working = working.replace(/<hr\b[^>]*\/?>/gi, '\n---\n\n');

  // 5. Convert paragraphs and block divs
  working = working.replace(/<(p|div)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => {
    const clean = inlineHtmlToMarkdown(inner);
    return clean ? `\n${clean}\n\n` : '\n';
  });

  // Fallback strip any leftover tags & normalize
  working = decodeHtmlEntities(working.replace(/<[^>]+>/g, ''));
  return normalizeExtractedMarkdown(working);
}

function buildPdfLines(page: PdfExtractedPage): PdfLine[] {
  const validItems = page.items.filter((item) => item.str && item.str.trim().length > 0);
  if (validItems.length === 0) return [];

  // Sort top-to-bottom (higher y first), then left-to-right
  const sorted = [...validItems].sort((a, b) => {
    const yTol = Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(a.y - b.y) > yTol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const groups: PdfRawTextItem[][] = [];
  for (const item of sorted) {
    const currentGroup = groups[groups.length - 1];
    if (!currentGroup) {
      groups.push([item]);
      continue;
    }
    const avgY = currentGroup.reduce((sum, it) => sum + it.y, 0) / currentGroup.length;
    const avgFont =
      currentGroup.reduce((sum, it) => sum + it.fontSize, 0) / currentGroup.length;
    const yTolerance = Math.max(3, avgFont * 0.45);
    if (Math.abs(item.y - avgY) <= yTolerance) {
      currentGroup.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups
    .map((group) => {
      group.sort((a, b) => a.x - b.x);
      let lineText = '';
      const columns: string[] = [];
      let currentCol = '';
      let prevEnd = group[0].x;
      let totalChars = 0;
      let boldChars = 0;
      let weightedFontSize = 0;

      for (let i = 0; i < group.length; i++) {
        const item = group[i];
        const trimmed = item.str.trim();
        const len = trimmed.length;
        totalChars += len;
        weightedFontSize += item.fontSize * len;
        if (item.isBold) boldChars += len;

        if (i === 0) {
          lineText = item.str;
          currentCol = item.str;
          prevEnd = item.x + item.width;
          continue;
        }

        const gap = item.x - prevEnd;
        const avgFont = item.fontSize || 11;
        if (gap >= avgFont * 1.8) {
          columns.push(currentCol.trim());
          currentCol = item.str;
          lineText += `   ${item.str}`;
        } else if (
          gap > avgFont * 0.16 &&
          !lineText.endsWith(' ') &&
          !item.str.startsWith(' ')
        ) {
          lineText += ` ${item.str}`;
          currentCol += ` ${item.str}`;
        } else {
          lineText += item.str;
          currentCol += item.str;
        }
        prevEnd = Math.max(prevEnd, item.x + item.width);
      }
      columns.push(currentCol.trim());

      const cleanedText = lineText
        .replace(/^[ \t]*[•●▪◦‣–][ \t]+/, '- ')
        .replace(/\s{2,}/g, ' ')
        .trim();

      return {
        y: group[0].y,
        text: cleanedText,
        columns: columns.filter((c) => c.length > 0),
        avgFontSize: totalChars > 0 ? weightedFontSize / totalChars : group[0].fontSize,
        isBold: totalChars > 0 ? boldChars / totalChars >= 0.7 : false,
      };
    })
    .filter((line) => line.text.length > 0);
}

function isPageNumberBoilerplate(text: string): boolean {
  const normalized = text.trim();
  return (
    /^(trang|page)\s*\d+(\s*([/\-]|of)\s*\d+)?$/i.test(normalized) ||
    /^\d{1,3}\s*\/\s*\d{1,3}$/.test(normalized) ||
    /^[-–—]\s*\d{1,3}\s*[-–—]$/.test(normalized)
  );
}

function normalizeBoilerplateKey(text: string): string {
  return text.trim().replace(/\d+/g, '#').replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Tái dựng cấu trúc Markdown (headings, bullets, bảng, lọc header/footer lặp)
 * từ tọa độ (X, Y) và font-size của các trang PDF trích xuất bởi PDF.js.
 */
export function reconstructPdfPagesToMarkdown(pages: PdfExtractedPage[]): {
  markdown: string;
  hasSelectableText: boolean;
} {
  const rawPageLines = pages.map((p) => buildPdfLines(p));

  // Detect repeated headers & footers BEFORE stripping page numbers so footer slots
  // do not shift onto real body rows at the bottom of a page.
  const repeatedEdges = new Set<string>();
  if (pages.length >= 3) {
    const edgeCounts = new Map<string, number>();
    for (const lines of rawPageLines) {
      if (lines.length === 0) continue;
      const topKey = normalizeBoilerplateKey(lines[0].text);
      const bottomKey = normalizeBoilerplateKey(lines[lines.length - 1].text);
      const seenOnPage = new Set<string>();
      if (topKey && lines[0].text.length <= 90) seenOnPage.add(topKey);
      if (bottomKey && lines[lines.length - 1].text.length <= 90) seenOnPage.add(bottomKey);
      for (const key of seenOnPage) {
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      }
    }
    const minRepeats = Math.ceil(pages.length * 0.6);
    for (const [key, count] of edgeCounts.entries()) {
      if (count >= minRepeats) {
        repeatedEdges.add(key);
      }
    }
  }

  const pageLines = rawPageLines.map((rawLines) =>
    rawLines.filter((line, idx) => {
      if (isPageNumberBoilerplate(line.text)) return false;
      if (idx === 0 || idx === rawLines.length - 1) {
        return !repeatedEdges.has(normalizeBoilerplateKey(line.text));
      }
      return true;
    }),
  );

  // Compute body font size median across all items
  const allFontSizes: number[] = [];
  for (const lines of pageLines) {
    for (const line of lines) {
      allFontSizes.push(Math.round(line.avgFontSize * 2) / 2);
    }
  }
  allFontSizes.sort((a, b) => a - b);
  const bodyFontSize =
    allFontSizes.length > 0 ? allFontSizes[Math.floor(allFontSizes.length / 2)] : 11;

  const formattedPages: string[] = [];

  for (const lines of pageLines) {

    const blocks: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Detect contiguous multi-column table block (>= 2 consecutive lines with matching column count >= 2)
      if (
        line.columns.length >= 2 &&
        i + 1 < lines.length &&
        lines[i + 1].columns.length === line.columns.length &&
        line.text.length <= 140
      ) {
        const colCount = line.columns.length;
        const tableRows: string[][] = [line.columns];
        let j = i + 1;
        while (j < lines.length && lines[j].columns.length === colCount) {
          tableRows.push(lines[j].columns);
          j += 1;
        }
        blocks.push(formatMarkdownTable(tableRows).trim());
        i = j;
        continue;
      }

      const text = line.text;
      const isShort = text.length <= 120;
      const endsLikeSentence = /[.!?]$/.test(text) && !/^\d+(\.\d+)*\./.test(text);
      const isBulletOrNumberedItem = /^-\s+/.test(text);
      const looksLikeStructuredHeading =
        /^(CHƯƠNG|PHẦN|MỤC|ĐIỀU)\s+/i.test(text) || /^\d+(\.\d+)+\.?\s+/.test(text);

      let formatted = text;
      if (isShort && !isBulletOrNumberedItem && !endsLikeSentence) {
        if (line.avgFontSize >= bodyFontSize * 1.4) {
          formatted = `# ${text}`;
        } else if (line.avgFontSize >= bodyFontSize * 1.18) {
          formatted = `## ${text}`;
        } else if (line.isBold && (looksLikeStructuredHeading || (!text.includes(':') && text.length <= 80))) {
          formatted = `### ${text}`;
        }
      }

      // Join wrapped prose lines when previous block is plain paragraph and Y gap is tight
      const prevBlock = blocks[blocks.length - 1];
      const prevLine = i > 0 ? lines[i - 1] : undefined;
      const isHeadingOrList =
        formatted.startsWith('#') || formatted.startsWith('- ') || /^\d+\.\s+/.test(formatted);
      const prevWasHeadingOrList =
        prevBlock &&
        (prevBlock.startsWith('#') ||
          prevBlock.startsWith('- ') ||
          prevBlock.startsWith('|') ||
          /^\d+\.\s+/.test(prevBlock));
      const tightVerticalGap =
        prevLine && prevLine.y - line.y > 0 && prevLine.y - line.y <= line.avgFontSize * 1.45;

      if (
        prevBlock &&
        prevLine &&
        !isHeadingOrList &&
        !prevWasHeadingOrList &&
        tightVerticalGap &&
        !/[.!?:]$/.test(prevLine.text)
      ) {
        blocks[blocks.length - 1] = `${prevBlock} ${formatted}`;
      } else {
        blocks.push(formatted);
      }

      i += 1;
    }

    if (blocks.length > 0) {
      formattedPages.push(blocks.join('\n\n'));
    }
  }

  const markdown = normalizeExtractedMarkdown(formattedPages.join('\n\n'));
  const nonWsChars = markdown.replace(/\s+/g, '').length;
  return {
    markdown,
    hasSelectableText: nonWsChars >= 30,
  };
}

/**
 * Gợi ý đường dẫn phân cấp tự động dạng `[Tên tài liệu] > [Mục chính]`
 * từ tiêu đề form và heading đầu tiên trong nội dung Markdown.
 */
export function suggestHierarchyPath(title: string, content: string): string {
  const headingMatches = [...content.matchAll(/^\s*(#{1,3})\s+(.+?)\s*$/gm)].map((m) => ({
    level: m[1].length,
    text: m[2].replace(/[*`[\]]/g, '').trim(),
  }));

  const h1 = headingMatches.find((h) => h.level === 1)?.text;
  const h2OrH3 = headingMatches.find((h) => h.level >= 2 && h.text !== h1)?.text;
  const rootSegment = (title || h1 || 'VexGo').replace(/[\[\]]/g, '').trim();

  if (h1 && h2OrH3 && h1.toLowerCase() !== rootSegment.toLowerCase()) {
    return `[${rootSegment}] > [${h1}] > [${h2OrH3}]`;
  }
  if (h2OrH3 && h2OrH3.toLowerCase() !== rootSegment.toLowerCase()) {
    return `[${rootSegment}] > [${h2OrH3}]`;
  }
  if (h1 && h1.toLowerCase() !== rootSegment.toLowerCase()) {
    return `[${rootSegment}] > [${h1}]`;
  }
  return `[${rootSegment}] > [Quy định chung]`;
}

/**
 * Trích xuất nội dung văn bản từ tệp .txt, .md, .docx hoặc .pdf.
 * Chuyển đổi Word (HTML -> Markdown) và PDF (tái dựng layout theo tọa độ X/Y)
 * đồng thời chuẩn hóa Unicode NFC cho pipeline RAG.
 */
export async function parseKnowledgeDocumentFile(file: File): Promise<ParsedDocumentResult> {
  if (file.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    throw new DocumentParseError(
      `Dung lượng tệp (${(file.size / (1024 * 1024)).toFixed(1)}MB) vượt quá giới hạn 10MB. Vui lòng chọn tệp nhỏ hơn.`,
      'FILE_TOO_LARGE',
    );
  }

  const fileName = file.name;
  const lastDotIndex = fileName.lastIndexOf('.');
  if (lastDotIndex === -1) {
    throw new DocumentParseError(
      'Tệp không có phần mở rộng hợp lệ. Hệ thống hỗ trợ .txt, .md, .docx, .pdf.',
      'UNSUPPORTED_FORMAT',
    );
  }

  const ext = fileName.substring(lastDotIndex).toLowerCase();
  const defaultTitle = fileName.substring(0, lastDotIndex).trim();

  let rawContent = '';
  let pageCount: number | undefined;

  try {
    if (ext === '.txt' || ext === '.md') {
      rawContent = normalizeExtractedMarkdown(await file.text());
    } else if (ext === '.docx') {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          styleMap: [
            "p[style-name='Title'] => h1:fresh",
            "p[style-name='Subtitle'] => h2:fresh",
            "p[style-name='Heading 1'] => h1:fresh",
            "p[style-name='Heading 2'] => h2:fresh",
            "p[style-name='Heading 3'] => h3:fresh",
            "p[style-name='Heading 4'] => h4:fresh",
          ],
          convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
        },
      );
      rawContent = htmlToCleanMarkdown(result.value || '');
    } else if (ext === '.pdf') {
      const pdfjsLib = await import('pdfjs-dist');
      if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();
      }

      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(arrayBuffer),
      });

      const pdf = await loadingTask.promise;
      pageCount = pdf.numPages;
      const extractedPages: PdfExtractedPage[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent({ includeStyles: true } as Parameters<
          typeof page.getTextContent
        >[0]);
        const styles = (textContent as { styles?: Record<string, { fontFamily?: string }> }).styles ?? {};

        const items: PdfRawTextItem[] = [];
        for (const rawItem of textContent.items) {
          if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
          const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [11, 0, 0, 11, 0, 0];
          const fontSize = Math.hypot(transform[0] ?? 0, transform[1] ?? 0) || rawItem.height || 11;
          const fontName = 'fontName' in rawItem && typeof rawItem.fontName === 'string' ? rawItem.fontName : '';
          const fontFamily = styles[fontName]?.fontFamily ?? '';
          const isBold =
            /bold|black|heavy|demi|semibold/i.test(fontName) ||
            /bold|black|heavy|demi|semibold/i.test(fontFamily);

          items.push({
            str: rawItem.str,
            x: transform[4] ?? 0,
            y: transform[5] ?? 0,
            width: typeof rawItem.width === 'number' ? rawItem.width : 0,
            height: typeof rawItem.height === 'number' ? rawItem.height : fontSize,
            fontSize,
            isBold,
          });
        }

        extractedPages.push({ pageNumber: i, items });
      }

      const { markdown, hasSelectableText } = reconstructPdfPagesToMarkdown(extractedPages);
      if (pdf.numPages > 0 && !hasSelectableText) {
        throw new DocumentParseError(
          'Tệp PDF này dường như là bản scan/ảnh không chứa lớp văn bản chọn được. Vui lòng chạy OCR trước hoặc tải lên tệp Word (.docx) / Markdown (.md).',
          'SCANNED_PDF_UNSUPPORTED',
        );
      }
      rawContent = markdown;
    } else {
      throw new DocumentParseError(
        `Định dạng "${ext}" không được hỗ trợ. Vui lòng chọn tệp .txt, .md, .docx hoặc .pdf.`,
        'UNSUPPORTED_FORMAT',
      );
    }
  } catch (error) {
    if (error instanceof DocumentParseError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : 'Không thể đọc tệp.';
    if (message.toLowerCase().includes('password') || message.toLowerCase().includes('encrypted')) {
      throw new DocumentParseError(
        'Tệp đang được đặt mật khẩu hoặc mã hóa bảo vệ. Vui lòng gỡ mật khẩu trước khi tải lên.',
        'PASSWORD_PROTECTED',
      );
    }
    throw new DocumentParseError(`Lỗi trích xuất tài liệu: ${message}`, 'PARSE_FAILED');
  }

  if (!rawContent || !rawContent.trim()) {
    throw new DocumentParseError(
      'Tệp tải lên không chứa văn bản hoặc nội dung rỗng.',
      'EMPTY_CONTENT',
    );
  }

  const finalContent = rawContent.trim();
  return {
    content: finalContent,
    defaultTitle,
    fileExtension: ext,
    characterCount: finalContent.length,
    suggestedHierarchyPath: suggestHierarchyPath(defaultTitle, finalContent),
    pageCount,
  };
}
