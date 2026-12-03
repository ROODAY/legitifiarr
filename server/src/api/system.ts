import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { connectorDefinitions } from '../connectors/registry.js';
import { sourceDefinitions } from '../sources/registry.js';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
/** Release images get the git tag's version at build time; local builds fall back to package.json. */
export const version = process.env.LEGITIFIARR_VERSION || pkg.version;

export function registerSystem(app: FastifyInstance): void {
  app.get('/system/status', async () => ({
    version,
    connectorCount: connectorDefinitions.length,
    sourceCount: sourceDefinitions.length,
  }));
}
