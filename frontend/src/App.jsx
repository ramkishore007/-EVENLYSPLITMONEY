import { Route, Routes } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import TaskLayout from './layouts/TaskLayout';
import RequireAuth, { PublicOnly } from './layouts/RequireAuth';
import SignIn from './pages/SignIn';
import CompleteProfile from './pages/CompleteProfile';
import Home from './pages/Home';
import Groups from './pages/Groups';
import Activity from './pages/Activity';
import Balances from './pages/Balances';
import Profile from './pages/Profile';
import AddExpense from './pages/AddExpense';
import ExpenseDetail from './pages/ExpenseDetail';
import CreateGroup from './pages/CreateGroup';
import GroupDetail from './pages/GroupDetail';
import JoinGroup from './pages/JoinGroup';
import Settle from './pages/Settle';
import Reminders from './pages/Reminders';
import SettlementSummary from './pages/SettlementSummary';
import PaymentTracker from './pages/PaymentTracker';
import Help from './pages/Help';
import Rewards from './pages/Rewards';
import Notifications from './pages/Notifications';
import Chats from './pages/Chats';
import ChatRoom from './pages/ChatRoom';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <div className="min-h-screen w-full max-w-md md:max-w-2xl lg:max-w-3xl mx-auto bg-light-surface dark:bg-dark-surface flex flex-col md:border-x md:border-light-outline-variant md:dark:border-dark-outline-variant">
      <Routes>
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
    </div>
  );
}
