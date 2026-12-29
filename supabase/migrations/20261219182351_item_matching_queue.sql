-- Supabase Queue for asynchronous Gemini embedding and recommendation work.
SELECT pgmq.create('item_matching');
SELECT pgmq.create('item_matching_dlq');

CREATE OR REPLACE FUNCTION public.enqueue_item_matching(p_kind text, p_id text)
RETURNS bigint
LANGUAGE plpgsql
SET search_path = public, pgmq, pg_temp
AS $$
BEGIN
  IF p_kind NOT IN ('lost', 'found') OR p_id IS NULL OR length(p_id) = 0 THEN
    RAISE EXCEPTION 'Invalid item matching message';
  END IF;
  RETURN pgmq.send('item_matching', jsonb_build_object('kind', p_kind, 'id', p_id));
END;
$$;
