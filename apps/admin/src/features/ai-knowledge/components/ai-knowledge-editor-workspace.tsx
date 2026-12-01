'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bold,
  ChevronDown,
  ChevronUp,
  Columns2,
  Eye,
  FileText,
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
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import {
  ResourceNotice,
  ResourceState,
} from '@/components/admin/resource-ui';
import { Button } from '@/components/ui/action-button';
import { Card } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAdminSession } from '@/features/admin-auth/hooks/use-admin-session';
import { getAdminAccessScope } from '@/features/admin-auth/services/admin-scope';
import { SuperAdminLayout } from '@/features/super-admin-layout/components/super-admin-layout';
import {
  createKnowledgeDocument,
  getKnowledgeDocumentDetail,
  updateKnowledgeDocument,
} from '../services/ai-knowledge-service';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  type AiKnowledgeDocumentItem,
  type AiKnowledgeScope,
} from '../types/ai-knowledge';
import {
  DocumentParseError,
  parseKnowledgeDocumentFile,
  suggestHierarchyPath,
} from '../utils/document-parser';
import { MarkdownContentRenderer } from './markdown-content-renderer';

export interface AiKnowledgeEditorWorkspaceProps {
  mode: 'create' | 'edit';
  documentId?: number;
}

type EditorViewMode = 'split' | 'edit' | 'preview';
type FieldErrorMap = Partial<Record<'title' | 'hierarchyPath' | 'rawContent', string>>;

export function AiKnowledgeEditorWorkspace({
  mode,
  documentId,
}: AiKnowledgeEditorWorkspaceProps) {
  const t = useTranslations('aiKnowledge');
  const locale = useLocale();
  const router = useRouter();
  const authState = useAdminSession();
  const isTenantScope =
    authState.status === 'authenticated' &&
    getAdminAccessScope(authState.session) === 'tenant';

  const isEdit = mode === 'edit';

  if (!isEdit) {
    return (
      <SuperAdminLayout
        activeSection="ai-knowledge"
        breadcrumbs={[
          { label: t('management.breadcrumb'), href: '/ai-knowledge' },
          { label: t('workspace.breadcrumbCreate') },
        ]}
      >
        <AiKnowledgeEditorForm
          mode="create"
          initialDocument={null}
          isTenantScope={isTenantScope}
          onSaved={(doc) => {
            toast.success(
              t('workspace.createSuccessToast', { code: doc.documentCode }),
            );
            router.push(`/ai-knowledge/${doc.id}`);
          }}
        />
      </SuperAdminLayout>
    );
  }

  return (
    <AiKnowledgeEditLoader
      documentId={documentId ?? Number.NaN}
      isTenantScope={isTenantScope}
      locale={locale}
    />
  );
}

