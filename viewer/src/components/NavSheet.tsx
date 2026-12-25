import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Icon } from './Mark';

type Item = { name: string; icon: string; count: number | null; href: string; on: boolean };

/** The full navigation on a phone, where the bottom bar has room for four entries only. */
export default function NavSheet({ items }: { items: Item[] }) {
  return (
    <Sheet>
      <SheetTrigger className="more"><Icon d="M4 7h16M4 12h16M4 17h16" />More</SheetTrigger>
      <SheetContent side="bottom" className="nav-sheet">
        <SheetHeader>
          <SheetTitle>All records</SheetTitle>
          <SheetDescription className="sr-only">Every kind of record in this project</SheetDescription>
        </SheetHeader>
        <nav aria-label="All records">
          {items.map(n => <a key={n.name} className={n.on ? 'nl on' : 'nl'} href={n.href}><Icon d={n.icon} /><span>{n.name}</span>{n.count !== null && <small>{n.count}</small>}</a>)}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
