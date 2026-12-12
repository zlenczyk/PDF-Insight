import { describe, expect, it } from 'vitest';
import { ModelOutputSchema, ResultSchema, toModelJsonSchema } from './schema';

const validModelOutput = {
  document: { language: 'pl', type: 'umowa', title: 'Umowa ramowa nr 14/2026', date: '2026-03-12' },
  summary:
    'Umowa dotyczy wdrożenia systemu CRM. Obowiązuje 24 miesiące. Wynagrodzenie to 184 500 zł.',
  keyPoints: ['Okres 24 miesiące', 'Go-live 12.10.2026', 'Wynagrodzenie 184 500 zł netto'],
  entities: { organizations: ['Nordwave Logistics sp. z o.o.'], people: ['Anna Kowalczyk'] },
  amounts: [{ value: 184500, currency: 'PLN', context: 'wynagrodzenie netto' }],
  dates: [{ date: '2026-04-01', context: 'początek obowiązywania' }],
  keywords: ['CRM', 'SLA'],
};

describe('ModelOutputSchema', () => {
  it('przyjmuje poprawną odpowiedź modelu', () => {
    expect(ModelOutputSchema.safeParse(validModelOutput).success).toBe(true);
  });

  it('odrzuca datę bez dnia', () => {
    const bad = { ...validModelOutput, dates: [{ date: '2026-11', context: 'okres' }] };
    expect(ModelOutputSchema.safeParse(bad).success).toBe(false);
  });
});

describe('ResultSchema', () => {
  it('wymaga fileName i pages uzupełnianych przez klienta', () => {
    expect(ResultSchema.safeParse(validModelOutput).success).toBe(false);
    const full = {
      ...validModelOutput,
      document: { ...validModelOutput.document, fileName: 'umowa.pdf', pages: 12 },
    };
    expect(ResultSchema.safeParse(full).success).toBe(true);
  });
});

describe('toModelJsonSchema', () => {
  it('nie zawiera węzłów z jednoczesnym "format" i "pattern" (wymóg xgrammar)', () => {
    const offending: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (Array.isArray(node)) node.forEach((n, i) => walk(n, `${path}[${i}]`));
      else if (node !== null && typeof node === 'object') {
        const obj = node as Record<string, unknown>;
        if ('format' in obj && 'pattern' in obj) offending.push(path);
        Object.entries(obj).forEach(([k, v]) => walk(v, `${path}.${k}`));
      }
    };
    const schema = toModelJsonSchema();
    walk(schema, '$');
    expect(offending).toEqual([]);
    expect(schema).not.toHaveProperty('$schema');
  });
});
