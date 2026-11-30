import "server-only";
import { deleteImageFile } from "./upload-service";
import { extractPublicIdFromUrl, isCloudinaryUrl, isPublicIdInFolder } from "@/lib/cloudinary/validation";
import { requireCurrentTenant } from "@/lib/tenant/current";

/** Cloudinary public ids among `urls` that belong to `folder` (pure - unit-tested). */
export function ownPublicIds(urls: (string | undefined | null)[], folder: string | null | undefined): string[] {
  return urls
    .filter(isCloudinaryUrl)
    .map(extractPublicIdFromUrl)
    .filter((id): id is string => isPublicIdInFolder(id, folder));
}

/**
 * Best-effort orphan cleanup: skips placeholder/non-Cloudinary URLs, and never
 * throws (a failed delete must not block the Firestore write that already
 * succeeded). Used by every update/delete action that replaces or removes an
 * image field.
 *
 * Only deletes assets inside the CURRENT store's own Cloudinary folder: the account is
 * shared by every store, and image fields accept any URL (a pasted link, a cloned store's
 * image, a supplier's CDN image), so a URL alone never proves the store owns the file.
 */
export async function deleteImagesByUrls(urls: (string | undefined | null)[]): Promise<void> {
  let folder: string | undefined;
  try {
    folder = (await requireCurrentTenant()).cloudinaryFolder;
  } catch {
    return; // no store context -> we can't prove ownership, so delete nothing
  }
  const publicIds = ownPublicIds(urls, folder);

  if (!publicIds.length) return;
  await Promise.allSettled(publicIds.map((id) => deleteImageFile(id)));
}

/** Set-difference by value: URLs present in `oldUrls` but not in `newUrls`. */
export function diffRemovedImages(
  oldUrls: (string | undefined | null)[],
  newUrls: (string | undefined | null)[]
): string[] {
  const next = new Set(newUrls.filter(Boolean) as string[]);
  return (oldUrls.filter(Boolean) as string[]).filter((url) => !next.has(url));
}
