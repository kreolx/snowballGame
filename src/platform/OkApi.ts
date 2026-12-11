import defaultBridge from '@vkontakte/vk-bridge';
import type { VKBridge } from '@vkontakte/vk-bridge';
import { VK_APP_ID } from './config';

export const DEFAULT_OK_API_TIMEOUT_MS = 10_000;

export type OkApiMethod = 'VKWebAppGetAuthToken' | 'VKWebAppCallAPIMethod';

export interface OkApiRequestMap {
  VKWebAppGetAuthToken: {
    app_id: number;
    scope: string;
    append_local: true;
  };
  VKWebAppCallAPIMethod: {
    method: string;
    use_local: true;
    params: Record<string, string | number>;
  };
}

export interface OkBridgeClient {
  send: VKBridge['send'];
}

export interface OkApiOptions {
  bridge?: OkBridgeClient;
  timeoutMs?: number;
}

type OkApiOperation = 'auth' | 'call';

type OkApiExtendedSend = <M extends OkApiMethod>(
  method: M,
  props: OkApiRequestMap[M],
) => Promise<unknown>;

const RESERVED_PARAMS = new Set(['access_token', 'v', 'application_secret_key', 'sig']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTimeoutMs(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError('OK API timeoutMs must be a positive finite number');
  }
  return value;
}

function sanitizeParams(
  params: Record<string, string | number> | undefined,
): Record<string, string | number> {
  if (params === undefined) {
    return {};
  }
  if (!isRecord(params)) {
    throw new Error('OK API params must be an object');
  }

  const entries: [string, string | number][] = [];
  for (const [key, value] of Object.entries(params)) {
    if (RESERVED_PARAMS.has(key)) {
      continue;
    }
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('OK API params must contain only string or finite number values');
    }
    entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}

function toOkApiError(operation: OkApiOperation, error: unknown): Error {
  const details: string[] = [];
  if (isRecord(error)) {
    if (typeof error.error_type === 'string' && /^[a-z_]{1,40}$/.test(error.error_type)) {
      details.push(error.error_type);
    }
    if (
      isRecord(error.error_data) &&
      typeof error.error_data.error_code === 'number' &&
      Number.isFinite(error.error_data.error_code)
    ) {
      details.push(`code ${error.error_data.error_code}`);
    }
  }

  const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
  return new Error(`OK API ${operation} failed${suffix}`);
}

export class OkApi {
  private readonly bridge: OkBridgeClient;
  private readonly timeoutMs: number;

  constructor(options: OkApiOptions = {}) {
    this.bridge = options.bridge ?? defaultBridge;
    this.timeoutMs = validateTimeoutMs(options.timeoutMs ?? DEFAULT_OK_API_TIMEOUT_MS);
  }

  async call(
    method: string,
    params?: Record<string, string | number>,
    scope = '',
  ): Promise<unknown> {
    if (typeof method !== 'string' || method.trim().length === 0) {
      throw new Error('OK API method must be a non-empty string');
    }
    if (typeof scope !== 'string') {
      throw new Error('OK API scope must be a string');
    }
    const sanitizedParams = sanitizeParams(params);

    const authData = await this.request('auth', 'VKWebAppGetAuthToken', {
      app_id: Number(VK_APP_ID),
      scope,
      append_local: true,
    });
    if (
      !isRecord(authData) ||
      typeof authData.local_access_token !== 'string' ||
      authData.local_access_token.length === 0
    ) {
      throw new Error('Invalid OK API auth token response');
    }
    const token = authData.local_access_token;

    const callData = await this.request('call', 'VKWebAppCallAPIMethod', {
      method,
      use_local: true,
      params: {
        ...sanitizedParams,
        access_token: token,
      },
    });
    if (!isRecord(callData) || !('response' in callData)) {
      throw new Error('Invalid OK API call response');
    }
    return callData.response;
  }

  private request<M extends OkApiMethod>(
    operation: OkApiOperation,
    method: M,
    props: OkApiRequestMap[M],
  ): Promise<unknown> {
    const timeoutMs = this.timeoutMs;
    // @vkontakte/vk-bridge@3.1.0 types omit append_local, local_access_token and use_local.

    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        reject(new Error(`OK API ${operation} timed out after ${timeoutMs} ms`));
      }, timeoutMs);

      let bridgePromise: Promise<unknown>;
      try {
        bridgePromise = Promise.resolve(
          (this.bridge.send as unknown as OkApiExtendedSend)(method, props),
        );
      } catch (error) {
        settled = true;
        clearTimeout(timer);
        reject(toOkApiError(operation, error));
        return;
      }

      bridgePromise.then(
        (value) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          reject(toOkApiError(operation, error));
        },
      );
    });
  }
}
