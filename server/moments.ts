// Meal moments disappear after 48 hours. The app already hides expired ones; this removes their
// rows and photos for good. Runs with the scheduled reminders job (best effort).

import type { SupabaseClient } from "@supabase/supabase-js";

export async function cleanupMoments(db: SupabaseClient, now = new Date()): Promise<number> {
  const { data, error } = await db.from("moments").select("id, image_path").lt("expires_at", now.toISOString()).limit(500);
  if (error) {
    if (/does not exist|schema cache/i.test(error.message)) return 0; // supabase/moments.sql not run yet
    throw new Error(error.message);
  }
  const rows = (data ?? []) as { id: string; image_path: string }[];
  if (!rows.length) return 0;
  await db.storage.from("moments").remove(rows.map((r) => r.image_path));
  const { error: delError } = await db.from("moments").delete().in("id", rows.map((r) => r.id));
  if (delError) throw new Error(delError.message);
  return rows.length;
}
