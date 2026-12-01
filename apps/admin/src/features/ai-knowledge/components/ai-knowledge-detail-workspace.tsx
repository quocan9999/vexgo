'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Copy,
  Cpu,
  Globe2,
  Hash,
  Layers,
  Pencil,
  Power,
  Search,
  Store,
  Trash2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  ResourceConfirmation,
  ResourceRefreshAction,
  ResourceState,
  ResourceStatusBadge,
} from '@/components/admin/resource-ui';
import { Button } from '@/components/ui/action-button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminSession } from '@/features/admin-auth/hooks/use-admin-session';
import { getAdminAccessScope } from '@/features/admin-auth/services/admin-scope';
import { SuperAdminLayout } from '@/features/super-admin-layout/components/super-admin-layout';
import {
  deleteKnowledgeDocument,
  getKnowledgeDocumentDetail,
  toggleKnowledgeDocumentStatus,
} from '../services/ai-knowledge-service';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  type AiKnowledgeDocumentItem,
} from '../types/ai-knowledge';
import { AiKnowledgeDeleteDialog } from './ai-knowledge-delete-dialog';
import { AiKnowledgeTestDialog } from './ai-knowledge-test-dialog';
import { MarkdownContentRenderer } from './markdown-content-renderer';

export interface AiKnowledgeDetailWorkspaceProps {
  documentId: number;
}

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; doc: AiKnowledgeDocumentItem };

function formatTimestamp(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(date)
    .replaceAll('/', '-');
}

