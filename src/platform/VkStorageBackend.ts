import defaultBridge from '@vkontakte/vk-bridge';
import type { RequestProps } from '@vkontakte/vk-bridge';
import type { SaveBackend } from '../game/progression/SaveRepository';

export const VK_SAVE_KEY = 'snowball_save';
export const VK_STORAGE_MAX_VALUE_LENGTH = 2236;
export const DEFAULT_VK_STORAGE_TIMEOUT_MS = 10_000;

export type VkStorageMethod = 'VKWebAppStorageGet' | 'VKWebAppStorageSet';

export interface VkBridgeClient {
  send<M extends VkStorageMethod>(method: M, props: RequestProps<M>): Promise<unknown>;
}

export interface VkStorageBackendOptions {
  bridge?: VkBridgeClient;
  key?: string;
  timeoutMs?: number;
}

type StorageOperation = 'read' | 'write';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTimeoutMs(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError('VK storage timeoutMs must be a positive finite number');
  }
  return value;
}

function toStorageError(operation: StorageOperation, cause: unknown): Error {
  const details: string[] = [];
  if (isRecord(cause)) {
    if (typeof cause.error_type === 'string' && /^[a-z_]{1,40}$/.test(cause.error_type)) {
      details.push(cause.error_type);
    }
    if (
      isRecord(cause.error_data) &&
      typeof cause.error_data.error_code === 'number' &&
      Number.isFinite(cause.error_data.error_code)
    ) {
      details.push(`code ${cause.error_data.error_code}`);
    }
  }

  // VK error descriptions and request params may echo personal data or tokens.
  const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
  return new Error(`VK storage ${operation} failed${suffix}`, { cause });
}

export class VkStorageBackend implements SaveBackend {
  readonly key: string;

  private readonly bridge: VkBridgeClient;
  private _timeoutMs: number;

  constructor(options: VkStorageBackendOptions = {}) {
    this.bridge = options.bridge ?? defaultBridge;
    this.key = options.key ?? VK_SAVE_KEY;
    this._timeoutMs = validateTimeoutMs(options.timeoutMs ?? DEFAULT_VK_STORAGE_TIMEOUT_MS);
  }

  get timeoutMs(): number {
    return this._timeoutMs;
  }

  set timeoutMs(value: number) {
    this._timeoutMs = validateTimeoutMs(value);
  }

  async read(): Promise<string | null> {
    const data = await this.request('read', 'VKWebAppStorageGet', { keys: [this.key] });

    if (!isRecord(data) || !Array.isArray(data.keys)) {
      throw new Error('Invalid VK storage read response');
    }

    for (const entry of data.keys) {
      if (!isRecord(entry) || typeof entry.key !== 'string' || typeof entry.value !== 'string') {
        throw new Error('Invalid VK storage read response');
      }
      if (entry.key === this.key) {
        return entry.value;
      }
    }

    return null;
  }

  async write(serialized: string): Promise<void> {
    if (typeof serialized !== 'string') {
      throw new Error('VK storage value must be a string');
    }
    if (serialized.length > VK_STORAGE_MAX_VALUE_LENGTH) {
      throw new Error(`VK storage value exceeds the ${VK_STORAGE_MAX_VALUE_LENGTH}-character limit`);
    }

    const data = await this.request('write', 'VKWebAppStorageSet', {
      key: this.key,
      value: serialized,
    });

    if (!isRecord(data) || typeof data.result !== 'boolean') {
      throw new Error('Invalid VK storage write response');
    }
    if (!data.result) {
      throw new Error('VK storage write failed');
    }
  }

  private request<M extends VkStorageMethod>(
    operation: StorageOperation,
    method: M,
    props: RequestProps<M>,
  ): Promise<unknown> {
    const timeoutMs = this._timeoutMs;

    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        reject(new Error(`VK storage ${operation} timed out after ${timeoutMs} ms`));
      }, timeoutMs);

      let bridgePromise: Promise<unknown>;
      try {
        bridgePromise = Promise.resolve(this.bridge.send(method, props));
      } catch (error) {
        settled = true;
        clearTimeout(timer);
        reject(toStorageError(operation, error));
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
          reject(toStorageError(operation, error));
        },
      );
    });
  }
}
