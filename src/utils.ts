import { DictionaryInterface } from './interfaces';

export function toLowerCase(data: string | boolean | number, searchValue?: RegExp, replaceValue?: string): string {
  return searchValue && replaceValue ? data.toString().toLowerCase().replace(searchValue, replaceValue) : data.toString().toLowerCase();
}

export function toUpperCase(data: string | boolean | number, searchValue?: RegExp, replaceValue?: string): string {
  return searchValue && replaceValue ? data.toString().toUpperCase().replace(searchValue, replaceValue) : data.toString().toUpperCase();
}

export function toTitleCase(data: string, searchValue?: RegExp, replaceValue?: string): string {
  for (let titleCase of [
    'Standard-2FA', 'Segwit-2FA',
    'ALL', 'Kholaw-Ed25519', 'SLIP10-Ed25519', 'SLIP10-Ed25519-Blake2b', 'SLIP10-Ed25519-Monero', 'SLIP10-Nist256p1', 'SLIP10-Secp256k1',
    'BIP39', 'BIP38', 'BIP32', 'BIP44', 'BIP49', 'BIP84', 'BIP86', 'BIP141', 'CIP1852', 'HDW',
    'XPrivate-Key', 'XPublic-Key',
    'P2PKH', 'P2SH', 'P2TR', 'P2WPKH', 'P2WSH', 'P2WPKH-In-P2SH', 'P2WSH-In-P2SH'
  ]) {
    if (toLowerCase(titleCase, searchValue, replaceValue) === toLowerCase(data, searchValue, replaceValue)) {
      return searchValue && replaceValue ? titleCase.replace(searchValue, replaceValue) : titleCase;
    }
  }
  const titleCase: string = data.replace(/\b\w+/g, (text: string): string => toUpperCase(text.charAt(0)) + toLowerCase(text.substr(1)));
  return searchValue && replaceValue ? titleCase.replace(searchValue, replaceValue) : titleCase;
}

/** Reads a stored flag; a missing value (e.g. right after Reset) counts as false. */
export function toBoolean(value: string | null | undefined): boolean {
  if (value === null || value === undefined) { return false; }
  if (['true', true, '1', 1].includes(value)) { return true; }
  else if (['false', false, '0', 0].includes(value)) { return false; }
  throw new Error('Invalid boolean data');
}

export function replaceUnderscore2Hyphen(dictionary: DictionaryInterface): DictionaryInterface {
  let resultDictionary: DictionaryInterface = { };
  for (const key in dictionary) {
    if (dictionary.hasOwnProperty(key)) {
      const newKey = key.includes('_') ? key.replace(/_/g, '-') : key;
      resultDictionary[toLowerCase(newKey)] = dictionary[key];
    }
  }
  return resultDictionary;
}

export function replaceHyphen2Underscore(dictionary: DictionaryInterface): DictionaryInterface {
  let resultDictionary: DictionaryInterface = { };
  for (const key in dictionary) {
    if (dictionary.hasOwnProperty(key)) {
      const newKey = key.includes('-') ? key.replace(/-/g, '_') : key;
      resultDictionary[toLowerCase(newKey)] = dictionary[key];
    }
  }
  return resultDictionary;
}

