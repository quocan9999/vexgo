'use client';

import { useState } from 'react';
import { Plus, Bot, Sliders } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import {
  ResourceCreateAction,
  ResourcePagination,
  ResourceRefreshAction,
  ResourceState,
  ResourceTableSkeleton,
} from '@/components/admin/resource-ui';
import {
  FilterToolbar,
  SearchInput,
  SelectFilter,
} from '@/components/data-filters/resource-filters';
import { Button } from '@/components/ui/action-button';
import { Card } from '@/components/ui/card';
import { useAdminSession } from '@/features/admin-auth/hooks/use-admin-session';
import { getAdminAccessScope } from '@/features/admin-auth/services/admin-scope';
import { SuperAdminLayout } from '@/features/super-admin-layout/components/super-admin-layout';
import { useAiKnowledge } from '../hooks/use-ai-knowledge';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  type AiKnowledgeDocumentItem,
  type AiKnowledgeScope,
} from '../types/ai-knowledge';
import { AiKnowledgeDeleteDialog } from './ai-knowledge-delete-dialog';
import { AiKnowledgeDetailDialog } from './ai-knowledge-detail-dialog';
import { AiKnowledgeFormDialog } from './ai-knowledge-form-dialog';
import { AiKnowledgeTable } from './ai-knowledge-table';
import { AiKnowledgeTestDialog } from './ai-knowledge-test-dialog';
import { AiSettingsDialog } from './ai-settings-dialog';

