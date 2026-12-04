// XSS regression for the chat renderer (live finding C1): the OLD
// renderMarkdown passed raw text into dangerouslySetInnerHTML — a
// stored cross-user XSS. The new one escapes FIRST, so hostile input
// renders inert.
import { describe, expect, it } from 'vitest';
import { renderMarkdown, escapeHtml } from '../src/lib/markdown';

const HOSTILE = [
  '<img src=x onerror=alert(1)>',
  '<script>alert(document.cookie)</script>',
  '<svg onload=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '"><script>alert(1)</script>',
  '```html\n<img src=x onerror=alert(1)>\n```', // an honest LLM can emit this
  '**bold** <iframe src=//evil></iframe>',
];

describe('markdown renderer (XSS regression)', () => {
  it.each(HOSTILE)('renders hostile input inert: %s', (payload) => {
    const out = renderMarkdown(payload);
    // no RAW opening tag may survive (escaped forms are text, not tags)
    expect(out).not.toMatch(/<(?:img|script|svg|iframe|a)\b/i);
    // and the hostile input must appear ESCAPED (visible, inert)
    expect(out).toContain('&lt;');
  });

  it('still renders the safe markdown surface', () => {
    const out = renderMarkdown('**bold** *em*\n# Title\n- item\n> quote');
    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('<em>em</em>');
    expect(out).toContain('<h1>Title</h1>');
    expect(out).toContain('<li>item</li>');
    expect(out).toContain('<blockquote>');
  });

  it('escapes the escape function itself', () => {
    expect(escapeHtml('<b>&"\'')).toBe('&lt;b&gt;&amp;&quot;&#39;');
  });
});
