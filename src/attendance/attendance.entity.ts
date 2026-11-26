import type { LeaveType } from '../leave/leave.entity';
import type { PunchMethod } from './dto/punch.dto';

export type AttendanceStatus =
  'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'LEAVE' | 'WEEKEND' | 'HOLIDAY';

export type PunchMeta = {
  method: PunchMethod | string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  address: string | null;
  selfieUrl: string | null;
  biometricVerified: boolean;
  geofenceStatus: 'INSIDE' | 'OUTSIDE' | 'NOT_CONFIGURED' | string | null;
  distanceMeters: number | null;
};

export type PublicAttendanceSettings = {
  geofenceEnabled: boolean;
  officeName: string;
  officeLatitude: number | null;
  officeLongitude: number | null;
  geofenceRadiusMeters: number;
};

export type PublicFieldVisit = {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeName: string;
  department: string;
  date: string;
  clientName: string;
  purpose: string;
  address: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  notes: string | null;
  selfieUrl: string | null;
  biometricVerified: boolean;
  status: 'ACTIVE' | 'COMPLETED';
  checkedInAt: string;
  checkedOutAt: string | null;
};

export type PublicAttendanceRecord = {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeName: string;
  avatarInitials: string;
  department: string;
  managerName: string | null;
  /** YYYY-MM-DD */
  date: string;
  status: AttendanceStatus;
  /** HH:MM, or null if there is no record at all for this day. */
  clockIn: string | null;
  clockOut: string | null;
  hours: number;
  checkInMeta?: PunchMeta | null;
  checkOutMeta?: PunchMeta | null;
};

export type DaySummary = {
  date: string;
  isWeekend: boolean;
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  leave: number;
  rate: number | null;
};

export type PublicAttendanceMonth = {
  year: number;
  month: number;
  /** Whose records these are — 'me' when the caller lacks attendance.manage. */
  scope: 'company' | 'me';
  headcount: number;
  summary: {
    presentToday: number;
    lateToday: number;
    absentToday: number;
    leaveToday: number;
    avgHours: number;
  };
  days: DaySummary[];
  today: PublicAttendanceRecord[];
  todayDate: string;
  myMonthRecords?: PublicAttendanceRecord[];
  /**
   * The caller's own check-in state for the real current day — independent of
   * `todayDate`/`days`/`today` above, which follow whatever day is selected in
   * the calendar. Null only if the caller has no Employee record in this org.
   */
  myTodayStatus: {
    checkedIn: boolean;
    checkedOut: boolean;
    checkInTime: string | null;
    checkOutTime: string | null;
    checkInMeta?: PunchMeta | null;
    checkOutMeta?: PunchMeta | null;
    /** Set when today falls inside one of the caller's own APPROVED leave requests. */
    onLeave: { type: LeaveType } | null;
  } | null;
};

/** Haversine distance in meters between two WGS-84 coordinates. */
export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

// A day's cutoff for "late" and the minimum worked hours to not count as a
// half day. Fixed defaults — no per-company WorkSchedule model yet (deliberately
// out of scope for this pass; revisit if a real client ever needs it configurable).
const LATE_CUTOFF_MINUTES = 9 * 60 + 30; // 09:30
const HALF_DAY_HOURS_THRESHOLD = 5;

export function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Derives status + worked hours from raw check-in/out timestamps. Never stored — always computed. */
export function deriveStatus(
  checkIn: Date,
  checkOut: Date | null,
  lateThresholdStr?: string | null,
  halfDayThreshold?: number | null,
  isLeaveHalfDay?: boolean,
): { status: AttendanceStatus; hours: number } {
  let lateCutoff = 9 * 60 + 30; // 09:30
  if (lateThresholdStr) {
    const [h, m] = lateThresholdStr.split(':').map(Number);
    if (!isNaN(h) && !isNaN(m)) {
      lateCutoff = h * 60 + m;
    }
  }
  let halfDayHours = halfDayThreshold ?? 5;
  if (isLeaveHalfDay) {
    halfDayHours = halfDayHours / 2; // e.g. 2.5 hours
  }

  const minutesOfDay = checkIn.getHours() * 60 + checkIn.getMinutes();
  const late = minutesOfDay > lateCutoff;
  const hours = checkOut
    ? Math.round(((checkOut.getTime() - checkIn.getTime()) / 3600000) * 10) / 10
    : 0;

  if (checkOut && hours < halfDayHours) {
    return { status: 'HALF_DAY', hours };
  }
  return { status: late ? 'LATE' : 'PRESENT', hours };
}

