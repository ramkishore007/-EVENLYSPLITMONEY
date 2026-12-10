import { Outlet } from 'react-router-dom';
import { TaskHeader } from '../components/Header';
import BottomNav from '../components/BottomNav';
import { PageProvider, usePageContext } from '../context/PageContext';

function Header() {
  const { meta } = usePageContext();
  return <TaskHeader title={meta.title} sub={meta.sub} badge={meta.badge} />;
}

/** Task flows (Add Expense, Group Detail, Settle, …): contextual back header + bottom nav */
export default function TaskLayout() {
  return (
    <PageProvider>
      <Header />
      <Outlet />
      <BottomNav />
    </PageProvider>
  );
}
