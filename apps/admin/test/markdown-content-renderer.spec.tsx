import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownContentRenderer } from '@/features/ai-knowledge/components/markdown-content-renderer';

describe('MarkdownContentRenderer', () => {
  it('renders headings, inline formatting, lists, tables, and hr cleanly without raw Markdown syntax', () => {
    const markdown = `# Quy chế VexGo

## 1. Hành lý

### 1.2. Hành lý ký gửi
Tối đa **20 kg** (*miễn cước*) với phí vượt \`15.000 VNĐ / kg\`.

---

- Tối đa 02 kiện
- Không vượt \`80 cm\`

1. Liên hệ quầy vé
2. Cân hành lý

| Kiện | Phí |
| --- | --- |
| Quá cước | 15.000đ |`;

    const html = renderToStaticMarkup(<MarkdownContentRenderer content={markdown} />);

    expect(html).toContain('<h1');
    expect(html).toContain('Quy chế VexGo');
    expect(html).toContain('<h2');
    expect(html).toContain('<h3');
    expect(html).toContain('1.2. Hành lý ký gửi');
    expect(html).toContain('<strong');
    expect(html).toContain('20 kg');
    expect(html).toContain('<em');
    expect(html).toContain('miễn cước');
    expect(html).toContain('<code');
    expect(html).toContain('15.000 VNĐ / kg');
    expect(html).toContain('<hr');
    expect(html).toContain('<ul');
    expect(html).toContain('<ol');
    expect(html).toContain('<table');
    expect(html).toContain('<th');
    expect(html).not.toContain('###');
    expect(html).not.toContain('**20 kg**');
    expect(html).not.toContain('`15.000 VNĐ / kg`');
  });

  it('ignores unsafe non-http links and renders safe anchor tags for https links', () => {
    const markdown = 'Xem [tài liệu](https://vexgo.vn/policy) hoặc [bỏ qua](javascript:alert(1)).';
    const html = renderToStaticMarkup(<MarkdownContentRenderer content={markdown} />);

    expect(html).toContain('href="https://vexgo.vn/policy"');
    expect(html).not.toContain('javascript:');
  });
});
