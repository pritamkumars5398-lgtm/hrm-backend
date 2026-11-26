import { distanceMeters, extractPunchMeta } from './attendance.entity';

describe('attendance.entity helpers', () => {
  it('computes Haversine distance accurately', () => {
    const zero = distanceMeters(19.1136, 72.8697, 19.1136, 72.8697);
    expect(zero).toBe(0);

    // ~111m per 0.001 degree latitude
    const approxHundredMeters = distanceMeters(
      19.1136,
      72.8697,
      19.1145,
      72.8697,
    );
    expect(approxHundredMeters).toBeGreaterThan(90);
    expect(approxHundredMeters).toBeLessThan(110);
  });

  it('extracts check-in and check-out punch metadata', () => {
    const raw = {
      id: 'att-1',
      organizationId: 'org-1',
      employeeId: 'emp-1',
      date: '2026-11-12',
      checkIn: new Date('2026-11-12T09:05:00Z'),
      checkOut: null,
      checkInMethod: 'SELFIE',
      checkInLat: 19.1136,
      checkInLng: 72.8697,
      checkInAccuracy: 12,
      checkInAddress: 'Andheri East, Mumbai',
      checkInSelfieUrl: 'data:image/jpeg;base64,abc',
      checkInBiometricVerified: true,
      checkInGeofenceStatus: 'INSIDE',
      checkInDistanceMeters: 42,
    };

    const inMeta = extractPunchMeta(raw, 'in');
    expect(inMeta).toEqual({
      method: 'SELFIE',
      latitude: 19.1136,
      longitude: 72.8697,
      accuracy: 12,
      address: 'Andheri East, Mumbai',
      selfieUrl: 'data:image/jpeg;base64,abc',
      biometricVerified: true,
      geofenceStatus: 'INSIDE',
      distanceMeters: 42,
    });
    expect(extractPunchMeta(raw, 'out')).toBeNull();
  });
});
