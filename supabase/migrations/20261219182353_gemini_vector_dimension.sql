-- Gemini gemini-embedding-001 is configured to emit 768-dimensional vectors.
-- There are no existing vectors in the project at the time this migration runs.
ALTER TABLE public."LostItem"
  ALTER COLUMN embedding TYPE vector(768);

ALTER TABLE public."FoundItem"
  ALTER COLUMN embedding TYPE vector(768);
