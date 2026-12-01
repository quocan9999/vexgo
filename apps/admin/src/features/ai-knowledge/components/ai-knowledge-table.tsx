'use client';

import Link from 'next/link';
import {
  Eye,
  FileText,
  Globe2,
  Pencil,
  Power,
  Store,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ResourceStatusBadge } from '@/components/admin/resource-ui';
import { Button } from '@/components/ui/action-button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  type AiKnowledgeDocumentItem,
} from '../types/ai-knowledge';

interface AiKnowledgeTableProps {
  documents: AiKnowledgeDocumentItem[];
  onToggleStatus: (doc: AiKnowledgeDocumentItem) => void;
  onDelete: (doc: AiKnowledgeDocumentItem) => void;
  isTenantScope?: boolean;
}

export function AiKnowledgeTable({
  documents,
  onToggleStatus,
  onDelete,
  isTenantScope = false,
}: AiKnowledgeTableProps) {
  const t = useTranslations('aiKnowledge');

  return (
    <div className="overflow-x-auto rounded-[var(--admin-radius-card)] border border-border bg-card shadow-xs">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className="w-[340px] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colDoc')}
            </TableHead>
            <TableHead className="w-[180px] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colCategory')}
            </TableHead>
            <TableHead className="w-[180px] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colScope')}
            </TableHead>
            <TableHead className="w-[110px] text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colChunks')}
            </TableHead>
            <TableHead className="w-[130px] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colStatus')}
            </TableHead>
            <TableHead className="w-[160px] text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('table.colActions')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {documents.map((doc) => {
            const categoryLabel = KNOWLEDGE_CATEGORY_OPTIONS.some(
              (opt) => opt.value === doc.category,
            )
              ? t(`categories.${doc.category}`)
              : doc.category;
            const chunkCount = doc._count?.chunks ?? 0;

            return (
              <TableRow
                key={doc.id}
                className="transition-colors hover:bg-muted/30"
              >
                {/* 1. Mã & Tiêu đề */}
                <TableCell className="align-top py-3.5 max-w-[340px]">
                  <Link
                    href={`/ai-knowledge/${doc.id}`}
                    className="group flex flex-col gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-primary">
                      <FileText className="size-3.5 text-primary/70 shrink-0" />
                      <span className="[overflow-wrap:anywhere]">{doc.documentCode}</span>
                    </div>
                    <span className="font-semibold text-foreground text-sm leading-snug group-hover:text-primary transition-colors [overflow-wrap:anywhere]">
                      {doc.title}
                    </span>
                    <span
                      className="text-xs text-muted-foreground line-clamp-1 [overflow-wrap:anywhere]"
                      title={doc.hierarchyPath}
                    >
                      {doc.hierarchyPath}
                    </span>
                  </Link>
                </TableCell>

                {/* 2. Danh mục */}
                <TableCell className="align-top py-3.5">
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {categoryLabel}
                  </span>
                </TableCell>

                {/* 3. Phạm vi */}
                <TableCell className="align-top py-3.5">
                  {doc.scope === 'GLOBAL' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                      <Globe2 className="size-3 text-blue-600" />
                      {t('scopes.GLOBAL')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      <Store className="size-3 text-amber-600" />
                      {doc.nhaXe?.tenNhaXe || t('scopes.TENANT')}
                    </span>
                  )}
                </TableCell>

                {/* 4. Số chunks */}
                <TableCell className="align-top py-3.5 text-center">
                  <span className="inline-flex items-center justify-center rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                    {t('table.chunksUnit', { count: chunkCount })}
                  </span>
                </TableCell>

                {/* 5. Trạng thái */}
                <TableCell className="align-top py-3.5">
                  <ResourceStatusBadge tone={doc.isActive ? 'active' : 'muted'}>
                    {doc.isActive ? t('management.statusActive') : t('management.statusInactive')}
                  </ResourceStatusBadge>
                </TableCell>

                {/* 6. Thao tác */}
                <TableCell className="align-top py-3.5 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      nativeButton={false}
                      render={<Link href={`/ai-knowledge/${doc.id}`} />}
                      variant="ghost"
                      size="icon-sm"
                      title={t('table.viewTitle')}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Eye className="size-4" />
                      <span className="sr-only">{t('table.viewSr')}</span>
                    </Button>

                    {isTenantScope && doc.scope === 'GLOBAL' ? (
                      <span
                        className="text-[11px] font-medium text-muted-foreground px-2 py-0.5 rounded bg-muted/60 cursor-default"
                        title={t('table.readOnlyTitle')}
                      >
                        {t('table.readOnlyBadge')}
                      </span>
                    ) : (
                      <>
                        <Button
                          nativeButton={false}
                          render={<Link href={`/ai-knowledge/${doc.id}/edit`} />}
                          variant="ghost"
                          size="icon-sm"
                          title={t('table.editTitle')}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="size-4" />
                          <span className="sr-only">{t('table.editSr')}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title={doc.isActive ? t('table.deactivateTitle') : t('table.activateTitle')}
                          onClick={() => onToggleStatus(doc)}
                          className={
                            doc.isActive
                              ? 'text-emerald-600 hover:text-amber-600'
                              : 'text-muted-foreground hover:text-emerald-600'
                          }
                        >
                          <Power className="size-4" />
                          <span className="sr-only">{t('table.toggleSr')}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title={t('table.deleteTitle')}
                          onClick={() => onDelete(doc)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                          <span className="sr-only">{t('table.deleteSr')}</span>
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
