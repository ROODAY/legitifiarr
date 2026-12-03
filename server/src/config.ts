export interface Config {
  configDir: string;
  port: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    configDir: env.LEGITIFIARR_CONFIG_DIR || './config',
    port: Number(env.PORT) || 9393,
  };
}
