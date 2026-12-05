import crypto from 'node:crypto'
import { getServerRuntimeConfig } from './runtime'

/**
 * Encrypts small secrets (payment gateway keys) at rest with AES-256-GCM.
 * Stored format: enc:v1:<iv>:<tag>:<ciphertext>, all base64.
 * Values without the prefix are legacy plaintext and are returned unchanged,
 * so existing rows keep working until they are saved again.
 */
const PREFIX = 'enc:v1:'

function encryptionKey(): Buffer {
  const material = process.env.SETTINGS_ENCRYPTION_KEY
    || getServerRuntimeConfig()?.jwtSecret
    || process.env.JWT_SECRET
  if (!material) throw new Error('SETTINGS_ENCRYPTION_KEY or JWT_SECRET is required to protect stored secrets')
  return crypto.createHash('sha256').update(`tawasul-settings-secrets:${material}`).digest()
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX)
}

export function encryptSecret(plain: string): string {
  if (!plain) return ''
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`
}

/** Returns '' when an encrypted value cannot be decrypted (wrong key or damaged). */
export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return ''
  if (!stored.startsWith(PREFIX)) return stored
  try {
    const [iv, tag, data] = stored.slice(PREFIX.length).split(':')
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'))
    decipher.setAuthTag(Buffer.from(tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
  } catch (error) {
    console.error('[settings] Stored secret could not be decrypted:', (error as Error).message)
    return ''
  }
}
