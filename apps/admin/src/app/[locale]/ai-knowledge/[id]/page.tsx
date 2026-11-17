import { AdminSessionGuard } from '@/features/admin-auth/components/admin-session-guard';
import { AiKnowledgeDetailWorkspace } from '@/features/ai-knowledge/components/ai-knowledge-detail-workspace';

export const metadata = {
  title: 'Chi tiết Tri thức AI & Đối soát Chunks | VexGo Admin',
};

type AiKnowledgeDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function AiKnowledgeDetailPage({
  params,
}: AiKnowledgeDetailPageProps) {
  const { id: rawId } = await params;
  const documentId = /^\d+$/.test(rawId) ? Number(rawId) : Number.NaN;

  return (
    <AdminSessionGuard>
      <AiKnowledgeDetailWorkspace documentId={documentId} />
    </AdminSessionGuard>
  );
}
