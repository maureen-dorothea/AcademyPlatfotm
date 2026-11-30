import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatIdr,
  isAtcCompetent,
  mapApiErrorToIndonesian,
  roleLabelId,
} from '../helpers';

describe('helpers', () => {
  it('formats countdowns cleanly', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5000)).toBe('00:00');
    expect(formatCountdown(65_000)).toBe('01:05');
    expect(formatCountdown(600_000)).toBe('10:00');
  });

  it('formats IDR currency with thousands separators', () => {
    expect(formatIdr(45000000)).toBe('Rp 45.000.000');
    expect(formatIdr(0)).toBe('Rp 0');
    expect(formatIdr(null)).toBe('Rp 0');
  });

  it('evaluates ATC competency threshold (both >= 70)', () => {
    expect(isAtcCompetent(70, 70)).toBe(true);
    expect(isAtcCompetent(85, 69)).toBe(false);
    expect(isAtcCompetent(69, 95)).toBe(false);
  });

  it('maps API error codes and roles to Bahasa Indonesia', () => {
    expect(mapApiErrorToIndonesian('QR_NOT_YET_ACTIVE')).toContain('10 menit');
    expect(mapApiErrorToIndonesian('INVALID_CREDENTIALS')).toContain('NIK');
    expect(roleLabelId('ka_seksi')).toBe('Ka Seksi');
    expect(roleLabelId('seksi_admin')).toBe('Admin Seksi');
  });
});
