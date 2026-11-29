// GET  /api/devices/:id/bridge → .zip « pont pointeuse » configured for ONE device (SN, local IP, server, secret key).
// POST /api/devices/:id/bridge → regenerates the secret key: a lost or stolen package stops working at once.
import type { NextRequest } from "next/server";
import { prisma } from "@yghr/db";
import { fail, route } from "@/server/api";
import { buildBridgeZip, newBridgeToken } from "@/server/bridge-package";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Address the bridge PC uses to reach YGHR. The bridge is a PC (not the device), so it can use HTTPS:
// the secret key never travels in clear text, unlike plain ADMS devices that push over HTTP.
// DECISION: BRIDGE_SERVER_URL (override) > APP_URL (already https://DOMAIN in production) > request origin.
function serverUrl(req: NextRequest): string {
  const fromEnv = process.env.BRIDGE_SERVER_URL || process.env.APP_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

// DECISION: RH only (like every other device route). The permission model has no "devices" right for team leads.
export const GET = route({ feature: "devices", rhOnly: true }, async ({ s, req, params, log }) => {
  const device = await prisma.device.findFirst({ where: { id: params.id, organizationId: s.org.id } });
  if (!device) fail(404, "Pointeuse introuvable.");
  if (!device!.serialNumber) fail(400, "Renseignez le numéro de série de la pointeuse avant de télécharger son pont.");
  if (!device!.ip) fail(400, "Renseignez l'adresse IP locale de la pointeuse avant de télécharger son pont.");

  // One secret key per device. Created on first download, reused afterwards so that
  // re-downloading the package does not break a bridge that is already installed.
  let token = device!.bridgeToken;
  if (!token) {
    token = newBridgeToken();
    // DECISION: the first download also switches the device to BRIDGE, since it now requires the key on /iclock.
    await prisma.device.update({ where: { id: device!.id }, data: { bridgeToken: token, mode: "BRIDGE" } });
  }

  const { folder, body } = await buildBridgeZip({
    deviceName: device!.name,
    serialNumber: device!.serialNumber!,
    deviceIp: device!.ip!,
    devicePort: device!.port ?? 4370,
    serverUrl: serverUrl(req),
    token,
    everySeconds: 60,
    usersEveryMinutes: 60,
    generatedAt: new Date().toISOString(),
  });

  await log("EXPORT", "DEVICE", device!.id, { what: "bridge-package", serialNumber: device!.serialNumber });

  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${folder}.zip"`,
      "Cache-Control": "no-store",
    },
  });
});

export const POST = route({ feature: "devices", rhOnly: true }, async ({ s, params, log }) => {
  const device = await prisma.device.findFirst({ where: { id: params.id, organizationId: s.org.id } });
  if (!device) fail(404, "Pointeuse introuvable.");
  if (device!.mode !== "BRIDGE") fail(400, "Seules les pointeuses reliées par un pont ont une clé.");
  await prisma.device.update({ where: { id: device!.id }, data: { bridgeToken: newBridgeToken() } });
  await log("UPDATE", "DEVICE", device!.id, { what: "bridge-token-regenerated", serialNumber: device!.serialNumber });
  return { ok: true };
});
