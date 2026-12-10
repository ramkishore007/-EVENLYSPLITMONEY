import { createContext, useContext, useEffect, useState } from 'react';

const PageContext = createContext({ meta: {}, setMeta: () => {} });

/** Lets a page set the contextual task header (title / subtitle / badge) like the prototype's taskHeader. */
export function PageProvider({ children }) {
  const [meta, setMeta] = useState({});
  return <PageContext.Provider value={{ meta, setMeta }}>{children}</PageContext.Provider>;
}

export function usePageMeta(title, sub, badge) {
  const { setMeta } = useContext(PageContext);
  useEffect(() => {
    setMeta({ title, sub, badge });
    if (title) document.title = `${title} · EVENLY`;
  }, [title, sub, badge, setMeta]);
}

export const usePageContext = () => useContext(PageContext);
