import { describe, expect, it } from 'bun:test';
import { parseRequestLogSections } from '../src/features/logs/model/requestLogSections';

describe('parseRequestLogSections', () => {
  it('splits sections and pretty-prints JSON bodies', () => {
    const text = [
      '=== REQUEST INFO ===',
      'URL: /v1/chat',
      '',
      '=== REQUEST BODY ===',
      '{"model":"m","n":1}',
      '=== RESPONSE ===',
      'Status: 200',
      'not json',
    ].join('\n');
    const sections = parseRequestLogSections(text);
    expect(sections.map((s) => s.title)).toEqual(['REQUEST INFO', 'REQUEST BODY', 'RESPONSE']);
    expect(sections[0].json).toBeUndefined();
    expect(sections[1].json).toBe('{\n  "model": "m",\n  "n": 1\n}');
    expect(sections[2].body).toBe('Status: 200\nnot json');
  });

  it('keeps text before the first header', () => {
    expect(parseRequestLogSections('hello\n=== A ===\nb')[0]).toMatchObject({
      title: 'LOG',
      body: 'hello',
    });
  });
});
