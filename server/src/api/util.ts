import type { z } from 'zod';

export const MASK = '********';

export class BadRequest extends Error {
  readonly statusCode = 400;
}

export class NotFound extends Error {
  readonly statusCode = 404;
  constructor() {
    super('not found');
  }
}

/** Parses with zod; on failure throws a 400 carrying the first issue, prefixed by its path. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  const path = issue.path.join('.');
  throw new BadRequest(path ? `${path}: ${issue.message}` : issue.message);
}

export function idParam(params: unknown): number {
  const id = Number((params as { id?: string }).id);
  if (!Number.isInteger(id)) throw new NotFound();
  return id;
}
