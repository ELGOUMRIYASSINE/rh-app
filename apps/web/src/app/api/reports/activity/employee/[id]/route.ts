import { z } from "zod";
import { diffDays } from "@yghr/core";
import { prisma, dbDate, fromDbDate } from "@yghr/db";
import { fail, route, zDate } from "@/server/api";
import { canDo, scopeEmployeeIds } from "@/server/context";
import { activityReport } from "@/server/reports";

export const GET = route({ feature: "reports", permission: "reports.view", query: z.object({ from: zDate, to: zDate }) }, async ({ s, query, params }) => {
  if (query.to < query.from || diffDays(query.to, query.from) > 366) fail(400, "Période invalide (1 an maximum).");
  const scope = scopeEmployeeIds(s);
  if (scope && !scope.includes(params.id!)) fail(404, "Salarié introuvable.");
  const employee = await prisma.employee.findFirst({ where: { id: params.id, organizationId: s.org.id, status: "ACTIVE" }, include: { service: true } });
  if (!employee) fail(404, "Salarié introuvable.");
  const employeeId = employee!.id;
  const [report, days, assignments] = await Promise.all([
    activityReport(s.org.id, query.from, query.to, { employeeIds: [employeeId] }),
    prisma.attendanceDay.findMany({ where: { organizationId: s.org.id, employeeId, date: { gte: dbDate(query.from), lte: dbDate(query.to) } }, orderBy: { date: "asc" } }),
    prisma.shiftAssignment.findMany({ where: { organizationId: s.org.id, employeeId, status: "PUBLISHED", date: { gte: dbDate(query.from), lte: dbDate(query.to) } }, include: { shiftType: true }, orderBy: { date: "asc" } }),
  ]);
  if (!canDo(s, "rates.view", employeeId)) {
    report.rows.forEach((row) => { row.hourlyRate = null; row.monthlyBase = null; });
  }
  const assignmentByDate = new Map(assignments.map((a) => [fromDbDate(a.date), a]));
  return {
    employee: { id: employeeId, name: `${employee!.firstName} ${employee!.lastName}`, position: employee!.position, service: employee!.service?.name ?? null },
    summary: report.rows[0] ?? null,
    rows: days.map((d) => {
      const date = fromDbDate(d.date);
      const a = assignmentByDate.get(date);
      return {
        date,
        shift: a?.shiftType ? `${a.shiftType.startTime}–${a.shiftType.endTime}` : a?.customStart && a.customEnd ? `${a.customStart}–${a.customEnd}` : "—",
        firstIn: d.firstIn?.toISOString() ?? null,
        lastOut: d.lastOut?.toISOString() ?? null,
        status: d.status,
        worked: d.workedMinutes,
        normal: d.normalMinutes,
        night: d.nightMinutes,
        overtime: d.overtimeMinutes,
        late: d.lateMinutes,
      };
    }),
  };
});
