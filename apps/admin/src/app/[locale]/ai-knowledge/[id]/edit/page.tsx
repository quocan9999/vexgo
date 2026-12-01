import { AdminSessionGuard } from '@/features/admin-auth/components/admin-session-guard';
import { AiKnowledgeEditorWorkspace } from '@/features/ai-knowledge/components/ai-knowledge-editor-workspace';

export const metadata = {
  title: 'Chỉnh sửa Tri thức AI | VexGo Admin',
};

type AiKnowledgeEditPageProps = {
  params: Promise<{ id: string }>;
};

export default async function AiKnowledgeEditPage({
  params,
}: AiKnowledgeEditPageProps) {
  const { id: rawId } = await params;
  const documentId = /^\d+$/.test(rawId) ? Number(rawId) : Number.NaN;

  return (
    <AdminSessionGuard>
      <AiKnowledgeEditorWorkspace mode="edit" documentId={documentId} />
    </AdminSessionGuard>
  );
}
