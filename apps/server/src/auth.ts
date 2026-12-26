import jwt from "jsonwebtoken";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
  return s;
}
export const sign = (userId: string) => jwt.sign({}, secret(), { subject: userId, expiresIn: "12h", algorithm: "HS256" });
export const verify = (token: string) => (jwt.verify(token, secret(), { algorithms: ["HS256"] }) as { sub: string }).sub;
export function hashPassword(pw: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
}
export function checkPassword(pw: string, stored: string) {
  return timingSafeEqual(Buffer.from(hashPassword(pw, stored.split(":")[0])), Buffer.from(stored));
}
