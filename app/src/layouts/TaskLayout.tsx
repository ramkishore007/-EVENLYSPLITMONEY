import { Outlet } from 'react-router-dom';
import { TaskHeader } from '../navigation/Headers';
import AppShell from './AppShell';
import { PageProvider, usePageContext } from '../context/PageContext';

function Header() {
  const { meta } = usePageContext();
  return <TaskHeader title={meta.title} sub={meta.sub} badge={meta.badge} />;
}

/** Task flows (Add Expense, Group Detail, Settle, …): contextual back header inside the same shell */
export default function TaskLayout() {
  return (
    <PageProvider>
      <AppShell header={<Header />}>
        <Outlet />
      </AppShell>
    </PageProvider>
  );
}
