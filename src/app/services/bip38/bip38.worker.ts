/// <reference lib="webworker" />

/**
 * Runs BIP38 off the page's thread. scrypt takes seconds on a phone, and the "async" scrypt of
 * @noble/hashes only yields to other promises, never to the browser, so in the page it would
 * freeze the screen and its progress bar until it finished.
 */

import { BIP38Operation, BIP38Requests, runOperation, toErrorData } from './bip38.operations';

interface WorkerRequest {
  id: number;
  operation: BIP38Operation;
  symbol: string;
  network: string;
  request: BIP38Requests[BIP38Operation];
}

addEventListener('message', async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id, operation, symbol, network, request } = data;
  let last = -1;
  const onProgress = (progress: number): void => {
    // One message per percent is plenty for a progress bar
    const percent = Math.floor(progress * 100);
    if (percent === last) return;
    last = percent;
    postMessage({ id, progress });
  };
  try {
    const result = await runOperation(operation, symbol, network, request as never, onProgress);
    postMessage({ id, result });
  } catch (error) {
    postMessage({ id, error: toErrorData(error) });
  }
});
