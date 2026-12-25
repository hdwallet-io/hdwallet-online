/**
 * Runs BIP38 operations in a worker, so the page stays responsive and progress bars move
 * while scrypt runs. The worker starts on first use and is kept for the next operations;
 * where workers are missing, the operation runs in the page instead.
 */

import type { BIP38ErrorData, BIP38Operation, BIP38Requests, BIP38Results } from './bip38.operations';

interface Pending {
  resolve: (result: any) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: number) => void;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();

function fromErrorData(data: BIP38ErrorData): Error {
  const error = new Error(data.message);
  error.name = data.name;
  return error;
}

function getWorker(): Worker | null {
  if (worker || typeof Worker === 'undefined') return worker;
  worker = new Worker(new URL('./bip38.worker', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent): void => {
    const job = pending.get(data.id);
    if (!job) return;
    if ('progress' in data) {
      job.onProgress?.(data.progress);
      return;
    }
    pending.delete(data.id);
    if ('error' in data) {
      job.reject(fromErrorData(data.error));
    } else {
      job.resolve(data.result);
    }
  };
  worker.onerror = (event: ErrorEvent): void => {
    // A worker that fails to load or crashes fails every operation it holds; the next one starts a new worker
    for (const job of pending.values()) job.reject(new Error(event.message || 'BIP38 worker failed'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/**
 * Starts the worker (or loads the in-page code) ahead of time, so BIP38 also works after
 * the internet is turned off. Called once the page has loaded.
 */
export function preloadBIP38(): void {
  if (!getWorker()) void import('./bip38.operations').catch(() => {});
}

/** Runs a BIP38 operation for a cryptocurrency (its symbol) and network. */
export async function runBIP38<K extends BIP38Operation>(
  operation: K, symbol: string, network: string, request: BIP38Requests[K], onProgress?: (progress: number) => void
): Promise<BIP38Results[K]> {
  const target = getWorker();
  if (!target) {
    const { runOperation, toErrorData } = await import('./bip38.operations');
    try {
      return await runOperation(operation, symbol, network, request, onProgress ?? (() => {}));
    } catch (error) {
      throw fromErrorData(toErrorData(error));
    }
  }
  const id = nextId++;
  return new Promise<BIP38Results[K]>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    target.postMessage({ id, operation, symbol, network, request });
  });
}

/** Whether an error from runBIP38 is a wrong passphrase. */
export function isIncorrectPassphrase(error: unknown): boolean {
  return (error as Error)?.name === 'PassphraseError' && (error as Error).message.startsWith('Incorrect passphrase');
}
