import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Toast = (message: string) => void;
const ToastContext = createContext<Toast>(() => undefined);

/** The prototype's bottom toast as a reusable notification: const toast = useToast(); toast('Saved!') */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback<Toast>((m) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2600);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={`${msg ? '' : 'hidden'} fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-8 left-1/2 -translate-x-1/2 z-[60] max-w-xs w-[calc(100%-2rem)] px-4 py-2.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface dark:bg-dark-inverse-surface dark:text-dark-inverse-on-surface shadow-md text-center font-body text-body-sm`}
      >
        {msg}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
