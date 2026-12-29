import { useEffect } from "react";

/** Sets the tab title and search description while a page is open, then puts the site-wide ones back. */
export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const before = { title: document.title, description: meta?.content ?? "" };
    document.title = title;
    if (meta) meta.content = description;
    return () => {
      document.title = before.title;
      if (meta) meta.content = before.description;
    };
  }, [title, description]);
}
