// Builds the « pont pointeuse » .zip for ONE device: the generic bridge from apps/web/bridge-template/
// plus a config.json carrying that device's serial number, local IP/port, the YGHR address and its secret key.
// DECISION: kept free of Next/session/DB code so it can be unit-tested; the API route only adds auth, token and audit.
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import JSZip from "jszip";

export const TEMPLATE_FILES = ["bridge.js", "package.json", "lancer.bat", "installer.bat", "installer.ps1", "desinstaller.bat", "desinstaller.ps1"] as const;

// Windows files need CRLF line endings, or cmd.exe can misread them.
const WINDOWS_EXT = new Set([".bat", ".ps1", ".txt"]);
const toCrlf = (s: string) => s.replace(/\r?\n/g, "\r\n");

export interface BridgeConfig {
  deviceName: string | null;
  serialNumber: string;
  deviceIp: string;
  devicePort: number;
  serverUrl: string;
  token: string;
  everySeconds: number;
  usersEveryMinutes: number;
  generatedAt: string;
}

export const newBridgeToken = () => crypto.randomBytes(24).toString("base64url");

export async function findTemplateDir(): Promise<string> {
  // DECISION: turbopackIgnore, because the template is read from disk at runtime (the Docker image ships the whole
  // repo, see the Dockerfile check), so Next must not trace these dynamic paths into the server bundle.
  const candidates = [
    path.join(/*turbopackIgnore: true*/ process.cwd(), "bridge-template"), // cwd = apps/web (next dev / next start / Docker CMD)
    path.join(/*turbopackIgnore: true*/ process.cwd(), "apps/web/bridge-template"), // cwd = monorepo root
  ];
  for (const dir of candidates) {
    try {
      await fs.access(path.join(/*turbopackIgnore: true*/ dir, "bridge.js"));
      return dir;
    } catch {
      /* try the next one */
    }
  }
  throw new Error("bridge-template introuvable sur le serveur");
}

const safeName = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "pointeuse";

export function bridgeFolderName(device: { name: string | null; serialNumber: string }) {
  return `pointeuse-${safeName(device.name ?? "")}-${device.serialNumber}`;
}

export async function buildBridgeZip(config: BridgeConfig, templateDir?: string): Promise<{ folder: string; body: Buffer }> {
  const folder = bridgeFolderName({ name: config.deviceName, serialNumber: config.serialNumber });
  const zip = new JSZip();
  const root = zip.folder(folder)!;
  const dir = templateDir ?? (await findTemplateDir());
  for (const file of TEMPLATE_FILES) {
    const content = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir, file), "utf8");
    root.file(file, WINDOWS_EXT.has(path.extname(file)) ? toCrlf(content) : content);
  }
  root.file("config.json", JSON.stringify(config, null, 2) + "\n");
  root.file("LISEZMOI.txt", toCrlf(readme(config)));
  const body = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { folder, body };
}

function readme(c: BridgeConfig) {
  return `PONT POINTEUSE YGHR
===================

Ce dossier est configuré pour UNE seule pointeuse :
  Nom              : ${c.deviceName ?? "-"}
  Numéro de série  : ${c.serialNumber}
  IP locale        : ${c.deviceIp}:${c.devicePort}
  Serveur YGHR     : ${c.serverUrl}

Ne copiez pas ce dossier pour une autre pointeuse : chaque pointeuse a son propre
numéro de série et sa propre clé. Téléchargez son pont dans YGHR > Pointeuses.

INSTALLATION (sur un PC Windows du même réseau que la pointeuse, allumé en permanence)
1. Installez Node.js (version LTS) : https://nodejs.org
2. Copiez ce dossier sur le PC, par exemple dans C:\\YGHR\\
3. Double-cliquez sur installer.bat et acceptez les droits administrateur.
4. Le pont tourne en arrière-plan et redémarre avec Windows.
   Après 1 à 2 minutes, la pointeuse apparaît « en ligne » dans YGHR.

À VÉRIFIER
- Le PC est réglé sur l'heure et le fuseau du Maroc.
- Sur la pointeuse, le mot de passe de communication (Comm Key) est 0 / vide.
- Le PC arrive à joindre la pointeuse : ping ${c.deviceIp}

DÉPANNAGE
- Journal : bridge.log, dans ce dossier.
- Pour tester à la main avec une fenêtre visible : lancer.bat
- Pour arrêter et retirer le pont : desinstaller.bat
- « Refusé par le serveur (401) » : la clé a été régénérée dans YGHR.
  Retéléchargez le pont, lancez desinstaller.bat puis installer.bat du nouveau dossier.

Ce dossier contient une clé secrète (config.json) : ne le partagez pas.
`;
}
