import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';
import type { Project } from '../lib/types';

// Full text for the search box. It is loaded only once somebody starts to search.
export const getStaticPaths = (async () => (await getCollection('projects')).map(({ data }) => {
  const project = data as Project;
  return { params: { home: project.slug.replace(/\/$/, '') || undefined }, props: { text: Object.fromEntries(Object.values(project.records).map(r => [r.id, r.text])) } };
})) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => Response.json(props.text);
