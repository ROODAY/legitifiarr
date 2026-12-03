import { radarrConnector } from './radarr.js';
import { sonarrConnector } from './sonarr.js';
import type { ConnectorDefinition } from './types.js';

export const connectorDefinitions: ConnectorDefinition[] = [sonarrConnector, radarrConnector];

export function getConnectorDefinition(type: string): ConnectorDefinition {
  const def = connectorDefinitions.find((d) => d.type === type);
  if (!def) throw new Error(`unknown connector type: ${type}`);
  return def;
}
