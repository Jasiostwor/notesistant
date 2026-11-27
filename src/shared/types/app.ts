export interface PingRequest {
  message?: string;
}

export type AppPlatform =
  | 'darwin'
  | 'win32'
  | 'linux'
  | (string & {});

export interface RuntimeVersions {
  electron: string;
  node: string;
  chrome: string;
  platform: AppPlatform;
}

export interface PingResponse {
  pong: true;
  echo: string;
  timestamp: string;
  runtime: RuntimeVersions;
}
