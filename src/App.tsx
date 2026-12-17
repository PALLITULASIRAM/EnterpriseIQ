import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import AuthScreen from '@/components/AuthScreen';
import { DashboardShell, Loading, type PageKey } from '@/components/DashboardShell';
import UsersPage from '@/components/UsersPage';
import NotificationsPage from '@/components/NotificationsPage';
import OverviewPage from '@/components/OverviewPage';
import ChatPage from '@/components/ChatPage';
import DocumentsPage from '@/components/DocumentsPage';
import TicketsPage from '@/components/TicketsPage';
import AnalyticsPage from '@/components/AnalyticsPage';
import AgentsPage from '@/components/AgentsPage';
import SqlPage from '@/components/SqlPage';
import SettingsPage from '@/components/SettingsPage';

function Shell() {
  const { session, loading } = useAuth();
  const [page, setPage] = useState<PageKey>('overview');
  const [seed, setSeed] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      setSeed((e as CustomEvent).detail as string);
      setPage('assistant');
    };
    window.addEventListener('eiq-ask', handler);
    return () => window.removeEventListener('eiq-ask', handler);
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0b0e17]">
        <Loading label="Loading SynaptIQ AI…" />
      </div>
    );
  }

  if (!session) return <AuthScreen />;

  return (
    <DashboardShell page={page} onNavigate={setPage}>
      {page === 'overview' && <OverviewPage onNavigate={setPage} />}
      {page === 'assistant' && <ChatPage seedQuestion={seed} />}
      {page === 'knowledge' && <DocumentsPage knowledgeMode />}
      {page === 'documents' && <DocumentsPage />}
      {page === 'agents' && <AgentsPage />}
      {page === 'sql' && <SqlPage />}
      {page === 'approvals' && <TicketsPage />}
      {page === 'analytics' && <AnalyticsPage />}
      {page === 'users' && <UsersPage />}
      {page === 'notifications' && <NotificationsPage />}
      {page === 'settings' && <SettingsPage />}
    </DashboardShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
