import { ebaySource } from './ebay.js';
import { itunesSource } from './itunes.js';
import type { PriceSourceDefinition } from './types.js';

export const sourceDefinitions: PriceSourceDefinition[] = [itunesSource, ebaySource];

export function getSourceDefinition(type: string): PriceSourceDefinition {
  const def = sourceDefinitions.find((d) => d.type === type);
  if (!def) throw new Error(`unknown price source type: ${type}`);
  return def;
}
