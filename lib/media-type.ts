/**
 * Media type fields are stored as plain `String` columns in Prisma (a
 * leftover from when this schema also supported SQLite, which has no native
 * enum type), so the generated client types them as `string`, not the
 * literal `"IMAGE" | "VIDEO"` union our UI components expect. The app only
 * ever writes "IMAGE" or "VIDEO" into these columns (see lib/upload.ts), so
 * this narrows that string safely at the boundary where campaign data
 * crosses from Prisma into typed component props.
 */
export function asMediaType(value: string): "IMAGE" | "VIDEO" {
  return value === "VIDEO" ? "VIDEO" : "IMAGE";
}
