import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Groups } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { chipActive, chipIdle } from '../styles/ui';
import type { GroupCard } from '../types/api';

/** Group chips that keep the selection in ?group= (used by Tracker and Settlement Summary) */
export function useSelectedGroup() {
  const [params, setParams] = useSearchParams();
  const groups = useAsync(() => Groups.list(), [], { live: false });
  const selected = params.get('group');
  useEffect(() => {
    if (!selected && groups.data && groups.data.groups[0]) setParams({ group: groups.data.groups[0].id }, { replace: true });
  }, [selected, groups.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return { groups, selected, select: (id: string) => setParams({ group: id }, { replace: true }) };
}

export default function GroupPicker({ groups, selected, onSelect }: { groups?: GroupCard[] | null; selected: string | null; onSelect: (id: string) => void }) {
  if (!groups || groups.length < 2) return null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose group">
      {groups.map((g) => (
        <button key={g.id} type="button" aria-pressed={selected === g.id} onClick={() => onSelect(g.id)} className={`${selected === g.id ? chipActive : chipIdle} whitespace-nowrap`}>
          {g.name}
        </button>
      ))}
    </div>
  );
}
