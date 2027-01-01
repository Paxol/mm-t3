import { createHash, randomBytes } from "crypto";
import type { NextApiRequest } from "next";
import { prisma } from "@paxol/db";

export type User = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

const HASH_PREFIX = "sha256:";

const hashToken = (token: string) =>
  HASH_PREFIX + createHash("sha256").update(token).digest("hex");

/**
 * Creates a new random API key. Only `hash` must be stored: `token` is meant to
 * be shown to the user once.
 */
export function generateApiKey() {
  const token = `um_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashToken(token) };
}

export async function authenticateToken(
  req: NextApiRequest,
): Promise<User | null> {
  const rawToken = req.headers.authorization ?? req.query["token"];
  let token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  token = token?.replace("Bearer ", "");

  // A stored hash must never be usable as a key
  if (!token || token.startsWith(HASH_PREFIX)) return null;

  const apiKey = await prisma.apiKey.findFirst({
    // Keys created before hashing was introduced are stored as plain text
    where: { token: { in: [hashToken(token), token] } },
    select: { expires: true, user: true },
  });

  if (!apiKey || apiKey.expires.getTime() < Date.now()) return null;

  return {
    id: apiKey.user.id,
    name: apiKey.user.name,
    email: apiKey.user.email,
    image: apiKey.user.image,
  };
}
