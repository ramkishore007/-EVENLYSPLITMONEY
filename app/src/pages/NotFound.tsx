import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { usePageMeta } from '../context/PageContext';
import { EmptyState } from '../components/StateViews';
import { btnPrimary, cx, pageMain } from '../styles/ui';

export default function NotFound() {
  const navigate = useNavigate();
  usePageMeta('Not found');
  return (
    <main className={pageMain}>
      <EmptyState icon={Compass} title="This page doesn't exist" body="The link may be old or mistyped.">
        <button type="button" onClick={() => navigate('/')} className={cx(btnPrimary, 'px-5 py-2.5 text-label-md')}>Go home</button>
      </EmptyState>
    </main>
  );
}
