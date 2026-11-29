// Checks the secret key sent by a "pont pointeuse" (bridge PC) on /iclock/* requests.
//
// - Real ADMS devices cannot send a key, so devices WITHOUT a bridgeToken keep working
//   exactly as before (identified by their registered serial number only).
// - A device that has a bridgeToken (mode BRIDGE) is only accepted with the right key.
//   Knowing a serial number is then no longer enough to send fake punches.
import crypto from 'crypto'

export function bridgeTokenFromRequest(req: Request): string | null {
  const url = new URL(req.url)
  return req.headers.get('x-yghr-bridge-token') ?? url.searchParams.get('token')
}

export function isBridgeRequestAllowed(device: { bridgeToken: string | null }, req: Request): boolean {
  if (!device.bridgeToken) return true
  const sent = bridgeTokenFromRequest(req)
  if (!sent) return false
  const a = Buffer.from(sent)
  const b = Buffer.from(device.bridgeToken)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
