import { describe, expect, it } from 'vitest';
import { SubmitResultRequestSchema, parseModelJson } from './jobs';

describe('parseModelJson', () => {
  it('parses plain JSON', () => {
    expect(parseModelJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
  });

  it('strips code fences and surrounding chatter', () => {
    const fenced = 'Sure! Here you go:\n```json\n{"a": {"b": [1, 2]}}\n```\nHope that helps.';
    expect(parseModelJson(fenced)).toEqual({ ok: true, value: { a: { b: [1, 2] } } });
    expect(parseModelJson('Result: {"a":1} done')).toEqual({ ok: true, value: { a: 1 } });
  });

  it('reports text with no object and malformed JSON', () => {
    expect(parseModelJson('no braces here')).toMatchObject({ ok: false });
    expect(parseModelJson('{"a": 1,}')).toMatchObject({ ok: false });
  });
});

describe('SubmitResultRequestSchema', () => {
  it('needs text or a parsed result', () => {
    expect(SubmitResultRequestSchema.safeParse({}).success).toBe(false);
    expect(SubmitResultRequestSchema.safeParse({ text: '{}' }).success).toBe(true);
    expect(SubmitResultRequestSchema.safeParse({ result: { a: 1 } }).success).toBe(true);
  });
});
