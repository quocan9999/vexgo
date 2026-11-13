'use client';

import { useRef, useState } from 'react';
import {
  Bold,
  Eye,
  Heading2,
  Heading3,
  List,
  Loader2,
  Pencil,
  Sparkles,
  Table2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/action-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  type AiKnowledgeDocumentItem,
  type AiKnowledgeScope,
  type CreateKnowledgeDocumentInput,
  type UpdateKnowledgeDocumentInput,
} from '../types/ai-knowledge';
import {
  DocumentParseError,
  parseKnowledgeDocumentFile,
  suggestHierarchyPath,
} from '../utils/document-parser';
import { MarkdownContentRenderer } from './markdown-content-renderer';

interface AiKnowledgeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: AiKnowledgeDocumentItem | null;
  onSubmitCreate: (input: CreateKnowledgeDocumentInput) => Promise<unknown>;
  onSubmitUpdate: (
    id: number,
    input: UpdateKnowledgeDocumentInput,
  ) => Promise<unknown>;
  isTenantScope?: boolean;
}

interface FormInnerProps {
  document: AiKnowledgeDocumentItem | null;
  onSubmitCreate: (input: CreateKnowledgeDocumentInput) => Promise<unknown>;
  onSubmitUpdate: (
    id: number,
    input: UpdateKnowledgeDocumentInput,
  ) => Promise<unknown>;
  isTenantScope: boolean;
  onClose: () => void;
}

