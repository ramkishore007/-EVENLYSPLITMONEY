import { useMemo, useState } from 'react';
import { noteSuggestions } from '../utils/constants';
import { Input } from './Form';

interface Props { id: string; value: string; onChange: (v: string) => void; category?: string; extra?: string[]; placeholder?: string; invalid?: boolean; maxLength?: number }

/** Notes field with live suggestions (Food → Lunch, Dinner…). Custom text is always allowed. */
export default function NotesInput({ id, value, onChange, category, extra = [], placeholder, invalid, maxLength = 200 }: Props) {
  const [focused, setFocused] = useState(false);
  const list = useMemo(() => noteSuggestions(value, category, extra), [value, category, extra]);
  const listId = `${id}-suggestions`;
  return (
    <div className="flex flex-col gap-2">
      <Input
        id={id}
        type="text"
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="done"
        invalid={invalid}
        aria-describedby={list.length ? listId : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onChange={(e) => onChange(e.target.value)}
      />
      {(focused || value) && list.length > 0 && (
        <div id={listId} className="flex flex-wrap gap-1.5" aria-label="Suggested notes">
          {list.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(s)}
              className="min-h-[36px] px-3 py-1.5 rounded-full font-label text-label-sm border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
