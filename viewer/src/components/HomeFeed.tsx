import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { search } from '../lib/search.mjs';
import type { Brief, Project, Row } from '../lib/types';
import { Icon } from './Mark';
import { Rows } from './Rows';

type Feed = keyof Project['feeds'];
const names: Record<Feed, string> = { recent: 'Recent changes', due: 'Reviews due', open: 'Open questions', decide: 'To decide' };
const nothing: Record<Feed, string> = {
  recent: 'No records yet. Add one with npm run new.', due: 'No review is due in the next 14 days.',
  open: 'No open questions.', decide: 'No decision is waiting for its owner.'
};
const isFeed = (x: string | null): x is Feed => x !== null && x in names;

export default function HomeFeed({ records, feeds, index }: { records: Record<string, Brief>; feeds: Project['feeds']; index: string }) {
  const [feed, setFeed] = useState<Feed>('recent');
  const [query, setQuery] = useState('');
  const [text, setText] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // The address keeps the search and the chosen list, so the Back button returns to them.
  useEffect(() => {
    const at = new URLSearchParams(location.search), show = at.get('show');
    setQuery(at.get('q') ?? '');
    if (isFeed(show)) setFeed(show);
    setReady(true);
    if (location.hash === '#find') input.current?.focus();
  }, []);
  useEffect(() => {
    if (!ready) return;
    const at = new URLSearchParams();
    if (query) at.set('q', query);
    if (feed !== 'recent') at.set('show', feed);
    history.replaceState(history.state, '', location.pathname + (at.size ? '?' + at : ''));
  }, [ready, query, feed]);

  const searching = query.trim() !== '';
  useEffect(() => {
    if (!searching || text || failed) return;
    fetch(index).then(r => (r.ok ? r.json() : Promise.reject())).then(setText).catch(() => setFailed(true));
  }, [searching, text, failed, index]);

  const found: Row[] = useMemo(() => (searching ? search(query, Object.values(records), text ?? {}) : []), [query, searching, records, text]);
  const total = Object.keys(records).length;

  return (
    <>
      <div className="home-top">
        <label className="find">
          <Icon d="M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4.5 4.5" />
          <Input
            ref={input} id="find" type="search" autoComplete="off" aria-label="Search records" value={query}
            placeholder={`Search ${total} ${total === 1 ? 'record' : 'records'}`}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') setQuery('');
              if (e.key === 'Enter' && found[0]) location.href = records[found[0].id].href;
            }}
          />
          {searching && (
            <Button variant="ghost" size="icon" className="round" aria-label="Clear search" onClick={() => { setQuery(''); input.current?.focus(); }}>
              <Icon d="M6 6l12 12M18 6L6 18" />
            </Button>
          )}
        </label>
        {!searching && (
          <ToggleGroup type="single" value={feed} onValueChange={v => isFeed(v) && setFeed(v)} aria-label="Show" className="pills">
            {(Object.keys(names) as Feed[]).map(k => (
              <ToggleGroupItem key={k} value={k} className="pill">{names[k]}{k !== 'recent' && <small>{feeds[k].length}</small>}</ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>
      <p className="sr-only" role="status">{searching ? `${found.length} found` : ''}</p>
      {failed && searching && <p className="empty">The text of the records could not be loaded, so only titles, owners and summaries are searched.</p>}
      <Rows
        rows={searching ? found : feeds[feed]} records={records}
        empty={searching ? `Nothing matches “${query.trim()}”. Try a record ID or an owner.` : nothing[feed]}
      />
    </>
  );
}
