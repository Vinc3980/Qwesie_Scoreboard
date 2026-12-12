-- AlterTable
ALTER TABLE "venues" ADD COLUMN     "default_venue_type" TEXT,
ADD COLUMN     "name_key" TEXT;

-- AlterTable
ALTER TABLE "courts" ADD COLUMN     "name_key" TEXT,
ADD COLUMN     "slug" TEXT;

-- CreateIndex
CREATE INDEX "venues_name_key_idx" ON "venues"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "courts_slug_key" ON "courts"("slug");

-- CreateIndex
CREATE INDEX "courts_venue_id_name_key_idx" ON "courts"("venue_id", "name_key");
