import type { Calls, NewAccessKey, Session } from "./calls.js";
export * from "./calls.js";

export class NoglobeError extends Error {
  status: number;
  /** Stable code such as "AccessDenied". */
  code: string;
}

export type SecondFactor = { secret: string } | { code: string } | { recovery_code: string };

export interface Noglobe extends Calls {}
export class Noglobe {
  constructor(address: string);
  login(user: string, password: string, mfa?: SecondFactor): Promise<Session>;
  logout(): Promise<void>;
  request(method: string, path: string, options?: { query?: Record<string, unknown>; body?: unknown; data?: Exclude<BodyInit, ReadableStream>; raw?: boolean }): Promise<any>;
  s3Options(key: Pick<NewAccessKey, "access_key_id" | "secret_key">, region?: string): {
    endpoint: string;
    region: string;
    forcePathStyle: true;
    credentials: { accessKeyId: string; secretAccessKey: string };
  };
}

export function totp(secret: string, at?: number): Promise<string>;
