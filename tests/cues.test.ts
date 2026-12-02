import { describe, expect, it } from 'vitest';

import { CUE_PRIORITY, cueForText } from '../lib/cues';

describe('cueForText', () => {
  it('flags final /s/, /z/, /t/, and /d/ sounds from spelling', () => {
    const cases: Array<[string, string]> = [
      ['She runs', 'runs'],
      ['The jazz', 'jazz'],
      ['Stop it', 'it'],
      ['He played', 'played'],
      ['He watched', 'watched'],
    ];

    for (const [text, target] of cases) {
      expect(cueForText(text), text).toEqual({ kind: 'ending', target });
    }
  });

  it('flags a word with three or more syllables', () => {
    expect(cueForText('That is beautiful')).toEqual({
      kind: 'stress',
      target: 'beautiful',
    });
    expect(cueForText('A banana')).toEqual({
      kind: 'stress',
      target: 'banana',
    });
    expect(cueForText('The computer')).toEqual({
      kind: 'stress',
      target: 'computer',
    });
    expect(cueForText('My family')).toEqual({
      kind: 'stress',
      target: 'family',
    });
  });

  it('picks the most syllabic word as the stress target', () => {
    expect(cueForText('A very beautiful day')).toEqual({
      kind: 'stress',
      target: 'beautiful',
    });
  });

  it('leaves two-syllable words alone', () => {
    expect(cueForText('A happy day')).toBeNull();
  });

  it('flags consonant-to-vowel linking between words', () => {
    expect(cueForText('Turn it on')).toEqual({
      kind: 'linking',
      target: 'turn it',
    });
    expect(cueForText('Pick up the phone')).toEqual({
      kind: 'linking',
      target: 'pick up',
    });
    expect(cueForText('Come in')).toEqual({
      kind: 'linking',
      target: 'come in',
    });
  });

  it('flags common linking pairs whose spelling hides the consonant', () => {
    expect(cueForText('Go on')).toEqual({
      kind: 'linking',
      target: 'go on',
    });
    expect(cueForText('Too often')).toEqual({
      kind: 'linking',
      target: 'too often',
    });
  });

  it('applies ending > stress > linking priority', () => {
    // "it" ends in /t/ even though "understand" is a stress word.
    expect(cueForText('I understand it')).toEqual({
      kind: 'ending',
      target: 'it',
    });
    // Stress beats the "come into" linking pair; "room" ends in /m/.
    expect(cueForText('Come into the beautiful room')).toEqual({
      kind: 'stress',
      target: 'beautiful',
    });
    // "pick up" links, but "beautiful" is a stronger target.
    expect(cueForText('Pick up the beautiful phone')).toEqual({
      kind: 'stress',
      target: 'beautiful',
    });
  });

  it('documents its priority order', () => {
    expect(CUE_PRIORITY).toEqual(['ending', 'stress', 'linking']);
  });

  it('drives selection from the supplied priority order', () => {
    const text = 'I understand it';

    expect(cueForText(text)).toEqual({ kind: 'ending', target: 'it' });
    expect(cueForText(text, ['linking', 'stress', 'ending'])).toEqual({
      kind: 'linking',
      target: 'understand it',
    });
    expect(cueForText(text, ['stress', 'ending', 'linking'])).toEqual({
      kind: 'stress',
      target: 'understand',
    });
  });

  it('does not flag two-syllable high-frequency words as stress', () => {
    expect(cueForText('every day')).toBeNull();
    expect(cueForText('something nice')).toBeNull();
  });

  it('keeps a real final consonant ahead of a stress false positive', () => {
    expect(cueForText('something good')).toEqual({
      kind: 'ending',
      target: 'good',
    });
  });

  it('returns null when no heuristic applies', () => {
    expect(cueForText('Go home')).toBeNull();
    expect(cueForText('I am here')).toBeNull();
    expect(cueForText('')).toBeNull();
    expect(cueForText(' ... ')).toBeNull();
    expect(cueForText('12345')).toBeNull();
  });

  it('normalizes case and punctuation', () => {
    expect(cueForText('SHE WATCHED.')).toEqual({
      kind: 'ending',
      target: 'watched',
    });
    expect(cueForText("That's beautiful!")).toEqual({
      kind: 'stress',
      target: 'beautiful',
    });
  });
});
