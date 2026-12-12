import { describe, expect, it } from 'vitest';
import { parseModelResponse } from './parseModelResponse';
import { umowaOutput } from './__fixtures__/modelOutputs';

const valid = JSON.stringify(umowaOutput);

describe('parseModelResponse', () => {
  it('parsuje poprawny JSON', () => {
    const result = parseModelResponse(valid);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.document.type).toBe('umowa');
  });

  it.each([
    ['```json … ```', '```json\n' + valid + '\n```'],
    ['``` … ```', '```\n' + valid + '\n```'],
    ['białe znaki wokół', `\n  ${valid}  \n`],
  ])('zdejmuje opakowanie: %s', (_, content) => {
    expect(parseModelResponse(content).ok).toBe(true);
  });

  it('zwraca błąd przy niepoprawnym JSON', () => {
    const result = parseModelResponse('{"document": ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toMatch(/not valid JSON/);
      expect(result.fields).toEqual(['(root)']);
    }
  });

  it('zwraca błędy Zod ze ścieżką pola', () => {
    const bad = {
      ...umowaOutput,
      amounts: [{ value: '184 500,00', currency: 'zł', context: 'x' }],
    };
    const result = parseModelResponse(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^amounts\.0\.value:/),
          expect.stringMatching(/^amounts\.0\.currency:/),
        ]),
      );
      expect(result.fields).toEqual(['amounts.0.value', 'amounts.0.currency']);
    }
  });

  it('zwraca błąd dla tablicy zamiast obiektu', () => {
    expect(parseModelResponse('[]').ok).toBe(false);
  });
});
