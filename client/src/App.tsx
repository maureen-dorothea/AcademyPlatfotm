import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { EventsListPage } from './pages/EventsListPage';
import { EventDetailPage } from './pages/EventDetailPage';
import { OperatorCheckInPage } from './pages/OperatorCheckInPage';
import { OperatorExitEvalPage } from './pages/OperatorExitEvalPage';
import { EvaluationsTeiPage } from './pages/EvaluationsTeiPage';
import { AtcBulkSapPage } from './pages/AtcBulkSapPage';
import { CertMatrixPage } from './pages/CertMatrixPage';
import { RetrainingPage } from './pages/RetrainingPage';
import { ServiceBondsPage } from './pages/ServiceBondsPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { EmployeeSyncPage } from './pages/EmployeeSyncPage';
import { DelegationsUsersPage } from './pages/DelegationsUsersPage';

function ProtectedShell({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: string[];
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] text-sm text-[#334155]">
        Memuat sesi...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <Layout>
        <div className="rounded-lg border border-[#7A1C24] bg-[#FFFFFF] p-6 text-center">
          <h1 className="text-lg font-semibold text-[#7A1C24]">Akses ditolak</h1>
          <p className="mt-1 text-sm text-[#334155]">
            Peran akun Anda tidak memiliki izin untuk membuka halaman ini.
          </p>
        </div>
      </Layout>
    );
  }

  return <Layout>{children}</Layout>;
}

export default function App() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      {/* Public Accountless Operator Routes (NO LOGIN REQUIRED) */}
      <Route path="/checkin" element={<OperatorCheckInPage />} />
      <Route path="/checkin/:eventId" element={<OperatorCheckInPage />} />
      <Route path="/public/checkin" element={<OperatorCheckInPage />} />
      <Route path="/public/checkin/:eventId" element={<OperatorCheckInPage />} />

      <Route path="/exit-eval" element={<OperatorExitEvalPage />} />
      <Route path="/exit-eval/:eventId" element={<OperatorExitEvalPage />} />
      <Route path="/public/exit-eval" element={<OperatorExitEvalPage />} />
      <Route path="/public/exit-eval/:eventId" element={<OperatorExitEvalPage />} />

      {/* Auth Routes */}
      <Route
        path="/login"
        element={!loading && user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/change-password"
        element={
          loading ? null : !user ? <Navigate to="/login" replace /> : <ChangePasswordPage />
        }
      />

      {/* Authenticated Industrial App Routes */}
      <Route path="/" element={<ProtectedShell><DashboardPage /></ProtectedShell>} />

      <Route path="/ratt" element={<ProtectedShell><EventsListPage /></ProtectedShell>} />
      <Route path="/events" element={<ProtectedShell><EventsListPage /></ProtectedShell>} />
      <Route path="/sessions/:id" element={<ProtectedShell><EventDetailPage /></ProtectedShell>} />
      <Route path="/events/:id" element={<ProtectedShell><EventDetailPage /></ProtectedShell>} />
      <Route path="/events/:id/live" element={<ProtectedShell><EventDetailPage /></ProtectedShell>} />

      <Route path="/evaluations" element={<ProtectedShell><EvaluationsTeiPage /></ProtectedShell>} />
      <Route path="/atc" element={<ProtectedShell><AtcBulkSapPage /></ProtectedShell>} />

      <Route path="/compliance" element={<ProtectedShell><CertMatrixPage /></ProtectedShell>} />
      <Route path="/compliance/certifications" element={<ProtectedShell><CertMatrixPage /></ProtectedShell>} />

      <Route path="/retraining" element={<ProtectedShell><RetrainingPage /></ProtectedShell>} />
      <Route path="/compliance/retraining" element={<ProtectedShell><RetrainingPage /></ProtectedShell>} />

      <Route path="/bonds" element={<ProtectedShell><ServiceBondsPage /></ProtectedShell>} />
      <Route path="/compliance/service-bonds" element={<ProtectedShell><ServiceBondsPage /></ProtectedShell>} />

      <Route path="/approvals" element={<ProtectedShell><ApprovalsPage /></ProtectedShell>} />
      <Route path="/employees" element={<ProtectedShell><EmployeeSyncPage /></ProtectedShell>} />

      <Route
        path="/admin/delegations"
        element={
          <ProtectedShell roles={['superadmin', 'seksi_admin', 'ka_seksi']}>
            <DelegationsUsersPage />
          </ProtectedShell>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
