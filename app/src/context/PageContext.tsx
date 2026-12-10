import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface PageMeta { title?: string; sub?: string; badge?: string }
const PageContext = createContext<{ meta: PageMeta; setMeta: (m: PageMeta) => void }>({ meta: {}, setMeta: () => undefined });

/** Lets a task screen set its contextual header (title / subtitle / badge), like the prototype's taskHeader. */
export function PageProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<PageMeta>({});
  return <PageContext.Provider value={{ meta, setMeta }}>{children}</PageContext.Provider>;
}

export function usePageMeta(title?: string, sub?: string, badge?: string) {
  const { setMeta } = useContext(PageContext);
  useEffect(() => {
    setMeta({ title, sub, badge });
    if (title) document.title = `${title} · EVENLY`;
  }, [title, sub, badge, setMeta]);
}

export const usePageContext = () => useContext(PageContext);