/** Escapes text for safe use inside HTML. Everything shown in the output pane goes through this. */
export function escapeHTML(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Pretty-prints JSON with 2-space indents, but lists the items of an array of plain numbers (path
 * indexes) on one line inside the brackets:
 *   "indexes": [
 *     2147483648, 1, 3
 *   ]
 * Only arrays spread over lines are joined, and JSON strings never hold a raw line break, so text
 * inside strings is left alone.
 */
export function stringifyJSON(data: any): string {
  const json: string = JSON.stringify(data, undefined, 2) ?? 'null';
  return json.replace(
    /\[\n( *)(-?\d+(?:\.\d+)?(?:,\n *-?\d+(?:\.\d+)?)*)\n( *)\]/g,
    (_: string, indent: string, items: string, closing: string): string =>
      `[\n${indent}${items.split(',').map((item: string) => item.trim()).join(', ')}\n${closing}]`
  );
}

/**
 * Colors JSON for the output pane with token classes (`tok-key`, `tok-string`,
 * `tok-literal`, `tok-punct`) styled from the theme. Every token is escaped as
 * it is wrapped, and only whitespace is left between tokens.
 */
export function syntaxJSONHighlight(data: any): string {
  const json: string = stringifyJSON(data);
  return json.replace(
    /("(?:\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(?:true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|[{}[\],:]/g,
    (match: string, quoted?: string, colon?: string): string => {
      if (quoted && colon) return `<span class="tok-key">${escapeHTML(quoted)}</span><span class="tok-punct">:</span>`;
      if (quoted) return `<span class="tok-string">${escapeHTML(quoted)}</span>`;
      if (/^[{}[\],:]$/.test(match)) return `<span class="tok-punct">${match}</span>`;
      return `<span class="tok-literal">${match}</span>`;
    }
  );
}

/** Colors one CSV row (an object of columns) for the output pane; cells are joined with `, `. */
export function syntaxCSVHighlight(row: any): string {
  const path = /^m(\/(\d+(-\d+)?'?)?)+$/;
  return Object.values(row).map((cell: any): string => {
    if (typeof cell === 'string') {
      return `<span class="${path.test(cell) ? 'tok-key' : 'tok-string'}">${escapeHTML(cell)}</span>`;
    }
    if (cell === null || ['number', 'boolean'].includes(typeof cell)) {
      return `<span class="tok-literal">${escapeHTML(cell)}</span>`;
    }
    return syntaxJSONHighlight(cell).replace(/\s+/g, ' ');
  }).join('<span class="tok-punct">, </span>');
}

export function convertToWords(value: number): string {
  const ones: string[] = [
    '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
    'seventeen', 'eighteen', 'nineteen'
  ];
  const tens: string[] = [
    '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'
  ];
  const scales: string[] = ['', 'THOUSAND', 'MILLION', 'BILLION', 'TRILLION'];
  if (value === 0) return 'ZERO';
  if (value < 0) return 'MINUS-' + numberToWords(Math.abs(value));
  return numberToWords(value);
  // Helper function inside the main function
  function numberToWords(num: number): string {
    let word = '';
    let scaleIndex = 0;
    while (num > 0) {
      const chunk = num % 1000;
      if (chunk > 0) {
        const chunkInWords = chunkToWords(chunk).toUpperCase();
        word = chunkInWords + (scales[scaleIndex] ? '-' + scales[scaleIndex] : '') + ' ' + word;
      }
      num = Math.floor(num / 1000);
      scaleIndex++;
    }
    return word.trim().replace(/\s+/g, '-'); // Replace spaces with underscores
  }
  // Helper function to convert a chunk of up to three digits into words
  function chunkToWords(num: number): string {
    let words = '';
    if (num > 99) {
      words += ones[Math.floor(num / 100)] + ' hundred ';
      num %= 100;
    }
    if (num > 19) {
      words += tens[Math.floor(num / 10)] + ' ';
      num %= 10;
    }
    words += ones[num];
    return words.trim();
  }
}

export function generatePassphrase(
  length: number, upperCase: boolean, lowerCase: boolean, numbers: boolean, characters: boolean
): string {

  let charset: string = '';
  if (upperCase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (lowerCase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (numbers) charset += '0123456789';
  if (characters) charset += '!@#$%^&*()_+[]{}|`~;:,.<>?-=<>"';

  return !charset ? ' '.repeat(length) : Array.from({ length }, () => charset[randomIndex(charset.length)]).join('');
}

/**
 * A uniformly random index below `size` from the browser's cryptographic generator.
 * Values from the uneven tail of the 32-bit range are redrawn so no character is favored.
 */
export function randomIndex(size: number): number {
  const limit = Math.floor(0x100000000 / size) * size;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % size;
}

export function getDateTimeStamp(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export function saveAsJSON(data: DictionaryInterface[], name: string): void {
  const blob = new Blob([stringifyJSON(data)], { type: 'application/json' });
  const url: string = window.URL.createObjectURL(blob);
  const a: HTMLAnchorElement = document.createElement('a');
  a.href = url;
  a.download = `${name}.json`;
  a.click();
  window.URL.revokeObjectURL(url);
}

export function saveAsCSV(data: DictionaryInterface[], name: string): void {
  const csvContent = [
    Object.keys(data[0]).join(', '), ...data.map(row =>
      Object.keys(data[0]).map(key => {
        const value = row[key];
        if (Array.isArray(value) || typeof value === 'object') {
          return JSON.stringify(value);
        }
        return String(value);
      }).join(', ')
    )
  ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv' });
  const url: string = window.URL.createObjectURL(blob);
  const a: HTMLAnchorElement = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  window.URL.revokeObjectURL(url);
}

export function fallbackCopyText(text: string): boolean {
  const textarea: HTMLTextAreaElement = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    const successful: boolean = document.execCommand('copy');
    document.body.removeChild(textarea);
    return successful;
  } catch {
    document.body.removeChild(textarea);
    return false;
  }
}

export async function copyToClipboard(content: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
      return await navigator.clipboard.writeText(
        content
      ).then((): boolean => {
        return true;
      }).catch((): boolean => {
        return fallbackCopyText(content);
      });
  } else {
      return fallbackCopyText(content);
  }
}

export function objectIsIncluded(items: any[], item: any): boolean {
  let isValid: boolean = false;
  for (let data of items) {
    if (JSON.stringify(data) === JSON.stringify(item)) {
      isValid = true;
      break;
    }
  }
  return isValid;
}
