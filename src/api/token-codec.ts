/**
 * 演示用令牌编解码（非真实安全 JWT，仅用于本地 Mock 的过期 / 刷新流程）
 *
 * 令牌结构: ycoop.<base64url(payloadJSON)>.<signature>
 * payload: { sub, username, role, typ: 'access'|'refresh', iat, exp }
 */
import { API_CONTRACT } from './generated/contract-types'
import type { Role } from './generated/contract-types'

const SECRET = 'ycoop-local-demo-secret-2026'

export interface TokenClaims {
  sub: string
  username: string
  role: Role
  typ: 'access' | 'refresh'
  iat: number
  exp: number
}

function b64urlEncode(input: string): string {
  const b64 = btoa(unescape(encodeURIComponent(input)))
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=')
  return decodeURIComponent(escape(atob(padded)))
}

/** 极简确定性签名（本地演示足够；生产应使用标准 JWT + 服务端密钥） */
function sign(payloadB64: string): string {
  let h = 0x811c9dc5
  const str = `${SECRET}:${payloadB64}`
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `sig${h.toString(16)}`
}

export function mintToken(user: { id: string; username: string; role: Role }, typ: 'access' | 'refresh'): string {
  const ttl =
    typ === 'access'
      ? API_CONTRACT.constants.accessTokenTtlMs
      : API_CONTRACT.constants.refreshTokenTtlMs
  const claims: TokenClaims = {
    sub: user.id,
    username: user.username,
    role: user.role,
    typ,
    iat: Date.now(),
    exp: Date.now() + ttl,
  }
  const payloadB64 = b64urlEncode(JSON.stringify(claims))
  return `ycoop.${payloadB64}.${sign(payloadB64)}`
}

export type VerifyResult =
  | { ok: true; claims: TokenClaims }
  | { ok: false; code: 'TOKEN_INVALID' | 'TOKEN_EXPIRED' }

export function verifyToken(token: string | null | undefined): VerifyResult {
  if (!token || typeof token !== 'string') return { ok: false, code: 'TOKEN_INVALID' }
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== 'ycoop') return { ok: false, code: 'TOKEN_INVALID' }
  const [, payloadB64, sig] = parts
  if (sign(payloadB64) !== sig) return { ok: false, code: 'TOKEN_INVALID' }
  let claims: TokenClaims
  try {
    claims = JSON.parse(b64urlDecode(payloadB64)) as TokenClaims
  } catch {
    return { ok: false, code: 'TOKEN_INVALID' }
  }
  if (!claims.exp || Date.now() > claims.exp) return { ok: false, code: 'TOKEN_EXPIRED' }
  return { ok: true, claims }
}

/**
 * 演练工具：把当前访问令牌改写为“已过期”，签名仍合法，
 * 这样下一次请求会收到 401 TOKEN_EXPIRED，从而触发排队刷新 + 统一重放。
 */
export function forgeExpiredAccessToken(token: string): string {
  const parts = token.split('.')
  if (parts.length !== 3) return token
  const [, payloadB64, sig] = parts
  const claims = JSON.parse(b64urlDecode(payloadB64)) as TokenClaims
  const expired: TokenClaims = { ...claims, exp: Date.now() - 1000 }
  const nextPayload = b64urlEncode(JSON.stringify(expired))
  // 原签名对应旧 payload，重签
  return `ycoop.${nextPayload}.${sign(nextPayload)}`
}
