import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { connectorDefinitions } from '../connectors/registry.js';
import { sourceDefinitions } from '../sources/registry.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export function registerSystem(app: FastifyInstance): void {
  app.get('/system/status', async () => ({
    version,
    connectorCount: connectorDefinitions.length,
    sourceCount: sourceDefinitions.length,
  }));
}
