const { processPayment } = require('../../src/services/gatewayService');

describe('Gateway Service', () => {
  it('should return a result with success flag and gatewayRef on success', async () => {
    // Force 100% success rate to make the test deterministic
    const result = await processPayment(
      { id: 'test-123', amount: 50 },
      { successRate: 1.0, maxDelayMs: 50 }
    );

    expect(result.success).toBe(true);
    expect(result.gatewayRef).toBeDefined();
    expect(result.gatewayRef).toMatch(/^GW-/);
    expect(result.message).toBe('Payment processed successfully');
  });

  it('should return a declined result when the gateway rejects', async () => {
    // Force 0% success rate but avoid the timeout range by mocking Math.random
    const originalRandom = Math.random;
    // Call sequence: 1st for delay calc, 2nd for outcome roll
    let callCount = 0;
    Math.random = () => {
      callCount++;
      if (callCount === 1) return 0.01; // tiny delay
      return 0.8;                        // between successRate (0) and 0.95 — decline
    };

    try {
      const result = await processPayment(
        { id: 'test-456', amount: 25 },
        { successRate: 0.0, maxDelayMs: 50 }
      );

      expect(result.success).toBe(false);
      expect(result.gatewayRef).toBeNull();
    } finally {
      Math.random = originalRandom;
    }
  });

  it('should throw a timeout error when simulated', async () => {
    const originalRandom = Math.random;
    let callCount = 0;
    Math.random = () => {
      callCount++;
      if (callCount === 1) return 0.01; // tiny delay
      return 0.96;                       // above 0.95 — triggers timeout
    };

    try {
      await expect(
        processPayment({ id: 'test-789', amount: 100 }, { maxDelayMs: 50 })
      ).rejects.toThrow('GATEWAY_TIMEOUT');
    } finally {
      Math.random = originalRandom;
    }
  });
});
