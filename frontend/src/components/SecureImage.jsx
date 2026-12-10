import { useEffect, useState } from 'react';
import { Expenses } from '../services/api';

/** Private receipts are fetched with the user's token (never public URLs) and shown via an object URL. */
export default function SecureImage({ expenseId, attachment, className, alt }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u = null;
    let alive = true;
    Expenses.attachment(expenseId, attachment.id)
      .then((blob) => {
        u = URL.createObjectURL(blob);
        if (alive) setUrl(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [expenseId, attachment.id]);
  if (!url) return <div className={`${className} animate-pulse bg-light-surface-container dark:bg-dark-surface-container`} />;
  return <img src={url} alt={alt || attachment.originalName} className={className} />;
}
