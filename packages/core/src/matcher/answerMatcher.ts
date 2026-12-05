export interface AnswerMatchResult {
  isMatch: boolean;
  matchType: 'exact' | 'typo_warning' | 'none';
  matchedMeaning?: string;
}

function stripParentheticalNotes(value: string): string {
  return value.replace(/\([^)]*\)/g, ' ');
}

export function stripVietnameseDiacritics(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

export function normalizeVietnameseText(
  raw: string,
  ignoreDiacritics: boolean,
): string {
  let cleaned = raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;"'“”‘’()[\]{}:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (ignoreDiacritics) {
    cleaned = stripVietnameseDiacritics(cleaned);
  }

  return cleaned;
}

export function extractMeanings(meaningVi: string): string[] {
  return meaningVi
    .split(/[;/,]+/)
    .map((part) => stripParentheticalNotes(part).replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

export function levenshteinDistance(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;

  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const prev: number[] = Array.from({ length: lenB + 1 }, (_, i) => i);
  const curr: number[] = new Array<number>(lenB + 1).fill(0);

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    const charA = a.charCodeAt(i - 1);

    for (let j = 1; j <= lenB; j += 1) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }

    for (let j = 0; j <= lenB; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[lenB];
}

export function matchVietnameseAnswer(
  userInput: string,
  meaningVi: string,
  ignoreDiacritics: boolean = false,
): AnswerMatchResult {
  const normalizedInput = normalizeVietnameseText(userInput, ignoreDiacritics);
  if (!normalizedInput) {
    return { isMatch: false, matchType: 'none' };
  }

  const meanings = extractMeanings(meaningVi);
  if (meanings.length === 0) {
    return { isMatch: false, matchType: 'none' };
  }

  for (const originalMeaning of meanings) {
    const normalizedTarget = normalizeVietnameseText(
      originalMeaning,
      ignoreDiacritics,
    );
    if (normalizedTarget && normalizedInput === normalizedTarget) {
      return {
        isMatch: true,
        matchType: 'exact',
        matchedMeaning: originalMeaning,
      };
    }
  }

  for (const originalMeaning of meanings) {
    const normalizedTarget = normalizeVietnameseText(
      originalMeaning,
      ignoreDiacritics,
    );
    if (
      normalizedTarget.length >= 6 &&
      Math.abs(normalizedInput.length - normalizedTarget.length) <= 1
    ) {
      if (levenshteinDistance(normalizedInput, normalizedTarget) <= 1) {
        return {
          isMatch: true,
          matchType: 'typo_warning',
          matchedMeaning: originalMeaning,
        };
      }
    }
  }

  return { isMatch: false, matchType: 'none' };
}

export function maskMeaningHint(meaningVi: string): string {
  const primary = extractMeanings(meaningVi)[0] ?? meaningVi;
  const words = primary.split(/\s+/).filter(Boolean);

  return words
    .map((word) => {
      const chars = Array.from(word);
      if (chars.length <= 1) {
        return word;
      }
      return `${chars[0]}${'_'.repeat(chars.length - 1)}`;
    })
    .join(' ');
}

function normalizePinyin(raw: string, stripSpaces: boolean): string {
  const decomposed = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/gi, 'u')
    .replace(/ǖ|ǘ|ǚ|ǜ/gi, 'u')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;"'“”‘’()[\]{}:]/g, ' ')
    .trim();

  return stripSpaces
    ? decomposed.replace(/\s+/g, '')
    : decomposed.replace(/\s+/g, ' ');
}

export function matchImageAnswer(
  userInput: string,
  params: {
    hanzi: string;
    traditional?: string | null;
    pinyin: string;
    meaningVi: string;
    ignoreVnDiacritics?: boolean;
  },
): AnswerMatchResult {
  const trimmed = userInput.normalize('NFC').trim();
  if (!trimmed) {
    return { isMatch: false, matchType: 'none' };
  }

  const meaningResult = matchVietnameseAnswer(
    trimmed,
    params.meaningVi,
    params.ignoreVnDiacritics ?? false,
  );
  if (meaningResult.isMatch) {
    return meaningResult;
  }

  const hanziNormalized = params.hanzi.normalize('NFC').trim();
  const traditionalNormalized = params.traditional?.normalize('NFC').trim() ?? '';
  if (
    trimmed === hanziNormalized ||
    (traditionalNormalized.length > 0 && trimmed === traditionalNormalized)
  ) {
    return {
      isMatch: true,
      matchType: 'exact',
      matchedMeaning: params.hanzi,
    };
  }

  if (params.pinyin.trim().length > 0) {
    const inputNoSpace = normalizePinyin(trimmed, true);
    const targetNoSpace = normalizePinyin(params.pinyin, true);
    if (inputNoSpace.length > 0 && inputNoSpace === targetNoSpace) {
      return {
        isMatch: true,
        matchType: 'exact',
        matchedMeaning: params.pinyin,
      };
    }
  }

  return { isMatch: false, matchType: 'none' };
}
