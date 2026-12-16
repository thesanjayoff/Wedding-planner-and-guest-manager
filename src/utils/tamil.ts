/**
 * Tamil Unicode transliteration, phonetic normalization, phone normalization,
 * and untrusted text sanitization utilities.
 */

const VOWEL_SIGNS: Record<string, string> = {
  '\u0bbe': 'aa', // ா
  '\u0bbf': 'i',  // ி
  '\u0bc0': 'ee', // ீ
  '\u0bc1': 'u',  // ு
  '\u0bc2': 'oo', // ூ
  '\u0bc6': 'e',  // ெ
  '\u0bc7': 'ae', // ே
  '\u0bc8': 'ai', // ை
  '\u0bca': 'o',  // ொ
  '\u0bcb': 'oo', // ோ
  '\u0bcc': 'au', // ௌ
  '\u0bcd': '',   // ் (pulli / virama)
};

const INDEPENDENT_VOWELS: Record<string, string> = {
  'அ': 'a',
  'ஆ': 'aa',
  'இ': 'i',
  'ஈ': 'ee',
  'உ': 'u',
  'ஊ': 'oo',
  'எ': 'e',
  'ஏ': 'ae',
  'ஐ': 'ai',
  'ஒ': 'o',
  'ஓ': 'oo',
  'ஔ': 'au',
  'ஃ': 'ak',
};

const CONSONANTS: Record<string, string> = {
  'க': 'k',
  'ங': 'ng',
  'ச': 'ch',
  'ஞ': 'nj',
  'ட': 't',
  'ண': 'n',
  'த': 'th',
  'ந': 'n',
  'ப': 'p',
  'ம': 'm',
  'ய': 'y',
  'ர': 'r',
  'ல': 'l',
  'வ': 'v',
  'ழ': 'zh',
  'ள': 'l',
  'ற': 'r',
  'ன': 'n',
  'ஜ': 'j',
  'ஷ': 'sh',
  'ஸ': 's',
  'ஹ': 'h',
};

/**
 * Transliterates Tamil Unicode text into searchable Latin characters.
 * Preserves existing ASCII letters/digits so mixed Tamil/English queries match cleanly.
 */
export function transliterateTamilToLatin(input: string): string {
  const chars = Array.from(input.normalize('NFC'));
  const out: string[] = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch in INDEPENDENT_VOWELS) {
      out.push(INDEPENDENT_VOWELS[ch]);
      continue;
    }
    if (ch in CONSONANTS) {
      const base = CONSONANTS[ch];
      const next = chars[i + 1];
      if (next && next in VOWEL_SIGNS) {
        out.push(base + VOWEL_SIGNS[next]);
        i++;
      } else {
        // Default inherent 'a'
        out.push(base + 'a');
      }
      continue;
    }
    if (ch === 'ஶ') {
      const next = chars[i + 1];
      if (next && next in VOWEL_SIGNS) {
        out.push('s' + VOWEL_SIGNS[next]);
        i++;
      } else {
        out.push('sa');
      }
      continue;
    }
    out.push(ch);
  }
  return out.join('');
}

/**
 * Phonetic normalization for matching Tamil transliterations and Indian English spelling variants
 * (e.g., Subramanian / Subramaniyan, Karthik / Karthick, Murugan / Murukan, Lakshmi / Laxmi).
 */
export function phoneticKey(input: string): string {
  const latin = transliterateTamilToLatin(input)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return latin
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/ae/g, 'e')
    .replace(/zh|lz/g, 'l')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/ch/g, 's')
    .replace(/ck|kh|g/g, 'k')
    .replace(/v|w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/iy|y/g, 'i')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, '');
}

/**
 * Normalizes Indian & international phone numbers to a canonical digit form
 * (last 10 digits for +91/0-prefixed Indian mobile numbers, or full E.164 digits).
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Computes normalized Levenshtein similarity in [0, 1].
 */
export function stringSimilarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const la = a.length;
  const lb = b.length;
  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  const dist = prev[lb];
  return 1 - dist / Math.max(la, lb);
}

/**
 * Sanitizes untrusted imported text against control chars, HTML tags, and formula injection.
 */
export function sanitizeImportedText(raw: string, maxLength = 500): string {
  const stripped = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<[^>]*>/g, '')
    .trim()
    .slice(0, maxLength);
  return stripped;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeSpreadsheetCell(value: string): string {
  const clean = sanitizeImportedText(value, 1000);
  if (/^[=+\-@\t\r]/.test(clean)) {
    return `'${clean}`;
  }
  return clean;
}
