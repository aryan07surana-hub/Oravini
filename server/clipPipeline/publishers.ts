import type { Platform } from "./plan";
import { youtubeMeta } from "./plan";

export type PublishItem = { id: string; userId: string; title: string; hook?: string | null; caption?: string | null; clipUrl: string; scheduledAt: Date };
/** Returns an opaque reference to the platform-side job so the item can be traced. Must be idempotent per item.id. */
export interface PlatformPublisher {
  platform: Platform;
  schedule(item: PublishItem): Promise<{ ref: string }>;
}

/** Wraps the existing scheduled_youtube_posts table + worker; no new upload code. */
export function youtubePublisher(deps: {
  createScheduledYoutubePost: (row: any) => Promise<{ id: string }>;
}): PlatformPublisher {
  return {
    platform: "youtube",
    async schedule(item) {
      const m = youtubeMeta(item);
      const row = await deps.createScheduledYoutubePost({
        userId: item.userId, title: m.title, description: m.description, tags: m.tags, category: "22",
        privacyStatus: "public", videoUrl: item.clipUrl, thumbnailUrl: null, scheduledFor: item.scheduledAt,
      });
      return { ref: row.id };
    },
  };
}
