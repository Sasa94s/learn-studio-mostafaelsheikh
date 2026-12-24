/** Ids of private avatars start with this, as kit originals start with "kit-". The Firestore rules and FastAPI check the same prefix. */
export const PRIVATE_AVATAR_PREFIX = "private-";

export function isPrivateAvatarId(id: string): boolean {
  return id.startsWith(PRIVATE_AVATAR_PREFIX);
}
