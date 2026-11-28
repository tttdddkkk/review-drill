import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { problemSchema, perspectiveSchema } from './lib/schema.mjs';
import { paths } from './lib/paths.mjs';

const problems = defineCollection({
  loader: glob({ pattern: '*.md', base: paths.problems }),
  schema: problemSchema,
});

const perspectives = defineCollection({
  loader: glob({ pattern: '*.md', base: paths.perspectives }),
  schema: perspectiveSchema,
});

export const collections = { problems, perspectives };
