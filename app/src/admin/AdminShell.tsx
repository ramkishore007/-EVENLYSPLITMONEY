import { Route, Routes } from 'react-router-dom';
import { AdminAuthProvider, RequireAdmin } from './AdminAuthContext';
import AdminLayout from './AdminLayout';
import AdminLogin from './pages/Login';
import AdminOverview from './pages/Overview';
import AdminUsers from './pages/Users';
import AdminUserDetail from './pages/UserDetail';
import { AdminGroupDetail, AdminGroups } from './pages/Groups';
import AdminTransactions from './pages/Transactions';
import AdminPayouts from './pages/Payouts';
import AdminReports from './pages/Reports';
import { AdminAccountPage, AdminAdmins, AdminAudit } from './pages/Admins';

/** /admin/* – the admin console (own auth, own token, permission-guarded routes) */
export default function AdminShell() {
  return (
    <AdminAuthProvider>
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route element={<RequireAdmin />}>
          <Route element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="users/:id" element={<AdminUserDetail />} />
            <Route path="groups" element={<AdminGroups />} />
            <Route path="groups/:id" element={<AdminGroupDetail />} />
            <Route path="transactions" element={<AdminTransactions />} />
            <Route path="payouts" element={<AdminPayouts />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="audit" element={<AdminAudit />} />
            <Route path="account" element={<AdminAccountPage />} />
            <Route element={<RequireAdmin permission="admins:manage" />}>
              <Route path="admins" element={<AdminAdmins />} />
            </Route>
            <Route path="*" element={<AdminOverview />} />
          </Route>
        </Route>
      </Routes>
    </AdminAuthProvider>
  );
}
