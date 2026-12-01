import { AdminSessionGuard } from '@/features/admin-auth/components/admin-session-guard';
import { AiKnowledgeEditorWorkspace } from '@/features/ai-knowledge/components/ai-knowledge-editor-workspace';

export const metadata = {
  title: 'Thêm quy chế Tri thức AI | VexGo Admin',
};

export default function AiKnowledgeCreatePage() {
  return (
    <AdminSessionGuard>
      <AiKnowledgeEditorWorkspace mode="create" />
    </AdminSessionGuard>
  );
}
