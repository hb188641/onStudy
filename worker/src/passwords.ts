// Werkzeug-compatible password hashes ("scrypt:n:r:p$salt$hex" and "pbkdf2:sha256:iters$salt$hex"),
// so accounts created by the Flask app keep working.
import { scryptSync, pbkdf2Sync, timingSafeEqual } from 'node:crypto'

const SALT_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

function salt(length = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return [...bytes].map((b) => SALT_CHARS[b % SALT_CHARS.length]).join('')
}

function hashInternal(method: string, s: string, password: string): string {
  const [name, ...args] = method.split(':')
  if (name === 'scrypt') {
    const [n, r, p] = args.length ? args.map(Number) : [32768, 8, 1]
    return scryptSync(password, s, 64, { N: n, r, p, maxmem: 132 * n * r * p }).toString('hex')
  }
  if (name === 'pbkdf2') {
    const digest = args[0] || 'sha256'
    const iterations = Number(args[1] || 600000)
    const len = digest === 'sha512' ? 64 : digest === 'sha1' ? 20 : 32
    return pbkdf2Sync(password, s, iterations, len, digest).toString('hex')
  }
  throw new Error(`unsupported hash method ${method}`)
}

export function generatePasswordHash(password: string): string {
  const method = 'scrypt:32768:8:1'
  const s = salt()
  return `${method}$${s}$${hashInternal(method, s, password)}`
}

export function checkPasswordHash(pwhash: string, password: string): boolean {
  const parts = pwhash.split('$')
  if (parts.length !== 3) return false
  const [method, s, hashval] = parts
  let computed: string
  try {
    computed = hashInternal(method, s, password)
  } catch {
    return false
  }
  const a = Buffer.from(computed)
  const b = Buffer.from(hashval)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Same cost as a real check, for unknown usernames.
export const DUMMY_HASH = `scrypt:32768:8:1$${'x'.repeat(16)}$${'0'.repeat(128)}`
