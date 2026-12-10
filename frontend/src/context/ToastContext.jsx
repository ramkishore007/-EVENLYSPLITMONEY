import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(() => {});

/** The prototype's bottom toast, as a global helper: const toast = useToast(); toast('Saved!') */
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');
  const timer = useRef(null);
  const show = useCallback((m) => {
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
        className={`${msg ? '' : 'hidden'} fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] max-w-xs w-[calc(100%-2rem)] px-4 py-2.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface dark:bg-dark-inverse-surface dark:text-dark-inverse-on-surface shadow-md text-center font-body text-body-sm`}
      >
        {msg}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
