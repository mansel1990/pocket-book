import { SignJWT, jwtVerify } from 'jose';

export type AuthUser = { id: string; username: string };

function secret(): Uint8Array {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error('JWT_SECRET is required');
  return new TextEncoder().encode(value);
}

/** App session, 90 days. */
export async function signUserJwt(user: AuthUser): Promise<string> {
  return new SignJWT({ username: user.username })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('90d')
    .sign(secret());
}

export async function verifyUserJwt(token: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, secret());
  if (!payload.sub || typeof payload.username !== 'string') {
    throw new Error('invalid token');
  }
  return { id: payload.sub, username: payload.username };
}
