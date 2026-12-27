import type { Brief, Row } from '../lib/types';
import { Mark } from './Mark';

export function RecordLink({ record }: { record: Brief }) {
  return <a className="lk" href={record.href}><Mark status={record.status} /><span>{record.title}</span></a>;
}

export function Rows({ rows, records, empty }: { rows: Row[]; records: Record<string, Brief>; empty: string }) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <div className="rows">
      {rows.map((row, i) => {
        const r = records[row.id];
        const chips = row.chips?.slice(0, 3) ?? [];
        return (
          <article className="row" key={i}>
            <Mark status={r.status} />
            <a className="t" href={r.href}>{r.title}</a>
            <span className={row.late ? 'w late' : 'w'}>{row.when}</span>
            {row.text && <p>{row.text}</p>}
            <div className="m">{[r.kind === 'question' ? r.name : r.statusName, r.kindName, r.owner].filter(Boolean).map(m => <span key={m}>{m}</span>)}</div>
            {chips.length > 0 && (
              <div className="chips">
                <small>Affects</small>
                {chips.map(id => <RecordLink key={id} record={records[id]} />)}
                {row.chips!.length > chips.length && <small>and {row.chips!.length - chips.length} more</small>}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
