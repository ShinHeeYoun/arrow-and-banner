import { describe, it, expect } from 'vitest';
import { UNIT_STATS } from '../../engine/constants';
import { createPrng } from '../../engine/prng';

describe('UNIT_STATS historical relationships', () => {
  it('heavy infantry is slowest, toughest, and tires faster than infantry', () => {
    expect(UNIT_STATS.heavy_infantry.speed).toBeLessThan(UNIT_STATS.infantry.speed);
    expect(UNIT_STATS.infantry.speed).toBeLessThan(UNIT_STATS.cavalry.speed);
    expect(UNIT_STATS.heavy_infantry.defense).toBeGreaterThan(UNIT_STATS.infantry.defense);
    expect(UNIT_STATS.heavy_infantry.moveFatigueRate).toBeGreaterThan(
      UNIT_STATS.infantry.moveFatigueRate,
    );
    expect(UNIT_STATS.heavy_infantry.antiChargeFront).toBe(true);
    expect(UNIT_STATS.cavalry.chargeBonus).toBeGreaterThan(UNIT_STATS.infantry.chargeBonus);
  });
});

describe('createPrng', () => {
  it('produces identical sequence for identical seed', () => {
    const a = createPrng(42);
    const b = createPrng(42);
    expect([a(), a(), a(), a()]).toEqual([b(), b(), b(), b()]);
  });

  it('produces values in [0, 1)', () => {
    const rng = createPrng(12345);
    for (let i = 0; i < 50; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
