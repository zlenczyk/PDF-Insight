import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { umowaOutput } from '../lib/__fixtures__/modelOutputs';
import { ResultSchema } from '../lib/schema';
import { ResultView } from './ResultView';

const result = ResultSchema.parse({
  ...umowaOutput,
  document: { ...umowaOutput.document, fileName: 'umowa.pdf', pages: 12, pagesWithoutText: [11] },
});

describe('ResultView', () => {
  it('pokazuje podsumowanie, kwoty po polsku i ostrzeżenia', () => {
    const html = renderToStaticMarkup(createElement(ResultView, { result }));
    expect(html).toContain(umowaOutput.summary.slice(0, 40));
    expect(html.replace(/\s/g, ' ')).toMatch(/\d[\d ]*,\d\d zł/);
    expect(html).toContain('instrukcje dla AI');
  });

  it('nie interpretuje HTML z odpowiedzi modelu', () => {
    const html = renderToStaticMarkup(
      createElement(ResultView, { result: { ...result, summary: '<img src=x onerror=alert(1)>' } }),
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