export function AiKnowledgeDetailWorkspace({
  documentId,
}: AiKnowledgeDetailWorkspaceProps) {
  const t = useTranslations('aiKnowledge');
  const locale = useLocale();
  const router = useRouter();
  const authState = useAdminSession();
  const isTenantScope =
    authState.status === 'authenticated' &&
    getAdminAccessScope(authState.session) === 'tenant';

  const [detailState, setDetailState] = useState<DetailState>(() =>
    Number.isInteger(documentId) && documentId > 0
      ? { status: 'loading' }
      : { status: 'error', message: '__NOT_FOUND__' },
  );
  const [refreshCount, setRefreshCount] = useState(0);
  const [chunkQuery, setChunkQuery] = useState('');
  const [copiedChunkId, setCopiedChunkId] = useState<number | null>(null);
  const [toggleConfirmOpen, setToggleConfirmOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [testDialogOpen, setTestDialogOpen] = useState(false);

  useEffect(() => {
    if (!Number.isInteger(documentId) || documentId <= 0) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    getKnowledgeDocumentDetail(documentId, controller.signal)
      .then((doc) => {
        if (active) {
          setDetailState({ status: 'success', doc });
        }
      })
      .catch((err: unknown) => {
        if (active && !controller.signal.aborted) {
          setDetailState({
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
  }, [documentId, refreshCount]);

  const doc = detailState.status === 'success' ? detailState.doc : null;
  const breadcrumbs = doc
    ? [
        { label: t('management.breadcrumb'), href: '/ai-knowledge' },
        { label: doc.documentCode },
      ]
    : [
        { label: t('management.breadcrumb'), href: '/ai-knowledge' },
        { label: `#${Number.isNaN(documentId) ? '-' : documentId}` },
      ];

  const handleRefresh = () => {
    setDetailState({ status: 'loading' });
    setRefreshCount((c) => c + 1);
  };

  const handleConfirmToggle = async () => {
    if (!doc) return;
    setToggling(true);
    try {
      const updated = await toggleKnowledgeDocumentStatus(doc.id);
      setDetailState((prev) =>
        prev.status === 'success'
          ? {
              status: 'success',
              doc: {
                ...prev.doc,
                isActive: updated.isActive,
                updatedAt: updated.updatedAt,
              },
            }
          : prev,
      );
      toast.success(
        t('detail.toggleSuccessToast', { code: doc.documentCode }),
      );
      setToggleConfirmOpen(false);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : t('workspace.saveErrorGeneric'),
      );
    } finally {
      setToggling(false);
    }
  };

  const handleConfirmDelete = async (id: number) => {
    await deleteKnowledgeDocument(id);
    toast.success(
      locale === 'en'
        ? `Deleted document [${doc?.documentCode ?? id}] successfully.`
        : `Đã xóa tài liệu [${doc?.documentCode ?? id}] thành công.`,
    );
    router.push('/ai-knowledge');
  };

  const handleCopyChunk = async (chunkIndex: number, text: string, id: number) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedChunkId(id);
      toast.success(t('detail.chunkCopiedToast', { index: chunkIndex + 1 }));
      setTimeout(() => {
        setCopiedChunkId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      toast.error(t('workspace.saveErrorGeneric'));
    }
  };

  const renderBody = () => {
    if (detailState.status === 'loading') {
      return (
        <Card className="p-8">
          <ResourceState loading>
            <p className="font-semibold text-foreground">{t('detail.loadingDoc')}</p>
          </ResourceState>
        </Card>
      );
    }

    if (detailState.status === 'error') {
      return (
        <Card className="p-8">
          <ResourceState error>
            <p className="font-semibold text-rose-700">
              {t('detail.notFoundTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
              {detailState.message === '__NOT_FOUND__'
                ? t('detail.notFoundDesc')
                : detailState.message}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
              <Button
                nativeButton={false}
                render={<Link href="/ai-knowledge" />}
                variant="outline"
                size="sm"
              >
                <ArrowLeft className="size-4" aria-hidden />
                {t('workspace.backToList')}
              </Button>
              {Number.isInteger(documentId) && documentId > 0 && (
                <Button size="sm" onClick={handleRefresh}>
                  {t('management.retryBtn')}
                </Button>
              )}
            </div>
          </ResourceState>
        </Card>
      );
    }

    const currentDoc = detailState.doc;
    const chunks = currentDoc.chunks ?? [];
    const normalizedQuery = chunkQuery.trim().toLowerCase();
    const filteredChunks = normalizedQuery
      ? chunks.filter((chunk) => {
          const idxLabel = `#${chunk.chunkIndex + 1}`;
          return (
            idxLabel.includes(normalizedQuery) ||
            chunk.rawContent.toLowerCase().includes(normalizedQuery) ||
            chunk.headerPrefix.toLowerCase().includes(normalizedQuery)
          );
        })
      : chunks;

    const categoryLabel = KNOWLEDGE_CATEGORY_OPTIONS.some(
      (opt) => opt.value === currentDoc.category,
    )
      ? t(`categories.${currentDoc.category}`)
      : currentDoc.category;

    const canMutate = !(isTenantScope && currentDoc.scope === 'GLOBAL');

    return (
      <>
        {/* Hero Card */}
        <Card className="border border-border/80 bg-white p-5 sm:p-6 shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  nativeButton={false}
                  render={<Link href="/ai-knowledge" />}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-7"
                >
                  <ArrowLeft className="size-3.5" aria-hidden />
                  {t('workspace.backToList')}
                </Button>

                <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
                  {currentDoc.documentCode}
                </span>

                <ResourceStatusBadge
                  tone={currentDoc.isActive ? 'active' : 'muted'}
                >
                  {currentDoc.isActive
                    ? t('management.statusActive')
                    : t('management.statusInactive')}
                </ResourceStatusBadge>

                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {categoryLabel}
                </span>

                {currentDoc.scope === 'GLOBAL' ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                    <Globe2 className="size-3" aria-hidden />
                    {t('scopes.GLOBAL')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <Store className="size-3" aria-hidden />
                    {currentDoc.nhaXe?.tenNhaXe || t('scopes.TENANT')}
                  </span>
                )}
              </div>

              <h1
                id="ai-knowledge-detail-title"
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 [overflow-wrap:anywhere]"
              >
                {currentDoc.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="font-mono text-slate-600 break-all">
                  {currentDoc.hierarchyPath}
                </span>
                <span aria-hidden>•</span>
                <span>
                  {t('detail.updatedAtLabel', {
                    date: formatTimestamp(currentDoc.updatedAt, locale),
                  })}
                </span>
                <span aria-hidden>•</span>
                <span className="font-semibold text-slate-700">
                  {t('detail.chunkCountSummary', { count: chunks.length })}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ResourceRefreshAction
                loading={false}
                onClick={handleRefresh}
              />

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 h-9"
                onClick={() => setTestDialogOpen(true)}
              >
                <Bot className="size-4 text-primary" aria-hidden />
                {t('detail.testRagBtn')}
              </Button>

              {canMutate ? (
                <>
                  <Button
                    nativeButton={false}
                    render={<Link href={`/ai-knowledge/${currentDoc.id}/edit`} />}
                    size="sm"
                    className="gap-1.5 h-9"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                    {t('detail.editBtn')}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setToggleConfirmOpen(true)}
                    className="gap-1.5 h-9"
                  >
                    <Power className="size-3.5" aria-hidden />
                    {currentDoc.isActive
                      ? t('detail.deactivateBtn')
                      : t('detail.activateBtn')}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDeleteDialogOpen(true)}
                    className="gap-1.5 h-9 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    {t('detail.deleteBtn')}
                  </Button>
                </>
              ) : (
                <span
                  className="rounded-md bg-muted/60 px-2.5 py-1.5 text-xs font-medium text-muted-foreground"
                  title={t('table.readOnlyTitle')}
                >
                  {t('table.readOnlyBadge')}
                </span>
              )}
            </div>
          </div>
        </Card>

        {/* Bento 2-Column Workspace: Left Markdown Content (7 cols) | Right Chunk Inspector (5 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <Card className="xl:col-span-7 overflow-hidden border border-border/80 shadow-2xs p-0 gap-0 min-w-0">
            <div className="flex items-center justify-between border-b border-border bg-slate-50/70 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <BookOpen className="size-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold text-slate-900">
                  {t('detail.contentTab')}
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {t('form.charCount', {
                  count: currentDoc.rawContent.length.toLocaleString(
                    locale === 'en' ? 'en-US' : 'vi-VN',
                  ),
                })}
              </span>
            </div>
            <div className="p-5 sm:p-6 overflow-x-auto bg-white">
              <MarkdownContentRenderer content={currentDoc.rawContent} />
            </div>
          </Card>

          <Card className="xl:col-span-5 overflow-hidden border border-border/80 shadow-2xs p-0 gap-0 min-w-0">
            <div className="border-b border-border bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="size-4 text-primary" aria-hidden />
                  <h2 className="text-sm font-bold text-slate-900">
                    {t('detail.chunksTab', { count: chunks.length })}
                  </h2>
                </div>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                  {t('detail.chunkCounterBadge', {
                    shown: filteredChunks.length,
                    total: chunks.length,
                  })}
                </span>
              </div>

              {chunks.length > 0 && (
                <div className="relative">
                  <Search
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    value={chunkQuery}
                    onChange={(e) => setChunkQuery(e.target.value)}
                    placeholder={t('detail.chunkSearchPlaceholder')}
                    aria-label={t('detail.chunkSearchPlaceholder')}
                    className="h-9 bg-white pl-8.5 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="p-4 space-y-3.5 max-h-[780px] overflow-y-auto bg-slate-50/30">
              {chunks.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  {t('detail.emptyChunks')}
                </p>
              ) : filteredChunks.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  {t('detail.chunkEmptySearch')}
                </p>
              ) : (
                filteredChunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-xl border border-border bg-white p-3.5 shadow-2xs space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded bg-blue-50 border border-blue-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                          <Hash className="size-3" aria-hidden />
                          {t('detail.chunkIndexLabel', {
                            index: chunk.chunkIndex + 1,
                          })}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {t('detail.chunkCharCount', {
                            count: chunk.rawContent.length,
                          })}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                          <Cpu className="size-2.5" aria-hidden />
                          {chunk.embeddingModel}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleCopyChunk(
                              chunk.chunkIndex,
                              chunk.rawContent,
                              chunk.id,
                            )
                          }
                          className="h-6 px-2 text-[11px] gap-1"
                        >
                          {copiedChunkId === chunk.id ? (
                            <Check className="size-3 text-emerald-600" aria-hidden />
                          ) : (
                            <Copy className="size-3" aria-hidden />
                          )}
                          {t('detail.copyChunkBtn')}
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
                        {t('detail.chunkHeaderLabel')}
                      </span>
                      <span className="font-mono break-all">
                        {chunk.headerPrefix}
                      </span>
                    </div>

                    <div className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {chunk.rawContent}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        {/* Confirmations & Quick RAG Test */}
        {toggleConfirmOpen && (
          <ResourceConfirmation
            busy={toggling}
            onClose={() => setToggleConfirmOpen(false)}
            title={t('detail.toggleConfirmTitle')}
            description={
              currentDoc.isActive
                ? t('detail.toggleConfirmDeactivateDesc', {
                    title: currentDoc.title,
                  })
                : t('detail.toggleConfirmActivateDesc', {
                    title: currentDoc.title,
                  })
            }
            footer={
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={toggling}
                  onClick={() => setToggleConfirmOpen(false)}
                >
                  {t('form.cancelBtn')}
                </Button>
                <Button
                  type="button"
                  disabled={toggling}
                  onClick={handleConfirmToggle}
                >
                  {t('detail.toggleConfirmBtn')}
                </Button>
              </>
            }
          >
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-foreground">
              [{currentDoc.documentCode}] {currentDoc.title}
            </div>
          </ResourceConfirmation>
        )}

        <AiKnowledgeDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          document={currentDoc}
          onConfirm={handleConfirmDelete}
        />

        <AiKnowledgeTestDialog
          open={testDialogOpen}
          onOpenChange={setTestDialogOpen}
        />
      </>
    );
  };

  return (
    <SuperAdminLayout activeSection="ai-knowledge" breadcrumbs={breadcrumbs}>
      <div className="admin-page-content admin-ui space-y-6">
        {renderBody()}
      </div>
    </SuperAdminLayout>
  );
}