function AiKnowledgeFormInner({
  document,
  onSubmitCreate,
  onSubmitUpdate,
  isTenantScope,
  onClose,
}: FormInnerProps) {
  const t = useTranslations('aiKnowledge');
  const locale = useLocale();
  const isEdit = Boolean(document);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const defaultHierarchyPath = isTenantScope
    ? '[Quy chế Nhà xe] > [Chương I: Quy định chung]'
    : '[Quy chế VexGo] > [Chương I: Quy định chung]';

  const [title, setTitle] = useState(document?.title ?? '');
  const [documentCode, setDocumentCode] = useState(document?.documentCode ?? '');
  const [category, setCategory] = useState(
    document?.category ?? 'CHINH_SACH_HOAN_HUY',
  );
  const [hierarchyPath, setHierarchyPath] = useState(
    document?.hierarchyPath ?? defaultHierarchyPath,
  );
  const [scope, setScope] = useState<AiKnowledgeScope>(
    document?.scope ?? (isTenantScope ? 'TENANT' : 'GLOBAL'),
  );
  const [rawContent, setRawContent] = useState(document?.rawContent ?? '');
  const [isActive, setIsActive] = useState(document?.isActive ?? true);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');

  const [submitting, setSubmitting] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const insertMarkdownSnippet = (
    prefix: string,
    suffix = '',
    placeholderText = '',
  ) => {
    const el = textareaRef.current;
    if (!el) {
      setRawContent((prev) => `${prev}${prev ? '\n' : ''}${prefix}${placeholderText}${suffix}`);
      return;
    }

    const start = el.selectionStart ?? rawContent.length;
    const end = el.selectionEnd ?? rawContent.length;
    const selected = rawContent.slice(start, end) || placeholderText;
    const nextValue =
      rawContent.slice(0, start) + prefix + selected + suffix + rawContent.slice(end);
    setRawContent(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + prefix.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSuggestHierarchy = () => {
    setHierarchyPath(suggestHierarchyPath(title, rawContent));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingFile(true);
    setValidationError(null);

    try {
      const result = await parseKnowledgeDocumentFile(file);
      setRawContent(result.content);
      const nextTitle = !title.trim() && result.defaultTitle ? result.defaultTitle : title;
      if (!title.trim() && result.defaultTitle) {
        setTitle(result.defaultTitle);
      }
      if (!hierarchyPath.trim() || hierarchyPath === defaultHierarchyPath) {
        setHierarchyPath(
          result.suggestedHierarchyPath ||
            suggestHierarchyPath(nextTitle, result.content),
        );
      }
      toast.success(
        t('form.extractedSuccess', {
          count: result.characterCount.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN'),
          ext: result.fileExtension,
          fileName: file.name,
        }),
      );
    } catch (err) {
      let message = t('form.errors.fileParseGeneric');
      if (err instanceof DocumentParseError) {
        message =
          err.code !== 'PARSE_FAILED' ? t(`form.errors.${err.code}`) : err.message;
      } else if (err instanceof Error) {
        message = err.message;
      }
      setValidationError(message);
      toast.error(message);
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedTitle = title.trim();
    const trimmedHierarchy = hierarchyPath.trim();
    const trimmedContent = rawContent.trim();

    if (!trimmedTitle) {
      setValidationError(t('form.errors.titleRequired'));
      return;
    }
    if (!trimmedHierarchy) {
      setValidationError(t('form.errors.hierarchyRequired'));
      return;
    }
    if (!trimmedContent) {
      setValidationError(t('form.errors.contentRequired'));
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && document) {
        await onSubmitUpdate(document.id, {
          title: trimmedTitle,
          category,
          scope,
          hierarchyPath: trimmedHierarchy,
          rawContent: trimmedContent,
          isActive,
        });
      } else {
        await onSubmitCreate({
          title: trimmedTitle,
          documentCode: documentCode.trim() || undefined,
          category,
          scope,
          hierarchyPath: trimmedHierarchy,
          rawContent: trimmedContent,
          isActive,
        });
      }
      onClose();
    } catch {
      // Error handled by hook toast
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
      {validationError && (
        <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          {validationError}
        </div>
      )}

      {/* 1. Tiêu đề */}
      <Field>
        <FieldLabel htmlFor="knowledge-title">
          {t('form.titleLabel')}
        </FieldLabel>
        <Input
          id="knowledge-title"
          placeholder={t('form.titlePlaceholder')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={submitting}
          autoFocus
        />
      </Field>

      {/* 2. Hàng: Mã tài liệu & Danh mục */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="knowledge-code">
            {t('form.codeLabel')}
          </FieldLabel>
          <Input
            id="knowledge-code"
            placeholder={isEdit ? '' : t('form.codePlaceholder')}
            value={documentCode}
            onChange={(e) => setDocumentCode(e.target.value)}
            disabled={submitting || isEdit}
            className="font-mono text-xs"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="knowledge-category">{t('form.categoryLabel')}</FieldLabel>
          <Select
            value={category}
            onValueChange={(val) => setCategory(val ?? 'CHINH_SACH_HOAN_HUY')}
            disabled={submitting}
          >
            <SelectTrigger id="knowledge-category">
              <SelectValue placeholder={t('form.categoryPlaceholder')}>
                {KNOWLEDGE_CATEGORY_OPTIONS.some((opt) => opt.value === category)
                  ? t(`categories.${category}`)
                  : category}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {KNOWLEDGE_CATEGORY_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {t(`categories.${opt.value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {/* 3. Đường dẫn phân cấp & Phạm vi */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="knowledge-hierarchy">
              {t('form.hierarchyLabel')}
            </FieldLabel>
            <button
              type="button"
              onClick={handleSuggestHierarchy}
              disabled={submitting}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Wand2 className="size-3" />
              {t('form.hierarchySuggestBtn')}
            </button>
          </div>
          <Input
            id="knowledge-hierarchy"
            placeholder={t('form.hierarchyPlaceholder')}
            value={hierarchyPath}
            onChange={(e) => setHierarchyPath(e.target.value)}
            disabled={submitting}
          />
          <span className="text-[11px] text-muted-foreground leading-snug">
            {t('form.hierarchyHelper')}
          </span>
        </Field>

        <Field>
          <FieldLabel htmlFor="knowledge-scope">{t('form.scopeLabel')}</FieldLabel>
          <Select
            value={scope}
            onValueChange={(val) => setScope((val as AiKnowledgeScope) ?? 'GLOBAL')}
            disabled={submitting || isTenantScope}
          >
            <SelectTrigger id="knowledge-scope">
              <SelectValue placeholder={t('form.scopePlaceholder')}>
                {scope === 'GLOBAL' ? t('scopes.GLOBAL') : t('scopes.TENANT')}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="GLOBAL">{t('scopes.GLOBAL')}</SelectItem>
              <SelectItem value="TENANT">{t('scopes.TENANT')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      {/* 4. Nội dung Markdown: Soạn thảo & Xem trước */}
      <Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FieldLabel htmlFor="knowledge-content">
            {t('form.contentLabel')}
          </FieldLabel>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {t('form.charCount', { count: rawContent.length.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN') })}
            </span>
            <input
              type="file"
              ref={fileInputRef}
              accept=".txt,.md,.docx,.pdf"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting || parsingFile}
            >
              {parsingFile ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  {t('form.uploadingBtn')}
                </>
              ) : (
                <>
                  <Upload className="size-3.5" />
                  {t('form.uploadBtn')}
                </>
              )}
            </Button>
          </div>
        </div>

        <Tabs
          value={editorTab}
          onValueChange={(v) => setEditorTab(v === 'preview' ? 'preview' : 'edit')}
          className="w-full"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1">
            <TabsList variant="line" className="h-8">
              <TabsTrigger value="edit" className="text-xs gap-1.5 px-2.5">
                <Pencil className="size-3.5" />
                {t('form.editTab')}
              </TabsTrigger>
              <TabsTrigger value="preview" className="text-xs gap-1.5 px-2.5">
                <Eye className="size-3.5" />
                {t('form.previewTab')}
              </TabsTrigger>
            </TabsList>

            {editorTab === 'edit' && (
              <div className="flex items-center gap-1" role="toolbar" aria-label="Markdown formatting toolbar">
                <button
                  type="button"
                  onClick={() => insertMarkdownSnippet('\n## ', '', t('form.toolbarHeading2'))}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('form.toolbarHeading2')}
                >
                  <Heading2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertMarkdownSnippet('\n### ', '', t('form.toolbarHeading3'))}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('form.toolbarHeading3')}
                >
                  <Heading3 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertMarkdownSnippet('**', '**', t('form.toolbarBold'))}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('form.toolbarBold')}
                >
                  <Bold className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertMarkdownSnippet('\n- ', '', t('form.toolbarBullet'))}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('form.toolbarBullet')}
                >
                  <List className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertMarkdownSnippet(
                      '\n| Cột 1 | Cột 2 |\n| --- | --- |\n| Giá trị 1 | Giá trị 2 |\n',
                    )
                  }
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('form.toolbarTable')}
                >
                  <Table2 className="size-3.5" />
                </button>
              </div>
            )}
          </div>

          <TabsContent value="edit" className="pt-2">
            <Textarea
              ref={textareaRef}
              id="knowledge-content"
              rows={10}
              placeholder={t('form.titlePlaceholder')}
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              disabled={submitting}
              className="font-mono text-[13px] leading-relaxed"
            />
          </TabsContent>

          <TabsContent value="preview" className="pt-2">
            <div className="min-h-[240px] max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              {rawContent.trim() ? (
                <MarkdownContentRenderer content={rawContent} />
              ) : (
                <p className="text-xs text-muted-foreground italic py-10 text-center">
                  {t('form.previewEmpty')}
                </p>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </Field>

      {/* 5. Cờ kích hoạt */}
      <div className="flex items-center gap-2 pt-1">
        <input
          type="checkbox"
          id="knowledge-is-active"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          disabled={submitting}
          className="size-4 rounded border-slate-300 text-primary focus:ring-primary"
        />
        <label
          htmlFor="knowledge-is-active"
          className="text-xs font-semibold text-foreground cursor-pointer select-none"
        >
          {t('form.activeLabel')}
        </label>
      </div>

      <DialogFooter className="pt-3">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={submitting}
        >
          {t('form.cancelBtn')}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-2">
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {t('form.savingBtn')}
            </>
          ) : (
            t('form.saveBtn')
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AiKnowledgeFormDialog({
  open,
  onOpenChange,
  document,
  onSubmitCreate,
  onSubmitUpdate,
  isTenantScope = false,
}: AiKnowledgeFormDialogProps) {
  const t = useTranslations('aiKnowledge');
  const isEdit = Boolean(document);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
            <Sparkles className="size-5 text-primary shrink-0" />
            {isEdit ? t('form.editTitle') : t('form.createTitle')}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {isEdit ? t('form.editDescription') : t('form.createDescription')}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <AiKnowledgeFormInner
            key={document ? `edit-${document.id}` : 'create'}
            document={document}
            onSubmitCreate={onSubmitCreate}
            onSubmitUpdate={onSubmitUpdate}
            isTenantScope={isTenantScope}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