function AiKnowledgeEditLoader({
  documentId,
  isTenantScope,
  locale,
}: {
  documentId: number;
  isTenantScope: boolean;
  locale: string;
}) {
  const t = useTranslations('aiKnowledge');
  const router = useRouter();

  const [loadState, setLoadState] = useState<
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'success'; doc: AiKnowledgeDocumentItem }
  >(() =>
    Number.isInteger(documentId) && documentId > 0
      ? { status: 'loading' }
      : { status: 'error', message: '__NOT_FOUND__' },
  );
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!Number.isInteger(documentId) || documentId <= 0) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    getKnowledgeDocumentDetail(documentId, controller.signal)
      .then((doc) => {
        if (active) {
          setLoadState({ status: 'success', doc });
        }
      })
      .catch((err: unknown) => {
        if (active && !controller.signal.aborted) {
          setLoadState({
            status: 'error',
            message:
              err instanceof Error && err.message ? err.message : '__NOT_FOUND__',
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId, retryCount]);

  const doc = loadState.status === 'success' ? loadState.doc : null;
  const breadcrumbs = doc
    ? [
        { label: t('management.breadcrumb'), href: '/ai-knowledge' },
        { label: doc.documentCode, href: `/ai-knowledge/${doc.id}` },
        { label: t('workspace.breadcrumbEdit') },
      ]
    : [
        { label: t('management.breadcrumb'), href: '/ai-knowledge' },
        { label: t('workspace.breadcrumbEdit') },
      ];

  return (
    <SuperAdminLayout activeSection="ai-knowledge" breadcrumbs={breadcrumbs}>
      <div className="admin-page-content admin-ui space-y-6">
        {loadState.status === 'loading' ? (
          <Card className="p-8">
            <ResourceState loading>
              <p className="font-semibold text-foreground">
                {t('workspace.loadingEdit')}
              </p>
            </ResourceState>
          </Card>
        ) : loadState.status === 'error' ? (
          <Card className="p-8">
            <ResourceState error>
              <p className="font-semibold text-rose-700">
                {t('workspace.notFoundEditTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {loadState.message === '__NOT_FOUND__'
                  ? t('detail.notFoundDesc')
                  : loadState.message}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
                <Button
                  nativeButton={false}
                  render={<Link href="/ai-knowledge" />}
                  variant="outline"
                  size="sm"
                >
                  <ArrowLeft className="size-4" />
                  {t('workspace.backToList')}
                </Button>
                {Number.isInteger(documentId) && documentId > 0 && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setLoadState({ status: 'loading' });
                      setRetryCount((c) => c + 1);
                    }}
                  >
                    {t('management.retryBtn')}
                  </Button>
                )}
              </div>
            </ResourceState>
          </Card>
        ) : isTenantScope && loadState.doc.scope === 'GLOBAL' ? (
          <Card className="p-8">
            <ResourceState error>
              <p className="font-semibold text-rose-700">
                {t('workspace.tenantReadOnlyTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('workspace.tenantReadOnlyDesc')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
                <Button
                  nativeButton={false}
                  render={<Link href={`/ai-knowledge/${loadState.doc.id}`} />}
                  variant="outline"
                  size="sm"
                >
                  <ArrowLeft className="size-4" />
                  {t('workspace.backToDetail')}
                </Button>
              </div>
            </ResourceState>
          </Card>
        ) : (
          <AiKnowledgeEditorForm
            key={`${loadState.doc.id}-${locale}`}
            mode="edit"
            initialDocument={loadState.doc}
            isTenantScope={isTenantScope}
            embeddedInPageContent
            onSaved={(updated) => {
              toast.success(
                t('workspace.updateSuccessToast', { code: updated.documentCode }),
              );
              router.push(`/ai-knowledge/${updated.id}`);
            }}
          />
        )}
      </div>
    </SuperAdminLayout>
  );
}

function AiKnowledgeEditorForm({
  mode,
  initialDocument,
  isTenantScope,
  embeddedInPageContent = false,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initialDocument: AiKnowledgeDocumentItem | null;
  isTenantScope: boolean;
  embeddedInPageContent?: boolean;
  onSaved: (doc: AiKnowledgeDocumentItem) => void;
}) {
  const t = useTranslations('aiKnowledge');
  const locale = useLocale();
  const isEdit = mode === 'edit' && Boolean(initialDocument);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const hierarchyInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const defaultHierarchyPath =
    locale === 'en'
      ? isTenantScope
        ? '[Operator Policy] > [Chapter I: General Regulations]'
        : '[VexGo Policy] > [Chapter I: General Regulations]'
      : isTenantScope
        ? '[Quy chế Nhà xe] > [Chương I: Quy định chung]'
        : '[Quy chế VexGo] > [Chương I: Quy định chung]';

  const [title, setTitle] = useState(initialDocument?.title ?? '');
  const [documentCode, setDocumentCode] = useState(
    initialDocument?.documentCode ?? '',
  );
  const [category, setCategory] = useState(
    initialDocument?.category ?? 'CHINH_SACH_HOAN_HUY',
  );
  const [hierarchyPath, setHierarchyPath] = useState(
    initialDocument?.hierarchyPath ?? defaultHierarchyPath,
  );
  const [scope, setScope] = useState<AiKnowledgeScope>(
    initialDocument?.scope ?? (isTenantScope ? 'TENANT' : 'GLOBAL'),
  );
  const [rawContent, setRawContent] = useState(initialDocument?.rawContent ?? '');
  const [isActive, setIsActive] = useState(initialDocument?.isActive ?? true);

  const [metaCollapsed, setMetaCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
  const [submitting, setSubmitting] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);

  const backHref =
    isEdit && initialDocument
      ? `/ai-knowledge/${initialDocument.id}`
      : '/ai-knowledge';
  const backLabel = isEdit
    ? t('workspace.backToDetail')
    : t('workspace.backToList');

  const categoryLabel = KNOWLEDGE_CATEGORY_OPTIONS.some(
    (opt) => opt.value === category,
  )
    ? t(`categories.${category}`)
    : t('form.categoryPlaceholder');

  const scopeLabel =
    scope === 'GLOBAL' || scope === 'TENANT'
      ? t(`scopes.${scope}`)
      : t('form.scopePlaceholder');

  const trimmedLength = rawContent.trim().length;
  const estimatedChunks =
    trimmedLength > 0 ? Math.max(1, Math.ceil(trimmedLength / 900)) : 0;

  const insertMarkdownSnippet = (
    prefix: string,
    suffix = '',
    placeholderText = '',
  ) => {
    const el = textareaRef.current;
    if (!el) {
      setRawContent(
        (prev) => `${prev}${prev ? '\n' : ''}${prefix}${placeholderText}${suffix}`,
      );
      return;
    }

    const start = el.selectionStart ?? rawContent.length;
    const end = el.selectionEnd ?? rawContent.length;
    const selected = rawContent.slice(start, end) || placeholderText;
    const nextValue =
      rawContent.slice(0, start) +
      prefix +
      selected +
      suffix +
      rawContent.slice(end);
    setRawContent(nextValue);
    setFieldErrors((prev) => ({ ...prev, rawContent: undefined }));

    if (viewMode === 'preview') {
      setViewMode('split');
    }

    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + prefix.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSuggestHierarchy = () => {
    setHierarchyPath(suggestHierarchyPath(title, rawContent));
    setFieldErrors((prev) => ({ ...prev, hierarchyPath: undefined }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingFile(true);
    setFormError(null);

    try {
      const result = await parseKnowledgeDocumentFile(file);
      setRawContent(result.content);
      setFieldErrors((prev) => ({ ...prev, rawContent: undefined }));

      const nextTitle =
        !title.trim() && result.defaultTitle ? result.defaultTitle : title;
      if (!title.trim() && result.defaultTitle) {
        setTitle(result.defaultTitle);
        setFieldErrors((prev) => ({ ...prev, title: undefined }));
      }
      if (!hierarchyPath.trim() || hierarchyPath === defaultHierarchyPath) {
        setHierarchyPath(
          result.suggestedHierarchyPath ||
            suggestHierarchyPath(nextTitle, result.content),
        );
        setFieldErrors((prev) => ({ ...prev, hierarchyPath: undefined }));
      }

      toast.success(
        t('form.extractedSuccess', {
          count: result.characterCount.toLocaleString(
            locale === 'en' ? 'en-US' : 'vi-VN',
          ),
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
      setFormError(message);
      toast.error(message);
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    const trimmedHierarchy = hierarchyPath.trim();
    const trimmedContent = rawContent.trim();

    const nextErrors: FieldErrorMap = {};
    if (!trimmedTitle) {
      nextErrors.title = t('form.errors.titleRequired');
    }
    if (!trimmedHierarchy) {
      nextErrors.hierarchyPath = t('form.errors.hierarchyRequired');
    }
    if (!trimmedContent) {
      nextErrors.rawContent = t('form.errors.contentRequired');
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (nextErrors.title) {
        setMetaCollapsed(false);
        requestAnimationFrame(() => titleInputRef.current?.focus());
      } else if (nextErrors.hierarchyPath) {
        setMetaCollapsed(false);
        requestAnimationFrame(() => hierarchyInputRef.current?.focus());
      } else if (nextErrors.rawContent) {
        if (viewMode === 'preview') setViewMode('split');
        requestAnimationFrame(() => textareaRef.current?.focus());
      }
      return;
    }

    setSubmitting(true);
    try {
      let saved: AiKnowledgeDocumentItem;
      if (isEdit && initialDocument) {
        saved = await updateKnowledgeDocument(initialDocument.id, {
          title: trimmedTitle,
          category,
          hierarchyPath: trimmedHierarchy,
          rawContent: trimmedContent,
          isActive,
        });
      } else {
        saved = await createKnowledgeDocument({
          title: trimmedTitle,
          documentCode: documentCode.trim() || undefined,
          category,
          scope: isTenantScope ? 'TENANT' : scope,
          hierarchyPath: trimmedHierarchy,
          rawContent: trimmedContent,
          isActive,
        });
      }
      onSaved(saved);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : t('workspace.saveErrorGeneric');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const content = (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      {/* Header bar với Back + Nhập file + Lưu */}
      <AdminPageHeader
        title={isEdit ? `${t('form.editTitle')}: ${initialDocument?.title ?? ''}` : t('form.createTitle')}
        titleId="ai-knowledge-editor-title"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              nativeButton={false}
              render={<Link href={backHref} />}
              variant="outline"
              size="sm"
              className="gap-1.5 h-9"
            >
              <ArrowLeft className="size-4" aria-hidden />
              {backLabel}
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.docx,.pdf"
              onChange={handleFileUpload}
              className="hidden"
              disabled={parsingFile || submitting}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 h-9 border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100"
              onClick={() => fileInputRef.current?.click()}
              disabled={parsingFile || submitting}
            >
              {parsingFile ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-4" aria-hidden />
              )}
              {parsingFile ? t('form.uploadingBtn') : t('form.uploadBtn')}
            </Button>

            <Button
              type="submit"
              size="sm"
              disabled={submitting || parsingFile}
              className="gap-1.5 h-9"
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Sparkles className="size-4" aria-hidden />
              )}
              {submitting ? t('form.savingBtn') : t('form.saveBtn')}
            </Button>
          </div>
        }
      />

      {formError && <ResourceNotice kind="error">{formError}</ResourceNotice>}

      {/* Card 1: Thông tin định danh & Phân cấp */}
      <Card className="overflow-hidden border border-border/80 shadow-2xs p-0 gap-0">
        <div className="flex items-center justify-between border-b border-border/80 bg-slate-50/60 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-lg bg-blue-50 text-primary">
              <FileText className="size-3.5" aria-hidden />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t('workspace.metaSectionTitle')}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setMetaCollapsed((prev) => !prev)}
            className="gap-1 text-slate-600"
          >
            <span>
              {metaCollapsed
                ? t('workspace.expandMeta')
                : t('workspace.collapseMeta')}
            </span>
            {metaCollapsed ? (
              <ChevronDown className="size-3.5" aria-hidden />
            ) : (
              <ChevronUp className="size-3.5" aria-hidden />
            )}
          </Button>
        </div>

        {!metaCollapsed && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4">
            <Field
              className="xl:col-span-5"
              data-invalid={Boolean(fieldErrors.title)}
            >
              <FieldLabel
                htmlFor="ai-doc-title"
                className="text-[13px] font-semibold"
              >
                {t('form.titleLabel')}
              </FieldLabel>
              <Input
                ref={titleInputRef}
                id="ai-doc-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder={t('form.titlePlaceholder')}
                disabled={submitting}
              />
              <FieldError>{fieldErrors.title}</FieldError>
            </Field>

            <Field className="xl:col-span-3">
              <FieldLabel
                htmlFor="ai-doc-code"
                className="text-[13px] font-semibold"
              >
                {t('form.codeLabel')}
              </FieldLabel>
              <Input
                id="ai-doc-code"
                value={documentCode}
                onChange={(e) => setDocumentCode(e.target.value.toUpperCase())}
                placeholder={t('form.codePlaceholder')}
                disabled={isEdit || submitting}
                className="font-mono"
              />
              {isEdit && (
                <span className="text-[11px] text-muted-foreground">
                  {t('workspace.codeImmutableHint')}
                </span>
              )}
            </Field>

            <Field className="xl:col-span-2">
              <FieldLabel
                htmlFor="ai-doc-category"
                className="text-[13px] font-semibold"
              >
                {t('form.categoryLabel')}
              </FieldLabel>
              <Select
                value={category}
                onValueChange={(val) => {
                  if (val) setCategory(val);
                }}
                disabled={submitting}
              >
                <SelectTrigger id="ai-doc-category">
                  <SelectValue placeholder={t('form.categoryPlaceholder')}>
                    {categoryLabel}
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

            <Field className="xl:col-span-2">
              <FieldLabel
                htmlFor="ai-doc-scope"
                className="text-[13px] font-semibold"
              >
                {t('form.scopeLabel')}
              </FieldLabel>
              <Select
                value={scope}
                onValueChange={(val) => {
                  if (val) setScope(val as AiKnowledgeScope);
                }}
                disabled={isEdit || isTenantScope || submitting}
              >
                <SelectTrigger id="ai-doc-scope">
                  <SelectValue placeholder={t('form.scopePlaceholder')}>
                    {scopeLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {!isTenantScope && (
                    <SelectItem value="GLOBAL">{t('scopes.GLOBAL')}</SelectItem>
                  )}
                  {(isTenantScope || isEdit) && (
                    <SelectItem value="TENANT">{t('scopes.TENANT')}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </Field>

            <Field
              className="md:col-span-2 xl:col-span-8"
              data-invalid={Boolean(fieldErrors.hierarchyPath)}
            >
              <div className="flex items-center justify-between gap-2">
                <FieldLabel
                  htmlFor="ai-doc-hierarchy"
                  className="text-[13px] font-semibold"
                >
                  {t('form.hierarchyLabel')}
                </FieldLabel>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSuggestHierarchy}
                  disabled={submitting}
                  className="h-6 px-2 text-xs font-medium text-blue-700 hover:text-blue-800 hover:bg-blue-50 gap-1"
                >
                  <Wand2 className="size-3.5" aria-hidden />
                  {t('form.hierarchySuggestBtn')}
                </Button>
              </div>
              <Input
                ref={hierarchyInputRef}
                id="ai-doc-hierarchy"
                value={hierarchyPath}
                onChange={(e) => {
                  setHierarchyPath(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    hierarchyPath: undefined,
                  }));
                }}
                placeholder={t('form.hierarchyPlaceholder')}
                disabled={submitting}
                className="font-mono text-xs"
              />
              <span className="text-[11px] text-muted-foreground">
                {t('form.hierarchyHelper')}
              </span>
              <FieldError>{fieldErrors.hierarchyPath}</FieldError>
            </Field>

            <div className="md:col-span-2 xl:col-span-4 flex items-end pb-1">
              <label
                htmlFor="ai-doc-active"
                className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[var(--admin-radius-control)] border border-emerald-200/80 bg-emerald-50/50 px-3.5 select-none"
              >
                <input
                  id="ai-doc-active"
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  disabled={submitting}
                  className="size-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs font-semibold text-emerald-900">
                  {t('form.activeLabel')}
                </span>
              </label>
            </div>
          </div>
        )}
      </Card>

      {/* Card 2: Full-page Markdown Editor (Split View on Desktop, Tabs on Mobile) */}
      <Card className="overflow-hidden border border-border/80 shadow-2xs p-0 gap-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-slate-50/70 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-800 mr-1">
              {t('form.contentLabel')}
            </span>
            <div className="h-4 w-px bg-border mx-1 hidden sm:block" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => insertMarkdownSnippet('## ', '', 'Tiêu đề mục')}
              title={t('form.toolbarHeading2')}
              aria-label={t('form.toolbarHeading2')}
              disabled={submitting}
              className="h-7 px-2 text-xs gap-1"
            >
              <Heading2 className="size-3.5" aria-hidden />
              <span>H2</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => insertMarkdownSnippet('### ', '', 'Mục con')}
              title={t('form.toolbarHeading3')}
              aria-label={t('form.toolbarHeading3')}
              disabled={submitting}
              className="h-7 px-2 text-xs gap-1"
            >
              <Heading3 className="size-3.5" aria-hidden />
              <span>H3</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => insertMarkdownSnippet('**', '**', 'chữ đậm')}
              title={t('form.toolbarBold')}
              aria-label={t('form.toolbarBold')}
              disabled={submitting}
              className="h-7 px-2 text-xs"
            >
              <Bold className="size-3.5" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => insertMarkdownSnippet('- ', '', 'Nội dung quy định')}
              title={t('form.toolbarBullet')}
              aria-label={t('form.toolbarBullet')}
              disabled={submitting}
              className="h-7 px-2 text-xs"
            >
              <List className="size-3.5" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                insertMarkdownSnippet(
                  '\n| Hạng mục | Quy định | Ghi chú |\n|---|---|---|\n| Mục 1 | Chi tiết | ... |\n',
                  '',
                  '',
                )
              }
              title={t('form.toolbarTable')}
              aria-label={t('form.toolbarTable')}
              disabled={submitting}
              className="h-7 px-2 text-xs gap-1"
            >
              <Table2 className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">{t('form.toolbarTable')}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md border border-border bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
              {t('form.charCount', {
                count: rawContent.length.toLocaleString(
                  locale === 'en' ? 'en-US' : 'vi-VN',
                ),
              })}
            </span>
            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
              {t('workspace.estChunks', { count: estimatedChunks })}
            </span>

            {/* Mode Switcher */}
            <Tabs
              value={viewMode}
              onValueChange={(v) => setViewMode(v as EditorViewMode)}
              className="w-auto"
            >
              <TabsList className="h-8 p-0.5">
                <TabsTrigger
                  value="split"
                  className="hidden lg:inline-flex h-7 px-2.5 text-xs gap-1"
                >
                  <Columns2 className="size-3.5" aria-hidden />
                  {t('workspace.viewSplit')}
                </TabsTrigger>
                <TabsTrigger value="edit" className="h-7 px-2.5 text-xs gap-1">
                  <Pencil className="size-3.5" aria-hidden />
                  {t('workspace.viewEditOnly')}
                </TabsTrigger>
                <TabsTrigger value="preview" className="h-7 px-2.5 text-xs gap-1">
                  <Eye className="size-3.5" aria-hidden />
                  {t('workspace.viewPreviewOnly')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        {fieldErrors.rawContent && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2">
            <FieldError>{fieldErrors.rawContent}</FieldError>
          </div>
        )}

        <div
          className={
            viewMode === 'split'
              ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border min-h-[540px]'
              : 'grid grid-cols-1 min-h-[540px]'
          }
        >
          {/* Left Pane: Raw Markdown Editor */}
          {viewMode !== 'preview' && (
            <div className="flex flex-col bg-white min-w-0">
              <div className="flex items-center justify-between border-b border-border/60 bg-slate-50/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <span>{t('workspace.rawPaneLabel')}</span>
                <span className="hidden sm:inline font-mono normal-case text-slate-400">
                  {t('workspace.rawPaneHint')}
                </span>
              </div>
              <Textarea
                ref={textareaRef}
                id="ai-doc-content"
                aria-label={t('form.contentLabel')}
                value={rawContent}
                onChange={(e) => {
                  setRawContent(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, rawContent: undefined }));
                }}
                rows={22}
                placeholder="## 1. Quy định chung&#10;- Thời gian áp dụng..."
                disabled={submitting}
                className="flex-1 min-h-[520px] resize-y rounded-none border-0 p-5 font-mono text-[13px] leading-relaxed focus-visible:ring-0 focus-visible:border-transparent"
              />
            </div>
          )}

          {/* Right Pane: Live Markdown Preview */}
          {viewMode !== 'edit' && (
            <div
              className={
                viewMode === 'split'
                  ? 'hidden lg:flex flex-col bg-slate-50/20 min-w-0'
                  : 'flex flex-col bg-slate-50/20 min-w-0'
              }
            >
              <div className="flex items-center justify-between border-b border-border/60 bg-slate-50/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <span>{t('workspace.previewPaneLabel')}</span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 normal-case">
                  {t('workspace.previewLiveBadge')}
                </span>
              </div>
              <div className="flex-1 max-h-[680px] overflow-y-auto bg-white p-6">
                {trimmedLength > 0 ? (
                  <MarkdownContentRenderer content={rawContent} />
                ) : (
                  <p className="text-sm text-muted-foreground italic">
                    {t('form.previewEmpty')}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>
    </form>
  );

  if (embeddedInPageContent) {
    return content;
  }

  return <div className="admin-page-content admin-ui">{content}</div>;
}
