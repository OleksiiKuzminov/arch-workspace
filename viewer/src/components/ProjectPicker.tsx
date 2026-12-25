import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

/** Takes the place of the project name when the repository holds more than one project. `page.ts` handles the change. */
export default function ProjectPicker({ projects, home }: { projects: { name: string; home: string }[]; home: string }) {
  return (
    <NativeSelect className="pick" aria-label="Project" data-project={home} defaultValue={home}>
      {projects.map(p => <NativeSelectOption key={p.home} value={p.home}>{p.name}</NativeSelectOption>)}
    </NativeSelect>
  );
}
