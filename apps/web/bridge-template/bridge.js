// Pont pointeuse ZKTeco (réseau local, port 4370) → YGHR.
// Certaines pointeuses (ex. K14) ne savent pas envoyer leurs pointages sur internet.
// Ce programme tourne sur un PC du même réseau : il lit la pointeuse puis envoie les
// pointages au serveur YGHR, au même format que le mode ADMS (/iclock/cdata).
//
// Ce dossier a été GÉNÉRÉ PAR YGHR pour UNE pointeuse précise : toute la configuration
// (numéro de série, IP locale, serveur, clé secrète) est dans config.json.
// Ne copiez pas ce dossier pour une autre pointeuse : téléchargez son propre pont dans YGHR.
const fs = require('fs')
const path = require('path')
const ZKLib = require('node-zklib')

const CONFIG_FILE = path.join(__dirname, 'config.json')
const STATE_FILE = path.join(__dirname, 'etat.json')
const LOG_FILE = path.join(__dirname, 'bridge.log')

const log = (...a) => {
  const line = `${new Date().toLocaleString('fr-FR')} - ${a.join(' ')}`
  console.log(line)
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2 * 1024 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.old')
    fs.appendFileSync(LOG_FILE, line + '\n')
  } catch { /* ignoré */ }
}
process.on('uncaughtException', (e) => log('Erreur fatale :', (e && e.message) || e))
process.on('unhandledRejection', (e) => log('Erreur non gérée :', (e && e.message) || e))

let cfg
try {
  cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
} catch (e) {
  log('config.json introuvable ou invalide :', e.message)
  process.exit(1)
}

// Les variables d'environnement restent possibles pour un dépannage ponctuel.
const DEVICE_IP = process.env.DEVICE_IP || cfg.deviceIp
const DEVICE_PORT = Number(process.env.DEVICE_PORT || cfg.devicePort || 4370)
const SERIAL = cfg.serialNumber
const SERVER = String(process.env.SERVER_URL || cfg.serverUrl).replace(/\/+$/, '')
const TOKEN = cfg.token
const EVERY_SECONDS = Number(process.env.EVERY_SECONDS || cfg.everySeconds || 60)
const USERS_EVERY_MINUTES = Number(cfg.usersEveryMinutes || 60)

for (const [k, v] of Object.entries({ deviceIp: DEVICE_IP, serialNumber: SERIAL, serverUrl: SERVER, token: TOKEN })) {
  if (!v) { log(`config.json : « ${k} » manquant. Retéléchargez le pont depuis YGHR.`); process.exit(1) }
}
if (typeof fetch !== 'function') {
  log('Node.js 18 ou plus récent est nécessaire (https://nodejs.org).')
  process.exit(1)
}

const pad = (n) => String(n).padStart(2, '0')
// Heure telle qu'affichée par la pointeuse (la lib la lit en heure locale du PC) :
// le PC doit être réglé sur le fuseau de la clinique (Maroc).
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

function loadState() {
  try { return { lastSent: 0, lastUsersSync: 0, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } } catch { return { lastSent: 0, lastUsersSync: 0 } }
}
const saveState = (s) => fs.writeFileSync(STATE_FILE, JSON.stringify(s))

async function post(table, body) {
  const url = `${SERVER}/iclock/cdata?SN=${encodeURIComponent(SERIAL)}&table=${table}&Stamp=9999&token=${encodeURIComponent(TOKEN)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'X-YGHR-Bridge-Token': TOKEN },
    body,
  })
  const text = await res.text()
  if (res.status === 401 || res.status === 403) throw new Error(`Refusé par le serveur (${res.status}) : clé ou numéro de série invalide. Retéléchargez le pont depuis YGHR.`)
  if (!res.ok) throw new Error(`Serveur ${res.status} : ${text.slice(0, 120)}`)
  return text.trim()
}

// Signal de vie : sans pointage pendant 10 min, YGHR afficherait la pointeuse « hors ligne ».
// Même requête que la poignée de main ADMS (GET /iclock/cdata), envoyée seulement si la pointeuse répond.
async function heartbeat() {
  const url = `${SERVER}/iclock/cdata?SN=${encodeURIComponent(SERIAL)}&options=all&token=${encodeURIComponent(TOKEN)}`
  const res = await fetch(url, { headers: { 'X-YGHR-Bridge-Token': TOKEN } })
  if (res.status === 401 || res.status === 403) throw new Error(`Refusé par le serveur (${res.status}) : clé ou numéro de série invalide. Retéléchargez le pont depuis YGHR.`)
}

async function cycle() {
  const zk = new ZKLib(DEVICE_IP, DEVICE_PORT, 10000, 4000)
  const state = loadState()
  try {
    await zk.createSocket()
    await heartbeat()

    // Liste des utilisateurs de la pointeuse : pas à chaque cycle, une fois par heure suffit.
    if (Date.now() - state.lastUsersSync > USERS_EVERY_MINUTES * 60 * 1000) {
      const users = await zk.getUsers().catch(() => ({ data: [] }))
      if (users.data && users.data.length) {
        const body = users.data.map((u) => `USER PIN=${u.userId}\tName=${(u.name || '').replace(/\t/g, ' ')}`).join('\n')
        log(`${users.data.length} utilisateur(s) →`, await post('USERINFO', body))
      }
      state.lastUsersSync = Date.now()
      saveState(state)
    }

    const att = await zk.getAttendances()
    const fresh = (att.data || [])
      .filter((r) => r.recordTime && new Date(r.recordTime).getTime() > state.lastSent)
      .sort((a, b) => new Date(a.recordTime) - new Date(b.recordTime))
    if (fresh.length === 0) { log('Aucun nouveau pointage'); return }

    const body = fresh.map((r) => `${r.deviceUserId}\t${fmt(new Date(r.recordTime))}\t0\t1`).join('\n')
    log(`${fresh.length} pointage(s) →`, await post('ATTLOG', body))
    state.lastSent = new Date(fresh[fresh.length - 1].recordTime).getTime()
    saveState(state)
  } finally {
    try { await zk.disconnect() } catch { /* ignoré */ }
  }
}

async function main() {
  log(`Pont démarré : pointeuse « ${cfg.deviceName || SERIAL} » ${DEVICE_IP}:${DEVICE_PORT} (SN ${SERIAL}) → ${SERVER}`)
  for (;;) {
    try { await cycle() } catch (e) { log('Erreur :', (e && e.message) || e) }
    await new Promise((r) => setTimeout(r, EVERY_SECONDS * 1000))
  }
}
main()
