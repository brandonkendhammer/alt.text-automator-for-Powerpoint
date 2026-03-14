import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';

vi.mock('jszip', () => {
  return {
    default: vi.fn(),
  };
});

describe('simple', () => {
    it('works', () => {
        expect(1).toBe(1);
    });
});
