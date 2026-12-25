export type Row = { id: string; when: string; text: string; late?: boolean; chips?: string[] };
export type Heading = { id: string; title: string };
export type Rec = {
  id: string; name?: string; kind: string; group: string; kindName: string; title: string; status?: string; statusName: string; owner?: string;
  reviewed?: string; due?: string; late: boolean; when: { text: string; late: boolean }; rel: string; file: string; line?: number; href: string;
  links: string[]; from: string[]; questions: string[]; sources: { id: string; revision?: string }[];
  headings: Heading[]; html: string; summary: string; text: string;
};
export type Finding = { category: string; severity: string; message: string; owner: string; file: string; record: string | null };
export type Project = {
  slug: string; name: string; home: string; today: string; github: string; records: Record<string, Rec>;
  feeds: Record<'recent' | 'due' | 'open' | 'decide', Row[]>; health: Finding[];
};
/** What a list row needs. The home screen sends one per record to the browser. */
export type Brief = Pick<Rec, 'id' | 'title' | 'href' | 'status' | 'statusName' | 'kindName' | 'kind' | 'summary'> & { owner: string; name: string };
export const brief = (r: Rec): Brief => ({
  id: r.id, title: r.title, href: r.href, status: r.status, statusName: r.statusName, kindName: r.kindName, kind: r.kind, summary: r.summary,
  owner: r.owner ?? '', name: r.name ?? (r.kind === 'diagram' ? r.file : r.id)
});
