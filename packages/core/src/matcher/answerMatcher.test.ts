import { describe, expect, it } from 'vitest';
import {
  extractMeanings,
  maskMeaningHint,
  matchImageAnswer,
  matchVietnameseAnswer,
} from './answerMatcher';

describe('answerMatcher', () => {
  it('matches Unicode NFD vs NFC identically', () => {
    const nfdInput = 'học tập'.normalize('NFD'); // decomposed Vietnamese (hộ -> o+\u0323, a+\u0302+\u0323)
    const res = matchVietnameseAnswer(nfdInput, 'học tập; học', false);
    expect(res).toEqual({
      isMatch: true,
      matchType: 'exact',
      matchedMeaning: 'học tập',
    });
  });

  it('supports multi-meaning splitting and ignores parenthetical annotations', () => {
    expect(extractMeanings('học tập (v); nghiên cứu / học (n)')).toEqual([
      'học tập',
      'nghiên cứu',
      'học',
    ]);

    const res = matchVietnameseAnswer(
      'nghiên cứu',
      'học tập (v); nghiên cứu / học',
      false,
    );
    expect(res.isMatch).toBe(true);
    expect(res.matchType).toBe('exact');
  });

  it('supports optional Vietnamese diacritic tolerance', () => {
    expect(matchVietnameseAnswer('hoc tap', 'học tập', false).isMatch).toBe(
      false,
    );
    expect(matchVietnameseAnswer('hoc tap', 'học tập', true).isMatch).toBe(
      true,
    );
    expect(matchVietnameseAnswer('dong nghiep', 'đồng nghiệp', true).isMatch).toBe(
      true,
    );
  });

  it('allows Levenshtein distance <= 1 for meanings >= 6 characters', () => {
    const res = matchVietnameseAnswer('hoc tậpp', 'học tập', false);
    expect(res.isMatch).toBe(false);

    const typoMatch = matchVietnameseAnswer('học tậ', 'học tập', false);
    expect(typoMatch.isMatch).toBe(true);
    expect(typoMatch.matchType).toBe('typo_warning');
    expect(typoMatch.matchedMeaning).toBe('học tập');

    // Short words (< 6 chars) must remain strict
    expect(matchVietnameseAnswer('họ', 'học', false).isMatch).toBe(false);
  });

  it('masks Vietnamese meaning for Hint Level 2', () => {
    expect(maskMeaningHint('học tập; học')).toBe('h__ t__');
  });

  it('matches image card answers by Vietnamese meaning, Hanzi, Traditional, or Pinyin', () => {
    const target = {
      hanzi: '苹果',
      traditional: '蘋果',
      pinyin: 'píng guǒ',
      meaningVi: 'quả táo; táo',
      ignoreVnDiacritics: true,
    };

    expect(matchImageAnswer('quả táo', target).isMatch).toBe(true);
    expect(matchImageAnswer('qua tao', target).isMatch).toBe(true);
    expect(matchImageAnswer('苹果', target).isMatch).toBe(true);
    expect(matchImageAnswer('蘋果', target).isMatch).toBe(true);
    expect(matchImageAnswer('pingguo', target).isMatch).toBe(true);
    expect(matchImageAnswer('píng guǒ', target).isMatch).toBe(true);
    expect(matchImageAnswer('quả cam', target).isMatch).toBe(false);
  });
});
