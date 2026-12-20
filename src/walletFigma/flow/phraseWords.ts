/** Preview-only example. The live app must never reveal or quiz these words. */
export const EXAMPLE_PHRASE = [
  'river',
  'cloud',
  'mango',
  'window',
  'candle',
  'ocean',
  'tiger',
  'garden',
  'silver',
  'mountain',
  'paper',
  'apple',
] as const;

export type PhraseResolution = {
  words: string[];
  usable: boolean;
};

function sameAsExample(words: string[]) {
  if (words.length < EXAMPLE_PHRASE.length) return false;
  return EXAMPLE_PHRASE.every((word, i) => words[i] === word);
}

/** Live app: real mnemonic only. Preview (/flow) may use the example phrase. */
export function resolvePhraseWords(input: { app: boolean; words?: string[] | null }): PhraseResolution {
  if (!input.app) {
    return { words: [...EXAMPLE_PHRASE], usable: true };
  }
  const next = (input.words ?? []).map((word) => word.trim()).filter(Boolean);
  if ((next.length !== 12 && next.length !== 24) || sameAsExample(next)) {
    return { words: [], usable: false };
  }
  return { words: next, usable: true };
}

export function activePhrase(secret: string | null, locked: boolean) {
  if (locked || !secret) return null;
  const result = resolvePhraseWords({ app: true, words: secret.trim().split(/\s+/) });
  return result.usable ? result.words : null;
}

// Keep the same option order while the user answers. Store only positions.
export function quizPositions() {
  return Array.from({ length: 3 }, () => Math.floor(Math.random() * 3));
}

export function phraseQuiz(words: string[], positions = quizPositions()) {
  const slots: [number, string, string][] = [
    [0, 'rebel', 'cactus'],
    [9, 'spoil', 'diet'],
    [words.length - 1, 'tiger', 'ocean'],
  ];
  return slots.map(([index, a, b], group) => {
    const answer = words[index] || '';
    const extras = [a, b, 'maple'].filter((word) => word && word !== answer);
    const options = extras.slice(0, 2);
    options.splice(positions[group], 0, answer);
    return {
      label: `#${index + 1}`,
      options,
      answer,
    };
  });
}

export function phraseQuizReady(words: string[], picks: Array<string | null>) {
  if (!resolvePhraseWords({ app: true, words }).usable) return false;
  const checks = phraseQuiz(words, [0, 0, 0]);
  if (checks.some((check) => !check.answer)) return false;
  if (sameAsExample(words)) return false;
  return checks.every((check, i) => picks[i] === check.answer);
}
