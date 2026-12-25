import { mark } from '../lib/kinds.mjs';

export function Mark({ status }: { status?: string }) {
  const [name, path] = mark(status);
  return <svg className={'g g-' + name} viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d={path} /></svg>;
}
export function Icon({ d }: { d: string }) {
  return <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}
