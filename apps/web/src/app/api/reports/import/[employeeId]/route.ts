import { prisma } from "@yghr/db";
import { fail, route } from "@/server/api";
import { scopeEmployeeIds } from "@/server/context";
import { saveUpload } from "@/server/storage";

export const POST = route({ feature: "reports", permission: "reports.view" }, async ({ s, req, params, log }) => {
  const employee = await prisma.employee.findFirst({ where: { id: params.employeeId, organizationId: s.org.id, status: "ACTIVE" } });
  if (!employee) return fail(404, "Salarié introuvable.");
  const scope = scopeEmployeeIds(s);
  if (scope && !scope.includes(employee.id)) fail(403, "Vous n'avez pas accès à ce salarié.");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return fail(400, "Fichier manquant.");
  if (!/\.xlsx$/i.test(file.name) || file.type !== "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") fail(400, "Importez un rapport Excel au format .xlsx.");
  if (!file.size || file.size > 8 * 1024 * 1024) fail(400, "Le fichier doit faire moins de 8 Mo.");
  const saved = await saveUpload(s.org.id, `employees/${employee.id}/reports`, file);
  const title = `Rapport importé · ${file.name.replace(/\.xlsx$/i, "")}`;
  const document = await prisma.document.create({ data: { organizationId: s.org.id, employeeId: employee.id, title, category: "Rapport salarié", fileUrl: saved.url, mimeType: saved.mimeType, size: saved.size, uploadedById: s.userId } });
  await log("IMPORT", "EMPLOYEE_REPORT", employee.id, { documentId: document.id, file: file.name, size: saved.size });
  return { id: document.id, title: document.title };
});
