/**
 * The BIP38 operations the app uses, run by the BIP38 worker (or in the page where workers are missing).
 *
 * Every operation takes plain data and returns plain data, so it can cross the worker boundary.
 */

import { BIP38, PassphraseError } from '@hdwallet/bip38';
import type { ConfirmCodeResult, CreateNewEncryptedWIFResult, WIFType } from '@hdwallet/bip38';
import { getCryptocurrency } from '@hdwallet/core/cryptocurrencies';

export interface BIP38Requests {
  encrypt: { wif: string; passphrase: string };
  intermediateCode: { passphrase: string; lot?: number; sequence?: number };
  createNewEncryptedWIF: { intermediateCode: string; wifType: WIFType };
  confirmCode: { passphrase: string; confirmationCode: string };
  decrypt: { encryptedWIF: string; passphrase: string };
}

export interface BIP38Results {
  encrypt: string;
  intermediateCode: string;
  createNewEncryptedWIF: CreateNewEncryptedWIFResult;
  confirmCode: ConfirmCodeResult;
  decrypt: string;
}

export type BIP38Operation = keyof BIP38Requests;

/** An error as plain data, with a fixed name: classes do not cross the worker, and minified class names change. */
export interface BIP38ErrorData {
  name: 'PassphraseError' | 'Error';
  message: string;
}

export function toErrorData(error: unknown): BIP38ErrorData {
  return {
    name: error instanceof PassphraseError ? 'PassphraseError' : 'Error',
    message: (error as Error)?.message ?? String(error)
  };
}

/** Runs one operation for a cryptocurrency and network; onProgress gets 0 to 1 while scrypt runs. */
export async function runOperation<K extends BIP38Operation>(
  operation: K, symbol: string, network: string, request: BIP38Requests[K], onProgress: (progress: number) => void
): Promise<BIP38Results[K]> {
  const bip38 = new BIP38(getCryptocurrency(symbol), network);
  switch (operation) {
    case 'encrypt': {
      const { wif, passphrase } = request as BIP38Requests['encrypt'];
      return await bip38.encrypt(wif, passphrase, { onProgress }) as BIP38Results[K];
    }
    case 'intermediateCode': {
      const { passphrase, lot, sequence } = request as BIP38Requests['intermediateCode'];
      return await BIP38.intermediateCode(passphrase, { lot, sequence, onProgress }) as BIP38Results[K];
    }
    case 'createNewEncryptedWIF': {
      const { intermediateCode, wifType } = request as BIP38Requests['createNewEncryptedWIF'];
      return bip38.createNewEncryptedWIF(intermediateCode, wifType) as BIP38Results[K];
    }
    case 'confirmCode': {
      const { passphrase, confirmationCode } = request as BIP38Requests['confirmCode'];
      return await bip38.confirmCode(passphrase, confirmationCode, { detail: true, onProgress }) as BIP38Results[K];
    }
    case 'decrypt': {
      const { encryptedWIF, passphrase } = request as BIP38Requests['decrypt'];
      return await bip38.decrypt(encryptedWIF, passphrase, { onProgress }) as BIP38Results[K];
    }
  }
  throw new Error(`Unknown BIP38 operation ${operation}`);
}
