import { describe, expect, it } from 'vitest';
import { parseModelResponse } from './parseModelResponse';
import { contractOutput } from './__fixtures__/modelOutputs';

const valid = JSON.stringify(contractOutput);

describe('parseModelResponse', () => {
  it('parses valid JSON', () => {
    const result = parseModelResponse(valid);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.document.type).toBe('umowa');
  });

  it.each([
    ['```json … ```', '```json\n' + valid + '\n```'],
    ['``` … ```', '```\n' + valid + '\n```'],
    ['surrounding whitespace', `\n  ${valid}  \n`],
  ])('unwraps: %s', (_, content) => {
    expect(parseModelResponse(content).ok).toBe(true);
  });

  it('returns an error for invalid JSON', () => {
    const result = parseModelResponse('{"document": ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toMatch(/not valid JSON/);
      expect(result.fields).toEqual(['(root)']);
    }
  });

  it('returns Zod errors with the field path', () => {
    const bad = {
      ...contractOutput,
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

  it('returns an error for an array instead of an object', () => {
    expect(parseModelResponse('[]').ok).toBe(false);
  });
});