export type RawAttendanceInput = {
  id: string;
  organizationId: string;
  employeeId: string;
  date: string;
  checkIn: Date | null;
  checkOut: Date | null;
  checkInMethod?: string | null;
  checkInLat?: number | null;
  checkInLng?: number | null;
  checkInAccuracy?: number | null;
  checkInAddress?: string | null;
  checkInSelfieUrl?: string | null;
  checkInBiometricVerified?: boolean | null;
  checkInGeofenceStatus?: string | null;
  checkInDistanceMeters?: number | null;
  checkOutMethod?: string | null;
  checkOutLat?: number | null;
  checkOutLng?: number | null;
  checkOutAccuracy?: number | null;
  checkOutAddress?: string | null;
  checkOutSelfieUrl?: string | null;
  checkOutBiometricVerified?: boolean | null;
  checkOutGeofenceStatus?: string | null;
  checkOutDistanceMeters?: number | null;
};

export function extractPunchMeta(
  raw: RawAttendanceInput | null | undefined,
  kind: 'in' | 'out',
): PunchMeta | null {
  if (!raw) return null;
  const method = kind === 'in' ? raw.checkInMethod : raw.checkOutMethod;
  const lat = kind === 'in' ? raw.checkInLat : raw.checkOutLat;
  const lng = kind === 'in' ? raw.checkInLng : raw.checkOutLng;
  const accuracy = kind === 'in' ? raw.checkInAccuracy : raw.checkOutAccuracy;
  const address = kind === 'in' ? raw.checkInAddress : raw.checkOutAddress;
  const selfieUrl =
    kind === 'in' ? raw.checkInSelfieUrl : raw.checkOutSelfieUrl;
  const bio =
    kind === 'in'
      ? raw.checkInBiometricVerified
      : raw.checkOutBiometricVerified;
  const geoStatus =
    kind === 'in' ? raw.checkInGeofenceStatus : raw.checkOutGeofenceStatus;
  const dist =
    kind === 'in' ? raw.checkInDistanceMeters : raw.checkOutDistanceMeters;

  if (!method && lat == null && !address && !selfieUrl && !bio && !geoStatus) {
    return null;
  }
  return {
    method: method ?? null,
    latitude: lat ?? null,
    longitude: lng ?? null,
    accuracy: accuracy ?? null,
    address: address ?? null,
    selfieUrl: selfieUrl ?? null,
    biometricVerified: Boolean(bio),
    geofenceStatus: geoStatus ?? null,
    distanceMeters: dist ?? null,
  };
}

export function toPublicRecord(
  record: RawAttendanceInput,
  employee: { firstName: string; lastName: string; department: string },
  managerName: string | null,
  /** Approved leave covering this exact day, if any — takes priority over "no check-in = absent". */
  onLeave?:
    | boolean
    | { type: string; isHalfDay: boolean; period?: string | null }
    | null,
  lateThresholdStr?: string | null,
  halfDayThreshold?: number | null,
  isWeekend?: boolean,
  isHoliday?: boolean,
): PublicAttendanceRecord {
  const name = `${employee.firstName} ${employee.lastName}`.trim();
  const initials =
    (
      (employee.firstName[0] ?? '') + (employee.lastName[0] ?? '')
    ).toUpperCase() || '?';

  const hasLeave = Boolean(onLeave);
  const isLeaveHalfDay =
    typeof onLeave === 'object' && onLeave !== null && onLeave.isHalfDay;

  if (!record.checkIn) {
    let status: AttendanceStatus = 'ABSENT';
    if (hasLeave) status = isLeaveHalfDay ? 'HALF_DAY' : 'LEAVE';
    else if (isHoliday) status = 'HOLIDAY';
    else if (isWeekend) status = 'WEEKEND';

    return {
      id: record.id,
      organizationId: record.organizationId,
      employeeId: record.employeeId,
      employeeName: name,
      avatarInitials: initials,
      department: employee.department,
      managerName,
      date: record.date,
      status,
      clockIn: null,
      clockOut: null,
      hours: 0,
      checkInMeta: null,
      checkOutMeta: null,
    };
  }

  const { status, hours } = deriveStatus(
    record.checkIn,
    record.checkOut,
    lateThresholdStr,
    halfDayThreshold,
    isLeaveHalfDay,
  );

  return {
    id: record.id,
    organizationId: record.organizationId,
    employeeId: record.employeeId,
    employeeName: name,
    avatarInitials: initials,
    department: employee.department,
    managerName,
    date: record.date,
    status,
    clockIn: hhmm(record.checkIn),
    clockOut: record.checkOut ? hhmm(record.checkOut) : null,
    hours,
    checkInMeta: extractPunchMeta(record, 'in'),
    checkOutMeta: extractPunchMeta(record, 'out'),
  };
}
