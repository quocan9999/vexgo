import { describe, expect, it, vi } from 'vitest';
import {
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  parseKnowledgeDocumentFile,
  DocumentParseError,
  htmlToCleanMarkdown,
  reconstructPdfPagesToMarkdown,
  suggestHierarchyPath,
} from '@/features/ai-knowledge/utils/document-parser';

vi.mock('mammoth', () => ({
  default: {
    convertToHtml: vi.fn(),
    images: {
      imgElement: (cb: unknown) => cb,
    },
  },
}));

describe('DocumentParser (Client-side Word, PDF, Text, Markdown)', () => {
  it('1. should reject files larger than 10MB', async () => {
    const oversizedFile = new File(['a'], 'oversized-document.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    Object.defineProperty(oversizedFile, 'size', {
      value: MAX_DOCUMENT_FILE_SIZE_BYTES + 1024,
    });

    await expect(parseKnowledgeDocumentFile(oversizedFile)).rejects.toThrow(
      DocumentParseError,
    );
    await expect(parseKnowledgeDocumentFile(oversizedFile)).rejects.toThrow(
      /vượt quá giới hạn 10MB/i,
    );
  });

  it('2. should reject files with unsupported extensions', async () => {
    const unsupportedFile = new File(['content'], 'archive.zip', {
      type: 'application/zip',
    });

    await expect(parseKnowledgeDocumentFile(unsupportedFile)).rejects.toThrow(
      DocumentParseError,
    );
    await expect(parseKnowledgeDocumentFile(unsupportedFile)).rejects.toThrow(
      /không được hỗ trợ/i,
    );
  });

  it('3. should successfully parse .txt and .md files and extract default title', async () => {
    const textContent = '# Quy chế VexGo\n\nNội dung điều khoản bảo lưu vé xe liên tỉnh.';
    const txtFile = new File([textContent], 'chinh-sach-bao-luu.md', {
      type: 'text/markdown',
    });

    const result = await parseKnowledgeDocumentFile(txtFile);

    expect(result.defaultTitle).toBe('chinh-sach-bao-luu');
    expect(result.fileExtension).toBe('.md');
    expect(result.content).toBe(textContent);
    expect(result.characterCount).toBe(textContent.length);
  });

  it('4. should reject empty files with no text content', async () => {
    const emptyFile = new File(['   '], 'empty-policy.txt', {
      type: 'text/plain',
    });

    await expect(parseKnowledgeDocumentFile(emptyFile)).rejects.toThrow(
      /không chứa văn bản hoặc nội dung rỗng/i,
    );
  });

  it('5. should convert Word HTML to clean Markdown preserving headings, lists, and tables while stripping embedded images', () => {
    const wordHtml = `
      <h1>Quy chế Hành lý VexGo</h1>
      <h2>1.2. Hành lý ký gửi</h2>
      <p>Mỗi hành khách được mang <strong>20 kg</strong> miễn phí. <img src="data:image/png;base64,AAAA" /></p>
      <table>
        <tr><th>Mức cân</th><th>Phụ phí</th></tr>
        <tr><td>Vượt 20 kg</td><td>15.000 VNĐ / kg</td></tr>
      </table>
      <ul>
        <li>Không chứa chất dễ cháy nổ</li>
        <li>Đóng gói chắc chắn</li>
      </ul>
    `;

    const md = htmlToCleanMarkdown(wordHtml);

    expect(md).toContain('# Quy chế Hành lý VexGo');
    expect(md).toContain('## 1.2. Hành lý ký gửi');
    expect(md).toContain('**20 kg**');
    expect(md).toContain('| Mức cân | Phụ phí |');
    expect(md).toContain('| Vượt 20 kg | 15.000 VNĐ / kg |');
    expect(md).toContain('- Không chứa chất dễ cháy nổ');
    expect(md).not.toContain('data:image/png');
    expect(md).not.toContain('\\.');
  });

  it('6. should extract Word .docx using mammoth.convertToHtml and return suggested hierarchy', async () => {
    const mammothModule = await import('mammoth');
    vi.mocked(mammothModule.default.convertToHtml).mockResolvedValueOnce({
      value: '<h1>Quy chế Vận chuyển</h1><h2>1.1. Hành lý xách tay</h2><p>Tối đa 7kg.</p>',
      messages: [],
    });

    const docxFile = new File(['dummy'], 'quy-che-van-chuyen.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });

    const result = await parseKnowledgeDocumentFile(docxFile);

    expect(result.fileExtension).toBe('.docx');
    expect(result.content).toContain('# Quy chế Vận chuyển');
    expect(result.content).toContain('## 1.1. Hành lý xách tay');
    expect(result.suggestedHierarchyPath).toContain('1.1. Hành lý xách tay');
  });

  it('7. should reconstruct PDF pages using (Y, X) layout, strip repeated headers/footers, and format headings & tables', () => {
    const pages = [1, 2, 3].map((pageNumber) => ({
      pageNumber,
      items: [
        // Boilerplate repeating header on all 3 pages
        { str: 'Tài liệu nội bộ VexGo', x: 50, y: 800, width: 140, height: 9, fontSize: 9, isBold: false },
        // Page content
        ...(pageNumber === 1
          ? [
              { str: 'QUY ĐỊNH HÀNH LÝ', x: 50, y: 740, width: 160, height: 18, fontSize: 18, isBold: true },
              { str: '1.1. Hành lý xách tay', x: 50, y: 700, width: 140, height: 14, fontSize: 14, isBold: true },
              { str: '•', x: 50, y: 675, width: 6, height: 11, fontSize: 11, isBold: false },
              { str: 'Tối đa 7kg / hành khách.', x: 62, y: 675, width: 130, height: 11, fontSize: 11, isBold: false },
            ]
          : [
              { str: `Loại kiện ${pageNumber}`, x: 50, y: 710, width: 80, height: 11, fontSize: 11, isBold: false },
              { str: '20kg miễn phí', x: 240, y: 710, width: 90, height: 11, fontSize: 11, isBold: false },
              { str: `Quá cước ${pageNumber}`, x: 50, y: 690, width: 80, height: 11, fontSize: 11, isBold: false },
              { str: '15.000đ / kg', x: 240, y: 690, width: 90, height: 11, fontSize: 11, isBold: false },
            ]),
        // Boilerplate footer
        { str: `Trang ${pageNumber} / 3`, x: 480, y: 30, width: 60, height: 9, fontSize: 9, isBold: false },
      ],
    }));

    const { markdown, hasSelectableText } = reconstructPdfPagesToMarkdown(pages);

    expect(hasSelectableText).toBe(true);
    expect(markdown).toContain('# QUY ĐỊNH HÀNH LÝ');
    expect(markdown).toContain('## 1.1. Hành lý xách tay');
    expect(markdown).toContain('- Tối đa 7kg / hành khách.');
    expect(markdown).toContain('| Loại kiện 2 | 20kg miễn phí |');
    expect(markdown).not.toContain('Tài liệu nội bộ VexGo');
    expect(markdown).not.toContain('Trang 1 / 3');
  });

  it('8. should flag scanned PDFs lacking selectable text', () => {
    const emptyScanPages = [
      { pageNumber: 1, items: [] },
      { pageNumber: 2, items: [{ str: '1', x: 10, y: 10, width: 5, height: 9, fontSize: 9, isBold: false }] },
    ];

    const res = reconstructPdfPagesToMarkdown(emptyScanPages);
    expect(res.hasSelectableText).toBe(false);
  });

  it('9. should suggest hierarchy path automatically from document title and sections', () => {
    const suggestion = suggestHierarchyPath(
      'Quy chế VexGo',
      '# Quy chế VexGo\n\n## Chương II: Hành lý\n\nTối đa 20kg.',
    );
    expect(suggestion).toBe('[Quy chế VexGo] > [Chương II: Hành lý]');
  });
});
