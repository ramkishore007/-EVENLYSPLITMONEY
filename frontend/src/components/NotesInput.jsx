import { useMemo, useState } from 'react';
import { noteSuggestions } from '../utils/constants';
import { cx } from '../utils/ui';
import { Input } from './Form';

/**
 * Feature 1 (+ Feature 8): notes field with live suggestions.
 * Suggestions appear while typing and can be tapped; any custom text is still allowed.
 */
export default function NotesInput({ id, value, onChange, category, extra = [], placeholder, invalid, maxLength = 200 }) {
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
              className={cx('min-h-[36px] px-3 py-1.5 rounded-full font-label text-label-sm border', 'bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low')}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