export function AiKnowledgeManagement() {
  const t = useTranslations('aiKnowledge');
  const authState = useAdminSession();
  const isTenantScope =
    authState.status === 'authenticated' &&
    getAdminAccessScope(authState.session) === 'tenant';

  const {
    documents,
    meta,
    loading,
    error,
    searchInput,
    setSearchInput,
    category,
    setCategory,
    scope,
    setScope,
    isActive,
    setIsActive,
    setPage,
    refresh,
    handleToggleStatus,
    handleDelete,
    handleCreate,
    handleUpdate,
  } = useAiKnowledge({ isTenantScope });

  const [formOpen, setFormOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<AiKnowledgeDocumentItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleOpenCreate = () => {
    setSelectedDoc(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (doc: AiKnowledgeDocumentItem) => {
    setSelectedDoc(doc);
    setFormOpen(true);
  };

  const handleOpenDetail = (doc: AiKnowledgeDocumentItem) => {
    setSelectedDoc(doc);
    setDetailOpen(true);
  };

  const handleOpenDelete = (doc: AiKnowledgeDocumentItem) => {
    setSelectedDoc(doc);
    setDeleteOpen(true);
  };

  const categoryFilterOptions = [
    { value: '', label: t('management.allCategories') },
    ...KNOWLEDGE_CATEGORY_OPTIONS.map((opt) => ({
      value: opt.value,
      label: t(`categories.${opt.value}`),
    })),
  ];

  const tenantScopeFilterOptions = [
    { value: '', label: t('management.allScopes') },
    { value: 'GLOBAL', label: t('scopes.GLOBAL') },
    { value: 'TENANT', label: t('scopes.TENANT') },
  ];

  const statusFilterOptions = [
    { value: '', label: t('management.allStatuses') },
    { value: 'true', label: t('management.statusActive') },
    { value: 'false', label: t('management.statusInactive') },
  ];

  return (
    <SuperAdminLayout
      activeSection="ai-knowledge"
      breadcrumbs={[{ label: t('management.breadcrumb') }]}
    >
      <div className="flex flex-col gap-5 p-4 sm:p-6 max-w-7xl mx-auto w-full">
        {/* Header trang */}
        <AdminPageHeader
          title={t('management.pageTitle')}
          titleId="ai-knowledge-page-title"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {!isTenantScope && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs font-semibold h-9"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Sliders className="size-4 text-primary" />
                  {t('management.settingsBtn')}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs font-semibold h-9"
                onClick={() => setTestDialogOpen(true)}
              >
                <Bot className="size-4 text-primary" />
                {t('management.testRagBtn')}
              </Button>
              <ResourceRefreshAction loading={loading} onClick={refresh} />
              <ResourceCreateAction
                label={t('management.createBtn')}
                onClick={handleOpenCreate}
              />
            </div>
          }
        />

        {/* Thanh công cụ Tìm kiếm & Bộ lọc */}
        <Card className="p-4 border-border/80 shadow-xs">
          <FilterToolbar>
            <SearchInput
              label={t('management.searchLabel')}
              value={searchInput}
              onChange={setSearchInput}
              placeholder={t('management.searchPlaceholder')}
              className="max-w-xs"
            />
            <SelectFilter
              label={t('management.categoryFilterLabel')}
              value={category}
              onChange={setCategory}
              options={categoryFilterOptions}
            />
            {isTenantScope && (
              <SelectFilter
                label={t('management.scopeFilterLabel')}
                value={scope}
                onChange={(val) => setScope(val as AiKnowledgeScope | '')}
                options={tenantScopeFilterOptions}
              />
            )}
            <SelectFilter
              label={t('management.statusFilterLabel')}
              value={isActive}
              onChange={(val) => setIsActive(val as '' | 'true' | 'false')}
              options={statusFilterOptions}
            />
          </FilterToolbar>
        </Card>

        {/* Bảng dữ liệu và các trạng thái */}
        {loading ? (
          <ResourceTableSkeleton resourceLabel={t('management.loadingResource')} />
        ) : error ? (
          <ResourceState error>
            <p className="font-semibold text-rose-700">{t('management.errorTitle')}</p>
            <p className="text-xs text-muted-foreground">{error}</p>
            <div className="pt-2">
              <Button variant="outline" size="sm" onClick={refresh}>
                {t('management.retryBtn')}
              </Button>
            </div>
          </ResourceState>
        ) : documents.length === 0 ? (
          <ResourceState>
            <p className="font-semibold text-foreground">
              {t('management.emptyTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
              {searchInput || category || scope || isActive
                ? t('management.emptyFilteredDesc')
                : t('management.emptyInitialDesc')}
            </p>
            <div className="pt-2">
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus className="size-4 mr-1.5" />
                {t('management.addFirstBtn')}
              </Button>
            </div>
          </ResourceState>
        ) : (
          <div className="flex flex-col gap-4">
            <AiKnowledgeTable
              documents={documents}
              onViewDetail={handleOpenDetail}
              onEdit={handleOpenEdit}
              onToggleStatus={handleToggleStatus}
              onDelete={handleOpenDelete}
              isTenantScope={isTenantScope}
            />

            {/* Phân trang */}
            <ResourcePagination
              currentPage={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
              totalItems={meta.totalItems}
              pageSize={meta.pageSize}
              summaryLabel={t('management.paginationSummary')}
              disabled={loading}
            />
          </div>
        )}

        {/* Dialog thêm / sửa quy chế */}
        <AiKnowledgeFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          document={selectedDoc}
          onSubmitCreate={handleCreate}
          onSubmitUpdate={handleUpdate}
          isTenantScope={isTenantScope}
        />

        {/* Drawer xem chi tiết & đối soát Chunks */}
        <AiKnowledgeDetailDialog
          open={detailOpen}
          onOpenChange={setDetailOpen}
          document={selectedDoc}
        />

        {/* Dialog xác nhận xóa */}
        <AiKnowledgeDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          document={selectedDoc}
          onConfirm={handleDelete}
        />

        {/* Drawer kiểm thử trợ lý AI (RAG Debug) */}
        <AiKnowledgeTestDialog
          open={testDialogOpen}
          onOpenChange={setTestDialogOpen}
        />

        {/* Dialog Cấu hình hệ thống AI (Super Admin only) */}
        {!isTenantScope && (
          <AiSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
          />
        )}
      </div>
    </SuperAdminLayout>
  );
}
