const { withRetry, calculateBackoff } = require('../../src/services/retryService');

describe('Retry Service', () => {
  describe('calculateBackoff', () => {
    it('should increase delay exponentially with each attempt', () => {
      const base = 1000;
      const delay1 = calculateBackoff(1, base);
      const delay2 = calculateBackoff(2, base);
      const delay3 = calculateBackoff(3, base);

      // With jitter (0.8–1.2), attempt 1 should be around 800–1200ms
      expect(delay1).toBeGreaterThanOrEqual(800);
      expect(delay1).toBeLessThanOrEqual(1200);

      // Attempt 2 should be around 1600–2400ms
      expect(delay2).toBeGreaterThanOrEqual(1600);
      expect(delay2).toBeLessThanOrEqual(2400);

      // Attempt 3 should be around 3200–4800ms
      expect(delay3).toBeGreaterThanOrEqual(3200);
      expect(delay3).toBeLessThanOrEqual(4800);
    });
  });

  describe('withRetry', () => {
    it('should return the result on first success', async () => {
      const fn = jest.fn().mockResolvedValue('done');

      const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 });

      expect(result).toBe('done');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and succeed on a later attempt', async () => {
      const fn = jest.fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('recovered');

      const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 });

      expect(result).toBe('recovered');
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('should throw the last error after all retries are exhausted', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('always fails'));

      await expect(
        withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 })
      ).rejects.toThrow('always fails');

      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('should pass the attempt number to the function', async () => {
      const attempts = [];
      const fn = jest.fn((attempt) => {
        attempts.push(attempt);
        if (attempt < 3) throw new Error('not yet');
        return Promise.resolve('ok');
      });

      await withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 });

      expect(attempts).toEqual([1, 2, 3]);
    });
  });
});
