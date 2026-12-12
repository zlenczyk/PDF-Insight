import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contractOutput } from '../lib/__fixtures__/modelOutputs';
import { ResultSchema } from '../lib/schema';
import { ResultView } from './ResultView';

const result = ResultSchema.parse({
  ...contractOutput,
  document: {
    ...contractOutput.document,
    fileName: 'umowa.pdf',
    pages: 12,
    pagesWithoutText: [11],
  },
});

describe('ResultView', () => {
  it('shows the summary, amounts in Polish format and warnings', () => {
    const html = renderToStaticMarkup(createElement(ResultView, { result }));
    expect(html).toContain(contractOutput.summary.slice(0, 40));
    expect(html.replace(/\s/g, ' ')).toMatch(/\d[\d ]*,\d\d zł/);
    expect(html).toContain('instrukcje dla AI');
  });

  it('does not interpret HTML from the model output', () => {
    const html = renderToStaticMarkup(
      createElement(ResultView, { result: { ...result, summary: '<img src=x onerror=alert(1)>' } }),
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
