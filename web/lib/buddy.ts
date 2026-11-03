export const BUDDY_KINDS = ["fox", "bear", "owl"] as const;
export type BuddyKind = (typeof BUDDY_KINDS)[number];
export const BUDDY_NAMES: Record<BuddyKind, string> = { fox: "きつね", bear: "クマ", owl: "フクロウ" };
export function buddyKind(value: unknown): BuddyKind {
  return value === "bear" || value === "owl" ? value : "fox";
}
