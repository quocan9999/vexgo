import { Injectable } from '@nestjs/common';

export interface TextChunk {
  chunkIndex: number;
  headerPrefix: string;
  rawContent: string;
  groundedContent: string;
}

export interface SplitOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  separators?: string[];
}

const DEFAULT_SEPARATORS = ['\n\n', '\n', '. ', '; ', ', ', ' ', ''];
export const DEFAULT_CHUNK_SIZE = 900;
export const DEFAULT_CHUNK_OVERLAP = 150;

interface ParsedSection {
  headingTitle: string;
  level: number;
  body: string;
}

@Injectable()
export class TextChunkerService {
  /**
   * Chuẩn hóa văn bản đầu vào (từ Word, PDF, Markdown, TXT) trước khi phân đoạn:
   * - Đưa về Unicode NFC
   * - Gỡ bỏ escape Markdown thừa do Mammoth sinh ra (\., \-, \(, \))
   * - Loại bỏ đường kẻ ngang đứng riêng lẻ (---, ***)
   */
  normalizeText(text: string): string {
    return text
      .normalize('NFC')
      .replace(/\r\n/g, '\n')
      .replace(/\\([.\-()[\]_*#])/g, '$1')
      .replace(/^[ \t]*(?:[-*_]{3,})[ \t]*$/gm, '')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Phân đoạn văn bản thông minh theo cấu trúc tiêu đề/điều khoản (Structure-Aware)
   * kết hợp tách đệ quy khi một mục vượt quá chunkSize, đồng thời giữ ngữ cảnh tiêu đề.
   */
  splitText(
    text: string,
    hierarchyPath: string,
    options: SplitOptions = {},
  ): TextChunk[] {
    const trimmed = this.normalizeText(text);
    if (!trimmed) {
      return [];
    }

    const chunkSize = Math.max(200, options.chunkSize ?? DEFAULT_CHUNK_SIZE);
    const chunkOverlap = Math.min(
      Math.max(0, options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP),
      Math.floor(chunkSize / 2),
    );
    const separators = options.separators ?? DEFAULT_SEPARATORS;

    const sections = this.parseSections(trimmed);
    const rawChunks = this.packSectionsIntoChunks(
      sections,
      separators,
      chunkSize,
      chunkOverlap,
    );

    return rawChunks.map((rawContent, index) => ({
      chunkIndex: index,
      headerPrefix: hierarchyPath,
      rawContent,
      groundedContent: hierarchyPath ? `${hierarchyPath}\n\n${rawContent}` : rawContent,
    }));
  }

  private detectHeading(line: string): { isHeading: boolean; level: number; title: string } {
    const trimmed = line.trim();
    if (!trimmed) {
      return { isHeading: false, level: 0, title: '' };
    }

    // 1. Markdown heading: # .. ######
    const mdMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (mdMatch) {
      return {
        isHeading: true,
        level: mdMatch[1].length,
        title: trimmed,
      };
    }

    // 2. Chương / Phần / Mục / Điều theo văn bản quy chế tiếng Việt
    if (
      trimmed.length <= 140 &&
      /^(?:Chương|Phần|Mục|Điều)\s+[IVXLC0-9]+(?:[.:]\s*.*)?$/iu.test(trimmed)
    ) {
      return {
        isHeading: true,
        level: 2,
        title: trimmed,
      };
    }

    // 3. Tiêu đề đánh số dạng "1. Quy định...", "1.1. Hành lý..." (ngắn và có chữ, không kết thúc bằng dấu chấm câu dài)
    if (
      trimmed.length <= 110 &&
      /^\d+(?:\.\d+){0,2}\.?\s+[\p{L}0-9]/u.test(trimmed) &&
      (trimmed.endsWith(':') || !trimmed.endsWith('.'))
    ) {
      const depthMatch = trimmed.match(/^(\d+(?:\.\d+){0,2})/);
      const dotCount = depthMatch ? (depthMatch[1].match(/\./g) ?? []).length : 0;
      return {
        isHeading: true,
        level: Math.min(4, 2 + dotCount),
        title: trimmed,
      };
    }

    return { isHeading: false, level: 0, title: '' };
  }

  private parseSections(text: string): ParsedSection[] {
    const lines = text.split('\n');
    const sections: ParsedSection[] = [];
    let currentHeading = '';
    let currentLevel = 0;
    let currentLines: string[] = [];

    const flush = () => {
      const body = currentLines.join('\n').trim();
      if (body) {
        sections.push({
          headingTitle: currentHeading,
          level: currentLevel,
          body,
        });
      }
      currentLines = [];
    };

    for (const line of lines) {
      const detected = this.detectHeading(line);
      if (detected.isHeading) {
        // Nếu section hiện tại chỉ có 1 dòng heading cha và chưa có nội dung thân,
        // giữ nguyên heading cha gộp chung với mục con đầu tiên để không tạo chunk mồ côi.
        const currentBody = currentLines.join('\n').trim();
        const isLonelyParentHeading =
          currentHeading !== '' &&
          currentBody === currentHeading &&
          detected.level > currentLevel;

        if (isLonelyParentHeading) {
          currentLines.push(line);
          currentHeading = `${currentHeading}\n${detected.title}`;
          currentLevel = detected.level;
          continue;
        }

        flush();
        currentHeading = detected.title;
        currentLevel = detected.level;
        currentLines.push(line);
      } else {
        currentLines.push(line);
      }
    }

    flush();
    return sections;
  }

  private packSectionsIntoChunks(
    sections: ParsedSection[],
    separators: string[],
    chunkSize: number,
    chunkOverlap: number,
  ): string[] {
    const result: string[] = [];
    let buffer = '';

    const flushBuffer = () => {
      const trimmed = buffer.trim();
      if (trimmed) {
        result.push(trimmed);
      }
      buffer = '';
    };

    for (const section of sections) {
      const sectionText = section.body.trim();
      if (!sectionText) continue;

      // Trường hợp 1: Bản thân section nhỏ hơn hoặc bằng chunkSize
      if (sectionText.length <= chunkSize) {
        if (!buffer) {
          buffer = sectionText;
        } else if (buffer.length + 2 + sectionText.length <= chunkSize) {
          // Chỉ gộp 2 mục liên tiếp nếu cùng nằm gọn trong chunkSize
          buffer = `${buffer}\n\n${sectionText}`;
        } else {
          flushBuffer();
          buffer = sectionText;
        }
        continue;
      }

      // Trường hợp 2: Section vượt quá chunkSize -> flush buffer trước rồi tách nhỏ section
      flushBuffer();

      const headingPrefix =
        section.headingTitle && !sectionText.startsWith(section.headingTitle)
          ? section.headingTitle
          : section.headingTitle.split('\n')[0] || '';

      const effectiveSubSize =
        headingPrefix && headingPrefix.length + 2 < chunkSize - 80
          ? chunkSize - headingPrefix.length - 2
          : chunkSize;

      const subChunks = this.recursiveSplit(
        sectionText,
        separators,
        effectiveSubSize,
        Math.min(chunkOverlap, Math.floor(effectiveSubSize / 2)),
      );

      for (let i = 0; i < subChunks.length; i++) {
        const sub = subChunks[i].trim();
        if (!sub) continue;

        if (
          i > 0 &&
          headingPrefix &&
          !sub.startsWith(headingPrefix) &&
          headingPrefix.length + 2 + sub.length <= chunkSize
        ) {
          result.push(`${headingPrefix}\n\n${sub}`);
        } else {
          result.push(sub.slice(0, chunkSize));
        }
      }
    }

    flushBuffer();
    return result;
  }

  private recursiveSplit(
    text: string,
    separators: string[],
    chunkSize: number,
    chunkOverlap: number,
  ): string[] {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.length <= chunkSize) {
      return [trimmed];
    }

    // Tìm ký tự phân tách phù hợp nhất có xuất hiện trong chuỗi
    let separator = separators[separators.length - 1];
    let newSeparators: string[] = [];

    for (let i = 0; i < separators.length; i++) {
      const sep = separators[i];
      if (sep === '') {
        separator = '';
        newSeparators = [];
        break;
      }
      if (trimmed.includes(sep)) {
        separator = sep;
        newSeparators = separators.slice(i + 1);
        break;
      }
    }

    // Tách các đoạn con
    const splits = separator === '' ? Array.from(trimmed) : trimmed.split(separator);
    const goodSplits: string[] = [];

    for (const s of splits) {
      if (s.length <= chunkSize) {
        goodSplits.push(s);
      } else if (newSeparators.length > 0) {
        goodSplits.push(...this.recursiveSplit(s, newSeparators, chunkSize, chunkOverlap));
      } else {
        // Cắt thô theo chunkSize nếu không còn ký tự phân tách nào
        const step = Math.max(1, chunkSize - chunkOverlap);
        for (let j = 0; j < s.length; j += step) {
          goodSplits.push(s.slice(j, j + chunkSize));
        }
      }
    }

    // Gộp các đoạn con lại với nhau sao cho kích thước mỗi chunk <= chunkSize có tính overlap
    return this.mergeSplits(goodSplits, separator, chunkSize, chunkOverlap);
  }

  private mergeSplits(
    splits: string[],
    separator: string,
    chunkSize: number,
    chunkOverlap: number,
  ): string[] {
    const docs: string[] = [];
    const currentDoc: string[] = [];
    let total = 0;

    for (const split of splits) {
      const trimmedPiece = split.trim();
      if (!trimmedPiece) continue;

      const pieceLen = trimmedPiece.length;
      const extraLen = currentDoc.length > 0 ? separator.length : 0;

      if (total + extraLen + pieceLen > chunkSize && currentDoc.length > 0) {
        const merged = currentDoc.join(separator).trim();
        if (merged) {
          docs.push(merged);
        }

        // Lùi lại các phần tử cuối để tạo overlap
        while (
          total > chunkOverlap ||
          (total + extraLen + pieceLen > chunkSize && total > 0)
        ) {
          const removed = currentDoc.shift();
          if (removed) {
            total -= removed.length + (currentDoc.length > 0 ? separator.length : 0);
          } else {
            break;
          }
        }
      }

      currentDoc.push(trimmedPiece);
      total += pieceLen + (currentDoc.length > 1 ? separator.length : 0);
    }

    if (currentDoc.length > 0) {
      const remaining = currentDoc.join(separator).trim();
      if (remaining && (docs.length === 0 || docs[docs.length - 1] !== remaining)) {
        docs.push(remaining);
      }
    }

    return docs;
  }
}
