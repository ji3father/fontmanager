-- Add fileCrc32 column to fonts table
ALTER TABLE fonts ADD COLUMN IF NOT EXISTS "fileCrc32" VARCHAR(255);

-- Add comment to the column
COMMENT ON COLUMN fonts."fileCrc32" IS 'CRC32 checksum of the font file';

-- Create index for faster CRC lookups
CREATE INDEX IF NOT EXISTS idx_fonts_crc32 ON fonts("fileCrc32");
