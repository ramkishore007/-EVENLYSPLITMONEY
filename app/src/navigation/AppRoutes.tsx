import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import TaskLayout from '../layouts/TaskLayout';
import RequireAuth, { PublicOnly } from '../layouts/RequireAuth';
import { PageLoader } from '../components/StateViews';
import { useNativeNavigation } from './useNativeNavigation';
// Main tabs load eagerly (instant tab switches); task screens are code-split.
import SignIn from '../pages/SignIn';
import Home from '../pages/Home';
import Groups from '../pages/Groups';
import Activity from '../pages/Activity';
import Balances from '../pages/Balances';
import Profile from '../pages/Profile';

const CompleteProfile = lazy(() => import('../pages/CompleteProfile'));
const AddExpense = lazy(() => import('../pages/AddExpense'));
const ExpenseDetail = lazy(() => import('../pages/ExpenseDetail'));
const CreateGroup = lazy(() => import('../pages/CreateGroup'));
const GroupDetail = lazy(() => import('../pages/GroupDetail'));
const JoinGroup = lazy(() => import('../pages/JoinGroup'));
const Settle = lazy(() => import('../pages/Settle'));
const Reminders = lazy(() => import('../pages/Reminders'));
const SettlementSummary = lazy(() => import('../pages/SettlementSummary'));
const PaymentTracker = lazy(() => import('../pages/PaymentTracker'));
const Help = lazy(() => import('../pages/Help'));
const Rewards = lazy(() => import('../pages/Rewards'));
const Notifications = lazy(() => import('../pages/Notifications'));
const Chats = lazy(() => import('../pages/Chats'));
const ChatRoom = lazy(() => import('../pages/ChatRoom'));
const NotFound = lazy(() => import('../pages/NotFound'));
// Admin console – a separate bundle, never loaded by normal users
const AdminShell = lazy(() => import('../admin/AdminShell'));

/**
 * Route map (prototype view → route):
 *   13 Sign in → /sign-in · 1 Home → / · 2 Groups → /groups · 3 Activity → /activity · 4 Balances → /balances
 *   5 Profile → /profile · 6 Add Expense → /expenses/new · 7 Create Group → /groups/new · 8 Group Detail → /groups/:id
 *   9 Payment Gateway → /settle · 10 Reminders → /reminders · 11 Settlement Summary → /settlement-summary · 12 Help → /help
 */
export default function AppRoutes() {
  useNativeNavigation();
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/admin/*" element={<AdminShell />} />
        <Route path="/sign-in" element={<PublicOnly><SignIn /></PublicOnly>} />
        <Route element={<RequireAuth />}>
          <Route path="/complete-profile" element={<CompleteProfile />} />
          <Route element={<MainLayout />}>
            <Route index element={<Home />} />
            <Route path="groups" element={<Groups />} />
            <Route path="activity" element={<Activity />} />
            <Route path="balances" element={<Balances />} />
            <Route path="profile" element={<Profile />} />
          </Route>
          <Route element={<TaskLayout />}>
            <Route path="expenses/new" element={<AddExpense />} />
            <Route path="expenses/:id" element={<ExpenseDetail />} />
            <Route path="expenses/:id/edit" element={<AddExpense />} />
            <Route path="groups/new" element={<CreateGroup />} />
            <Route path="groups/:id" element={<GroupDetail />} />
            <Route path="join/:code" element={<JoinGroup />} />
            <Route path="settle" element={<Settle />} />
            <Route path="reminders" element={<Reminders />} />
            <Route path="settlement-summary" element={<SettlementSummary />} />
            <Route path="tracker" element={<PaymentTracker />} />
            <Route path="help" element={<Help />} />
            <Route path="rewards" element={<Rewards />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="chats" element={<Chats />} />
            <Route path="chats/:id" element={<ChatRoom />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
