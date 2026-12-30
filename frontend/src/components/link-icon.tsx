import { Codepen, Dribbble, Facebook, Figma, Github, Gitlab, Globe, Instagram, Linkedin, Send, Youtube, type LucideIcon } from "lucide-react";

/** Marks that lucide doesn't have, drawn by the sites themselves. */
const mark = (d: string) =>
  function Mark({ className }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d={d} />
      </svg>
    );
  };
const X = mark("M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z");
const Medium = mark(
  "M13.54 12a6.8 6.8 0 0 1-6.77 6.82A6.8 6.8 0 0 1 0 12a6.8 6.8 0 0 1 6.77-6.82A6.8 6.8 0 0 1 13.54 12ZM20.96 12c0 3.54-1.51 6.42-3.38 6.42S14.19 15.54 14.19 12s1.52-6.42 3.39-6.42 3.38 2.88 3.38 6.42ZM24 12c0 3.17-.53 5.75-1.19 5.75s-1.19-2.58-1.19-5.75.53-5.75 1.19-5.75S24 8.83 24 12Z"
);
const StackOverflow = mark(
  "M15.725 0l-1.72 1.277 6.39 8.588 1.716-1.277L15.725 0zm-3.94 3.418l-1.369 1.644 8.225 6.85 1.369-1.644-8.225-6.85zm-3.15 4.465l-.905 1.94 9.702 4.517.904-1.94-9.701-4.517zm-1.85 4.86l-.44 2.093 10.473 2.201.44-2.092-10.473-2.203zM1.89 15.47V24h19.19v-8.53h-2.133v6.397H4.021v-6.396H1.89zm4.265 2.133v2.13h10.66v-2.13H6.154Z"
);
const Behance = mark(
  "M16.969 16.927a2.561 2.561 0 0 0 1.901.677 2.501 2.501 0 0 0 1.531-.475c.362-.235.636-.584.779-.99h2.585a5.091 5.091 0 0 1-1.9 2.896 5.292 5.292 0 0 1-3.091.88 5.839 5.839 0 0 1-2.284-.433 4.871 4.871 0 0 1-1.723-1.211 5.657 5.657 0 0 1-1.08-1.874 7.057 7.057 0 0 1-.383-2.393c-.005-.8.129-1.595.396-2.349a5.313 5.313 0 0 1 5.088-3.604 4.87 4.87 0 0 1 2.376.563c.661.362 1.231.87 1.668 1.485a6.2 6.2 0 0 1 .943 2.133c.194.821.263 1.666.205 2.508h-7.699c-.063.79.184 1.574.688 2.187ZM6.947 4.084a8.065 8.065 0 0 1 1.928.198 4.29 4.29 0 0 1 1.49.638c.418.303.748.711.958 1.182.241.579.357 1.203.341 1.83a3.506 3.506 0 0 1-.506 1.961 3.726 3.726 0 0 1-1.503 1.287 3.588 3.588 0 0 1 2.027 1.437c.464.747.697 1.615.67 2.494a4.593 4.593 0 0 1-.423 2.032 3.945 3.945 0 0 1-1.163 1.413 5.114 5.114 0 0 1-1.683.807 7.135 7.135 0 0 1-1.928.259H0V4.084h6.947Zm-.235 12.9c.308.004.616-.029.916-.099a2.18 2.18 0 0 0 .766-.332c.228-.158.411-.371.534-.619.142-.317.208-.663.191-1.009a2.08 2.08 0 0 0-.642-1.715 2.618 2.618 0 0 0-1.696-.505h-3.54v4.279h3.471Zm13.635-5.967a2.13 2.13 0 0 0-1.654-.619 2.336 2.336 0 0 0-1.163.259 2.474 2.474 0 0 0-.738.62 2.359 2.359 0 0 0-.396.792c-.074.239-.12.485-.137.734h4.769a3.239 3.239 0 0 0-.679-1.785l-.002-.001Zm-13.813-.648a2.254 2.254 0 0 0 1.423-.433c.399-.355.607-.88.56-1.413a1.916 1.916 0 0 0-.178-.891 1.298 1.298 0 0 0-.495-.533 1.851 1.851 0 0 0-.711-.274 3.966 3.966 0 0 0-.835-.073H3.241v3.631h3.293v-.014ZM21.62 5.122h-5.976v1.527h5.976V5.122Z"
);

type Icon = LucideIcon | ReturnType<typeof mark>;
/** Each site, and what the address of a person's page looks like there. The server has the same
 *  list in backend/app/core/social.py; a test there fails when they differ. */
const SITES: Record<string, [name: string, icon: Icon, page: RegExp]> = {
  "linkedin.com": ["LinkedIn", Linkedin, /^((in|pub)\/.+)$/i],
  "github.com": ["GitHub", Github, /^([^/]+)$/i],
  "gitlab.com": ["GitLab", Gitlab, /^([^/]+)$/i],
  "x.com": ["X", X, /^([^/]+)$/i],
  "twitter.com": ["X", X, /^([^/]+)$/i],
  "facebook.com": ["Facebook", Facebook, /^([^/]+)$/i],
  "fb.com": ["Facebook", Facebook, /^([^/]+)$/i],
  "instagram.com": ["Instagram", Instagram, /^([^/]+)$/i],
  "youtube.com": ["YouTube", Youtube, /^(@[^/]+|(channel|c|user)\/[^/]+)$/i],
  "behance.net": ["Behance", Behance, /^([^/]+)$/i],
  "dribbble.com": ["Dribbble", Dribbble, /^([^/]+)$/i],
  "figma.com": ["Figma", Figma, /^(@[^/]+)$/i],
  "codepen.io": ["CodePen", Codepen, /^([^/]+)$/i],
  "medium.com": ["Medium", Medium, /^([^/]+)$/i],
  "stackoverflow.com": ["Stack Overflow", StackOverflow, /^(users\/\d+(\/[^/]+)?)$/i],
  "t.me": ["Telegram", Send, /^([^/]+)$/i],
};

function parts(link: string) {
  try {
    const { hostname, pathname } = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`);
    const host = hostname.split(".");
    return { before: host.slice(0, -2).join("."), site: host.slice(-2).join("."), path: pathname.replace(/^\/+|\/+$/g, "") };
  } catch {
    return { before: "", site: "", path: "" }; // still being typed
  }
}

/** The site a link leads to, by its real address: "github.com.example.net" isn't GitHub. */
export function siteOf(link: string): { name: string; Icon: Icon } {
  const found = SITES[parts(link).site];
  return found ? { name: found[0], Icon: found[1] } : { name: "", Icon: Globe };
}

/** Someone's page on a social site. A repository, a post or a video there isn't. */
export function isSocial(link: string): boolean {
  const { before, site, path } = parts(link);
  if (site === "medium.com" && before && before !== "www") return !path;
  return !!SITES[site]?.[2].test(path) && /^(www|m|mobile|[a-z]{2})?$/.test(before);
}
/** A repository or a snippet, which belongs under projects. */
export const isCode = (link: string) => /^(github|gitlab)\.com$/.test(parts(link).site) && !isSocial(link);

export function LinkIcon({ link, className = "h-4 w-4 shrink-0" }: { link: string; className?: string }) {
  const { Icon } = siteOf(link);
  return <Icon className={className} aria-hidden />;
}
