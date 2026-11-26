import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  distanceMeters,
  extractPunchMeta,
  hhmm,
  toPublicRecord,
  type DaySummary,
  type PublicAttendanceMonth,
  type PublicAttendanceSettings,
  type PublicFieldVisit,
} from './attendance.entity';
import type { LeaveType } from '../leave/leave.entity';
import { ApprovalsService } from '../approvals/approvals.service';
import { writeAuditLog } from '../common/audit-log';
import type { AttendanceCorrectionDto } from './dto/attendance-correction.dto';
import type {
  CompleteFieldVisitDto,
  CreateFieldVisitDto,
  PunchDto,
  UpdateAttendanceSettingsDto,
} from './dto/punch.dto';

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** Does this permission set grant company-wide attendance? Mirrors PermissionsGuard's matching. */
function canManage(permissions: string[]): boolean {
  return (
    permissions.includes('*') ||
    permissions.includes('attendance.manage') ||
    permissions.includes('attendance.*')
  );
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly approvalsService: ApprovalsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Resolves the caller's own Employee record in this org, or null if they have none. */
  private async myEmployee(userId: string, organizationId: string) {
    const employees = await this.prisma.employee.findMany({
      where: { userId, organizationId },
    });
    return employees.find((e) => !e.deletedAt) ?? null;
  }

  /** Resolves punch metadata + validates geofence when enabled on the workspace. */
  private async resolvePunchPayload(
    organizationId: string,
    kind: 'in' | 'out',
    dto?: PunchDto,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        geofenceEnabled: true,
        officeLatitude: true,
        officeLongitude: true,
        geofenceRadiusMeters: true,
      },
    });

    const method = dto?.method ?? 'MOBILE';
    const hasCoords =
      typeof dto?.latitude === 'number' && typeof dto?.longitude === 'number';
    const hasOffice =
      org?.officeLatitude != null && org?.officeLongitude != null;
    const radius = org?.geofenceRadiusMeters ?? 250;

    const dist =
      hasCoords && hasOffice
        ? Math.round(
            distanceMeters(
              dto.latitude!,
              dto.longitude!,
              org.officeLatitude!,
              org.officeLongitude!,
            ),
          )
        : null;

    let geofenceStatus = 'NOT_CONFIGURED';
    if (org?.geofenceEnabled) {
      if (!hasCoords) {
        throw new BadRequestException(
          'GPS location is required when office geofencing is enabled.',
        );
      }
      if (hasOffice && dist !== null) {
        if (dist > radius && method !== 'FIELD') {
          throw new BadRequestException(
            `You are ${dist} m from the office (allowed radius: ${radius} m). Move closer or switch to Field mode.`,
          );
        }
        geofenceStatus = dist <= radius ? 'INSIDE' : 'OUTSIDE';
      } else {
        geofenceStatus = 'NOT_CONFIGURED';
      }
    } else if (dist !== null) {
      geofenceStatus = dist <= radius ? 'INSIDE' : 'OUTSIDE';
    }

    if (kind === 'in') {
      return {
        checkInMethod: method,
        checkInLat: dto?.latitude ?? null,
        checkInLng: dto?.longitude ?? null,
        checkInAccuracy: dto?.accuracy ?? null,
        checkInAddress: dto?.address ?? null,
        checkInSelfieUrl: dto?.selfieDataUrl ?? null,
        checkInBiometricVerified: Boolean(dto?.biometricVerified),
        checkInGeofenceStatus: geofenceStatus,
        checkInDistanceMeters: dist,
      };
    }

    return {
      checkOutMethod: method,
      checkOutLat: dto?.latitude ?? null,
      checkOutLng: dto?.longitude ?? null,
      checkOutAccuracy: dto?.accuracy ?? null,
      checkOutAddress: dto?.address ?? null,
      checkOutSelfieUrl: dto?.selfieDataUrl ?? null,
      checkOutBiometricVerified: Boolean(dto?.biometricVerified),
      checkOutGeofenceStatus: geofenceStatus,
      checkOutDistanceMeters: dist,
    };
  }

  async checkIn(
    userId: string,
    organizationId: string,
    dto?: PunchDto,
  ): Promise<void> {
    const employee = await this.myEmployee(userId, organizationId);
    if (!employee) {
      throw new NotFoundException(
        'No employee record found for you in this company — ask your Owner or HR to add one.',
      );
    }

    const today = isoDate(new Date());
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date: today } },
    });

    if (existing?.checkIn && !existing?.checkOut) {
      throw new ConflictException(
        'You have already clocked in and your shift is currently in progress.',
      );
    }

    const punchData = await this.resolvePunchPayload(organizationId, 'in', dto);
    // Preserve existing selfie if a new selfie was not provided in this punch
    if (!punchData.checkInSelfieUrl && existing?.checkInSelfieUrl) {
      punchData.checkInSelfieUrl = existing.checkInSelfieUrl;
    }

    if (existing) {
      await this.prisma.attendanceRecord.update({
        where: { id: existing.id },
        data: {
          checkIn: new Date(),
          checkOut: null,
          checkOutMethod: null,
          checkOutLat: null,
          checkOutLng: null,
          checkOutAccuracy: null,
          checkOutAddress: null,
          checkOutSelfieUrl: null,
          checkOutBiometricVerified: null,
          checkOutGeofenceStatus: null,
          checkOutDistanceMeters: null,
          ...punchData,
        },
      });
    } else {
      await this.prisma.attendanceRecord.create({
        data: {
          id: `att-${randomUUID().slice(0, 8)}`,
          organizationId,
          employeeId: employee.id,
          date: today,
          checkIn: new Date(),
          ...punchData,
        },
      });
    }

    // Write audit log
    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'CREATE',
      resource: 'AttendanceRecord',
      resourceId: today,
      result: 'ALLOW',
      details: {
        info: 'Checked in successfully.',
        method: punchData.checkInMethod,
        geofence: punchData.checkInGeofenceStatus,
      },
    });

    // Automatic default system notification
    try {
      const settings = await this.prisma.notificationSetting.findUnique({
        where: { organizationId },
      });
      if (!settings || settings.clockInSuccess) {
        const timeStr = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        await this.notifications.createSystemNotification({
          organizationId,
          employeeId: employee.id,
          userId,
          title: 'Clock In Successful',
          body: `You checked in at ${timeStr}. Have a productive day!`,
          type: 'SYSTEM',
          priority: 'NORMAL',
          icon: 'check-circle',
        });
      }
    } catch {
      // Notification dispatch failure must never rollback punch action
    }
  }

  async checkOut(
    userId: string,
    organizationId: string,
    dto?: PunchDto,
  ): Promise<void> {
    const employee = await this.myEmployee(userId, organizationId);
    if (!employee) {
      throw new NotFoundException(
        'No employee record found for you in this company — ask your Owner or HR to add one.',
      );
    }

    const today = isoDate(new Date());
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date: today } },
    });

    if (!existing?.checkIn) {
      throw new BadRequestException('You have not checked in yet today.');
    }
    if (existing.checkOut) {
      throw new BadRequestException('You have already checked out today.');
    }

    const punchData = await this.resolvePunchPayload(
      organizationId,
      'out',
      dto,
    );

    await this.prisma.attendanceRecord.update({
      where: { id: existing.id },
      data: { checkOut: new Date(), ...punchData },
    });

    // Write audit log
    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'UPDATE',
      resource: 'AttendanceRecord',
      resourceId: today,
      result: 'ALLOW',
      details: {
        info: 'Checked out successfully.',
        method: punchData.checkOutMethod,
        geofence: punchData.checkOutGeofenceStatus,
      },
    });

    // Automatic default system notification
    try {
      const settings = await this.prisma.notificationSetting.findUnique({
        where: { organizationId },
      });
      if (!settings || settings.clockOutSuccess) {
        const timeStr = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        await this.notifications.createSystemNotification({
          organizationId,
          employeeId: employee.id,
          userId,
          title: 'Clock Out Successful',
          body: `You checked out at ${timeStr}. Attendance completed for today.`,
          type: 'SYSTEM',
          priority: 'NORMAL',
          icon: 'log-out',
        });
      }
    } catch {
      // Notification dispatch failure must never rollback punch action
    }
  }

  async requestCorrection(
    userId: string,
    organizationId: string,
    dto: AttendanceCorrectionDto,
  ): Promise<void> {
    const employee = await this.myEmployee(userId, organizationId);
    if (!employee) {
      throw new NotFoundException(
        'No employee record found for you in this company — ask your Owner or HR to add one.',
      );
    }

    // Check if there is already a pending correction for this employee and date
    const pendingCorrection = await this.prisma.approvalRequest.findFirst({
      where: {
        organizationId,
        requesterId: employee.id,
        sourceModule: 'Attendance',
        status: 'PENDING',
        details: { contains: dto.date },
      },
    });

    if (pendingCorrection) {
      throw new ConflictException(
        'You already have a pending correction request for this date.',
      );
    }

    // Find the recordId if one already exists
    const existing = await this.prisma.attendanceRecord.findFirst({
      where: { organizationId, employeeId: employee.id, date: dto.date },
    });

    const sourceRecordId = existing ? existing.id : 'new-att';

    // Create the centralized approval request
    await this.approvalsService.createApproval(
      organizationId,
      employee.id,
      'Attendance',
      sourceRecordId,
      `Attendance Correction: ${dto.date}`,
      JSON.stringify(dto),
    );

    // Audit log
    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'CREATE',
      resource: 'ApprovalRequest',
      resourceId: sourceRecordId,
      result: 'ALLOW',
      details: { info: 'Requested attendance correction.', payload: dto },
    });
  }

  /**
   * Scope is decided here, server-side, from the caller's real permissions —
   * never trusted from the request. Holding attendance.manage sees the whole
   * company; anyone else sees only themselves.
   */
  async getMonth(params: {
    userId: string;
    organizationId: string;
    permissions: string[];
    year: number;
    month: number; // 0-indexed, matching JS Date
    selectedDate?: string;
  }): Promise<PublicAttendanceMonth> {
    const { organizationId, year, month } = params;
    const manage = canManage(params.permissions);

    const [organization, allEmployees] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: organizationId } }),
      this.prisma.employee.findMany({ where: { organizationId } }),
    ]);

    const lateThreshold = organization?.attendanceLateThreshold || '09:30';
    const halfDayThreshold = organization?.attendanceHalfDayThreshold ?? 5.0;
    const holidays = organization?.attendanceHolidays || [];

    let employees = allEmployees.filter((e) => !e.deletedAt);

    if (!manage) {
      employees = employees.filter((e) => e.userId === params.userId);
    }

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthStart = `${year}-${pad(month + 1)}-01`;
    const monthEnd = `${year}-${pad(month + 1)}-${pad(daysInMonth)}`;

    const employeeIds = employees.map((e) => e.id);
    const rawRecords = employeeIds.length
      ? await this.prisma.attendanceRecord.findMany({
          where: {
            organizationId,
            employeeId: { in: employeeIds },
            date: { gte: monthStart, lte: monthEnd },
          },
        })
      : [];

    const recordByKey = new Map(
      rawRecords.map((r) => [`${r.employeeId}:${r.date}`, r]),
    );

    // Approved leave overlapping this month, expanded to a per-day lookup —
    // a day covered by approved leave is neither "present" nor "absent".
    const approvedLeave = employeeIds.length
      ? await this.prisma.leaveRequest.findMany({
          where: {
            organizationId,
            employeeId: { in: employeeIds },
            status: 'APPROVED',
            startDate: { lte: monthEnd },
            endDate: { gte: monthStart },
          },
        })
      : [];
    const leaveByKey = new Map<
      string,
      { type: string; isHalfDay: boolean; period: string | null }
    >();
    for (const req of approvedLeave) {
      for (
        let d = new Date(`${req.startDate}T00:00:00`);
        isoDate(d) <= req.endDate;
        d.setDate(d.getDate() + 1)
      ) {
        const iso = isoDate(d);
        if (iso >= monthStart && iso <= monthEnd) {
          leaveByKey.set(`${req.employeeId}:${iso}`, {
            type: req.type,
            isHalfDay: req.isHalfDay,
            period: req.halfDayPeriod,
          });
        }
      }
    }

    // The caller's own status for the REAL current day — independent of which
    // month/day the calendar is browsing. `employees` may already be filtered
    // to just the caller (scope 'me'); resolve fresh so this is correct in the
    // 'company' scope too (an Owner who is also an Employee can check in).
    const myEmployeeRecord =
      employees.find((e) => e.userId === params.userId) ??
      (await this.myEmployee(params.userId, organizationId));
    let myTodayStatus: PublicAttendanceMonth['myTodayStatus'] = null;
    if (myEmployeeRecord) {
      const todayISO = isoDate(new Date());
      const myRecord =
        recordByKey.get(`${myEmployeeRecord.id}:${todayISO}`) ??
        (await this.prisma.attendanceRecord.findUnique({
          where: {
            employeeId_date: {
              employeeId: myEmployeeRecord.id,
              date: todayISO,
            },
          },
        }));

      // Independent of `leaveByKey` above, which is scoped to the queried
      // month — today's own leave status must hold regardless of which month
      // the calendar is currently browsing.
      const myLeaveToday = await this.prisma.leaveRequest.findFirst({
        where: {
          organizationId,
          employeeId: myEmployeeRecord.id,
          status: 'APPROVED',
          startDate: { lte: todayISO },
          endDate: { gte: todayISO },
        },
      });

      myTodayStatus = {
        checkedIn: Boolean(myRecord?.checkIn),
        checkedOut: Boolean(myRecord?.checkOut),
        checkInTime: myRecord?.checkIn ? hhmm(myRecord.checkIn) : null,
        checkOutTime: myRecord?.checkOut ? hhmm(myRecord.checkOut) : null,
        checkInMeta: extractPunchMeta(myRecord, 'in'),
        checkOutMeta: extractPunchMeta(myRecord, 'out'),
        onLeave: myLeaveToday ? { type: myLeaveToday.type as LeaveType } : null,
      };
    }

    const todayISO = isoDate(new Date());
    const byDate = new Map<string, ReturnType<typeof toPublicRecord>[]>();

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
      const weekend = isWeekend(date);
      const holiday = holidays.includes(iso);

      if (weekend) continue; // weekends carry no rows at all — a deliberate simplification.
      // Never synthesize a verdict for today or the future — "no record yet" is not the same as absent.
      if (iso >= todayISO) continue;

      for (const employee of employees) {
        // Not yet joined on this date — nothing to record.
        if (isoDate(employee.startDate) > iso) continue;

        const raw = recordByKey.get(`${employee.id}:${iso}`);
        const record = toPublicRecord(
          raw ?? {
            id: `absent-${employee.id}-${iso}`,
            organizationId,
            employeeId: employee.id,
            date: iso,
            checkIn: null,
            checkOut: null,
          },
          employee,
          null,
          leaveByKey.get(`${employee.id}:${iso}`),
          lateThreshold,
          halfDayThreshold,
          weekend,
          holiday,
        );

        const bucket = byDate.get(iso) ?? [];
        bucket.push(record);
        byDate.set(iso, bucket);
      }
    }

    // Today's own row(s) — shown even though the loop above stops before today,
    // since today is never synthesized as absent. Included if either a real
    // check-in exists, or today falls inside approved leave (so "who's in
    // today" correctly shows leave, not silence).
    for (const employee of employees) {
      const raw = recordByKey.get(`${employee.id}:${todayISO}`);
      const leaveToday = leaveByKey.get(`${employee.id}:${todayISO}`);
      const holidayToday = holidays.includes(todayISO);
      if (raw?.checkIn || leaveToday || holidayToday) {
        const bucket = byDate.get(todayISO) ?? [];
        bucket.push(
          toPublicRecord(
            raw ?? {
              id: `leave-${employee.id}-${todayISO}`,
              organizationId,
              employeeId: employee.id,
              date: todayISO,
              checkIn: null,
              checkOut: null,
            },
            employee,
            null,
            leaveToday,
            lateThreshold,
            halfDayThreshold,
            isWeekend(new Date()),
            holidayToday,
          ),
        );
        byDate.set(todayISO, bucket);
      }
    }

    const days: DaySummary[] = [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, rows]) => {
        const present = rows.filter((r) => r.status === 'PRESENT').length;
        const late = rows.filter((r) => r.status === 'LATE').length;
        const halfDay = rows.filter((r) => r.status === 'HALF_DAY').length;
        const absent = rows.filter((r) => r.status === 'ABSENT').length;
        const leave = rows.filter((r) => r.status === 'LEAVE').length;
        const holiday = rows.filter((r) => r.status === 'HOLIDAY').length;

        // Approved leave and holidays are excluded from the rate entirely — they aren't a failure
        // to attend, so they shouldn't drag the heat-map down.
        const expected = rows.length - leave - holiday;
        const attended = present + late + halfDay;

        return {
          date,
          isWeekend: false,
          present,
          late,
          halfDay,
          absent,
          leave,
          rate: expected === 0 ? null : attended / expected,
        };
      });

    const workingDays = days;
    const fallback = workingDays.at(-1)?.date ?? todayISO;
    const selectedDate =
      params.selectedDate ??
      (byDate.has(todayISO) || days.some((d) => d.date === todayISO)
        ? todayISO
        : fallback);

    const today = (byDate.get(selectedDate) ?? []).sort((a, b) =>
      a.employeeName.localeCompare(b.employeeName),
    );
    const workedToday = today.filter((r) => r.hours > 0);
    const avgHours =
      workedToday.length === 0
        ? 0
        : Math.round(
            (workedToday.reduce((sum, r) => sum + r.hours, 0) /
              workedToday.length) *
              10,
          ) / 10;

    const myMonthRecords = myEmployeeRecord
      ? [...byDate.values()]
          .flat()
          .filter((r) => r.employeeId === myEmployeeRecord.id)
          .sort((a, b) => b.date.localeCompare(a.date))
      : [];

    return {
      year,
      month,
      scope: manage ? 'company' : 'me',
      headcount: employees.length,
      summary: {
        presentToday: today.filter((r) => r.status === 'PRESENT').length,
        lateToday: today.filter((r) => r.status === 'LATE').length,
        absentToday: today.filter((r) => r.status === 'ABSENT').length,
        leaveToday: today.filter((r) => r.status === 'LEAVE').length,
        avgHours,
      },
      days,
      today,
      todayDate: selectedDate,
      myMonthRecords,
      myTodayStatus,
    };
  }

  async getSettings(organizationId: string): Promise<PublicAttendanceSettings> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        officeName: true,
        geofenceEnabled: true,
        officeLatitude: true,
        officeLongitude: true,
        geofenceRadiusMeters: true,
      },
    });
    return {
      geofenceEnabled: Boolean(org?.geofenceEnabled),
      officeName: org?.officeName ?? 'Office HQ',
      officeLatitude: org?.officeLatitude ?? null,
      officeLongitude: org?.officeLongitude ?? null,
      geofenceRadiusMeters: org?.geofenceRadiusMeters ?? 250,
    };
  }

  async updateSettings(
    userId: string,
    organizationId: string,
    permissions: string[],
    dto: UpdateAttendanceSettingsDto,
  ): Promise<PublicAttendanceSettings> {
    if (!canManage(permissions)) {
      throw new ForbiddenException(
        'Only Owner or HR can modify office geofence settings.',
      );
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(dto.officeName !== undefined ? { officeName: dto.officeName } : {}),
        ...(dto.geofenceEnabled !== undefined
          ? { geofenceEnabled: dto.geofenceEnabled }
          : {}),
        ...(dto.officeLatitude !== undefined
          ? { officeLatitude: dto.officeLatitude }
          : {}),
        ...(dto.officeLongitude !== undefined
          ? { officeLongitude: dto.officeLongitude }
          : {}),
        ...(dto.geofenceRadiusMeters !== undefined
          ? { geofenceRadiusMeters: dto.geofenceRadiusMeters }
          : {}),
      },
      select: {
        officeName: true,
        geofenceEnabled: true,
        officeLatitude: true,
        officeLongitude: true,
        geofenceRadiusMeters: true,
      },
    });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'UPDATE',
      resource: 'Organization',
      resourceId: organizationId,
      result: 'ALLOW',
      details: {
        info: 'Updated office geofence settings.',
        geofenceEnabled: updated.geofenceEnabled,
      },
    });

    return {
      geofenceEnabled: Boolean(updated.geofenceEnabled),
      officeName: updated.officeName ?? 'Office HQ',
      officeLatitude: updated.officeLatitude ?? null,
      officeLongitude: updated.officeLongitude ?? null,
      geofenceRadiusMeters: updated.geofenceRadiusMeters ?? 250,
    };
  }

  private toPublicFieldVisit(
    v: {
      id: string;
      organizationId: string;
      employeeId: string;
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
      status: string;
      checkedInAt: Date;
      checkedOutAt: Date | null;
    },
    emp:
      { firstName: string; lastName: string; department: string } | undefined,
  ): PublicFieldVisit {
    return {
      id: v.id,
      organizationId: v.organizationId,
      employeeId: v.employeeId,
      employeeName: emp
        ? `${emp.firstName} ${emp.lastName}`.trim()
        : 'Employee',
      department: emp?.department ?? 'Field',
      date: v.date,
      clientName: v.clientName,
      purpose: v.purpose,
      address: v.address,
      latitude: v.latitude,
      longitude: v.longitude,
      accuracy: v.accuracy,
      notes: v.notes,
      selfieUrl: v.selfieUrl,
      biometricVerified: v.biometricVerified,
      status: v.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
      checkedInAt: v.checkedInAt.toISOString(),
      checkedOutAt: v.checkedOutAt ? v.checkedOutAt.toISOString() : null,
    };
  }

  async listFieldVisits(params: {
    userId: string;
    organizationId: string;
    permissions: string[];
    date?: string;
  }): Promise<PublicFieldVisit[]> {
    const manage = canManage(params.permissions);
    const targetDate = params.date ?? isoDate(new Date());
    const employees = await this.prisma.employee.findMany({
      where: { organizationId: params.organizationId },
    });
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const myEmp = employees.find(
      (e) => e.userId === params.userId && !e.deletedAt,
    );

    if (!manage && !myEmp) {
      return [];
    }

    const visits = await this.prisma.fieldVisit.findMany({
      where: {
        organizationId: params.organizationId,
        date: targetDate,
        ...(manage ? {} : { employeeId: myEmp!.id }),
      },
      orderBy: { checkedInAt: 'desc' },
    });

    return visits.map((v) =>
      this.toPublicFieldVisit(v, empMap.get(v.employeeId)),
    );
  }

  async startFieldVisit(
    userId: string,
    organizationId: string,
    dto: CreateFieldVisitDto,
  ): Promise<PublicFieldVisit> {
    const employee = await this.myEmployee(userId, organizationId);
    if (!employee) {
      throw new NotFoundException(
        'No employee record found for you in this company — ask your Owner or HR to add one.',
      );
    }

    const today = isoDate(new Date());
    const visit = await this.prisma.fieldVisit.create({
      data: {
        id: `fv-${randomUUID().slice(0, 8)}`,
        organizationId,
        employeeId: employee.id,
        date: today,
        clientName: dto.clientName.trim(),
        purpose: dto.purpose.trim(),
        address: dto.address ?? null,
        latitude: dto.latitude,
        longitude: dto.longitude,
        accuracy: dto.accuracy ?? null,
        notes: dto.notes ?? null,
        selfieUrl: dto.selfieDataUrl ?? null,
        biometricVerified: Boolean(dto.biometricVerified),
        status: 'ACTIVE',
        checkedInAt: new Date(),
      },
    });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'CREATE',
      resource: 'FieldVisit',
      resourceId: visit.id,
      result: 'ALLOW',
      details: { clientName: visit.clientName, address: visit.address },
    });

    return this.toPublicFieldVisit(visit, employee);
  }

  async completeFieldVisit(
    userId: string,
    organizationId: string,
    visitId: string,
    dto: CompleteFieldVisitDto,
  ): Promise<PublicFieldVisit> {
    const employee = await this.myEmployee(userId, organizationId);
    if (!employee) {
      throw new NotFoundException(
        'No employee record found for you in this company.',
      );
    }

    const existing = await this.prisma.fieldVisit.findUnique({
      where: { id: visitId },
    });
    if (!existing || existing.organizationId !== organizationId) {
      throw new NotFoundException('Field visit not found.');
    }
    if (existing.employeeId !== employee.id) {
      throw new ForbiddenException(
        'You can only complete your own field visits.',
      );
    }
    if (existing.status === 'COMPLETED') {
      throw new ConflictException('This field visit is already completed.');
    }

    const updated = await this.prisma.fieldVisit.update({
      where: { id: visitId },
      data: {
        status: 'COMPLETED',
        checkedOutAt: new Date(),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'UPDATE',
      resource: 'FieldVisit',
      resourceId: visitId,
      result: 'ALLOW',
      details: { clientName: updated.clientName, status: 'COMPLETED' },
    });

    return this.toPublicFieldVisit(updated, employee);
  }
}
