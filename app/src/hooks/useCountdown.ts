import { useCallback, useEffect, useState } from 'react';

/** Seconds countdown used by the OTP "Resend in 30s" button. */
export function useCountdown(): [number, (s: number) => void] {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const start = useCallback((s: number) => setLeft(s), []);
  return [left, start];
}
