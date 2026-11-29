-- Additive gallery model for blog articles.
-- Existing `blog_posts.coverImage` values are preserved and backfilled as the
-- first gallery image. No image file is moved, rewritten, or deleted.
CREATE TABLE "blog_images" (
    "id" TEXT NOT NULL,
    "blogPostId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alt" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blog_images_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "blog_images_blogPostId_url_key" ON "blog_images"("blogPostId", "url");
CREATE INDEX "blog_images_blogPostId_position_idx" ON "blog_images"("blogPostId", "position");

ALTER TABLE "blog_images" ADD CONSTRAINT "blog_images_blogPostId_fkey"
    FOREIGN KEY ("blogPostId") REFERENCES "blog_posts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "blog_images" ("id", "blogPostId", "url", "alt", "position")
SELECT 'legacy-' || "id", "id", "coverImage", "title", 0
FROM "blog_posts"
WHERE "coverImage" IS NOT NULL AND "coverImage" <> '';
