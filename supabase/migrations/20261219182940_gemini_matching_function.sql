
-- Enforce University of Peshawar email addresses before Supabase creates Auth users.
CREATE OR REPLACE FUNCTION public.before_user_created_uop(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(coalesce(event->'user'->>'email', ''));
  v_domain text := split_part(v_email, '@', 2);
BEGIN
  IF v_email = '' OR v_domain <> 'uop.edu.pk' THEN
    RETURN jsonb_build_object(
      'error',
      jsonb_build_object(
        'http_code', 403,
        'message', 'Only verified University of Peshawar email accounts are allowed.'
      )
    );
  END IF;
  RETURN '{}'::jsonb;
END;
$$;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.before_user_created_uop(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.before_user_created_uop(jsonb) FROM anon, authenticated, public;

-- Recalculate recommendations after a matching job has generated the two Gemini vectors.
CREATE OR REPLACE FUNCTION public.recalculate_item_matches(p_kind text, p_id text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  l record;
  f record;
  lost_row record;
  v_name numeric;
  v_desc numeric;
  v_semantic numeric;
  v_location numeric;
  v_date numeric;
  v_color numeric;
  v_intersection integer;
  v_union integer;
  v_score numeric;
  v_source text;
  v_explanation text[];
  v_breakdown jsonb;
  v_existing boolean;
  v_matched_ids text[] := ARRAY[]::text[];
  v_notified_users text[] := ARRAY[]::text[];
  v_new_notifications integer := 0;
  v_matches integer := 0;
  v_alerts integer := 0;
BEGIN
  IF p_kind NOT IN ('lost', 'found') OR p_id IS NULL OR length(p_id) = 0 THEN
    RAISE EXCEPTION 'Invalid item matching request';
  END IF;

  IF p_kind = 'lost' THEN
    SELECT i.*, loc.zone AS location_zone
      INTO l
      FROM public."LostItem" i
      LEFT JOIN public."CampusLocation" loc ON loc.id = i.location_id
      WHERE i.id = p_id;
    IF NOT FOUND OR l.status <> 'ACTIVE' THEN
      RETURN jsonb_build_object('matches', 0, 'skipped', true);
    END IF;

    FOR f IN
      SELECT i.*, loc.zone AS location_zone
      FROM public."FoundItem" i
      LEFT JOIN public."CampusLocation" loc ON loc.id = i.location_id
      WHERE i.category = l.category
        AND i.status = 'ACTIVE'
        AND i.user_id <> l.user_id
        AND i.found_at BETWEEN l.lost_at - interval '30 days' AND l.lost_at + interval '30 days'
    LOOP
      v_name := greatest(0, least(1, extensions.similarity(
        lower(concat_ws(' ', l.name, coalesce(l.brand, ''))),
        lower(concat_ws(' ', f.name, coalesce(f.brand, '')))
      )));
      v_desc := greatest(0, least(1, extensions.similarity(
        lower(coalesce(l.description, '')), lower(coalesce(f.public_description, ''))
      )));
      IF l.embedding IS NOT NULL AND f.embedding IS NOT NULL THEN
        v_semantic := greatest(0, least(1, 1 - (l.embedding <=> f.embedding)));
        v_source := 'embedding';
      ELSE
        v_semantic := v_desc;
        v_source := 'trigram';
      END IF;
      v_location := CASE
        WHEN l.location_id = f.location_id THEN 1
        WHEN l.location_zone IS NOT NULL AND l.location_zone = f.location_zone THEN 0.5
        ELSE 0
      END;
      v_date := greatest(0, 1 - abs(extract(epoch FROM (l.lost_at - f.found_at))) / 86400 / 30);
      SELECT count(DISTINCT lower(lc.color)) INTO v_intersection
        FROM unnest(coalesce(l.colors, ARRAY[]::text[])) AS lc(color)
        WHERE EXISTS (SELECT 1 FROM unnest(coalesce(f.colors, ARRAY[]::text[])) AS fc(color)
                      WHERE lower(fc.color) = lower(lc.color));
      SELECT cardinality(array(
        SELECT DISTINCT lower(all_colors.color)
        FROM unnest(coalesce(l.colors, ARRAY[]::text[]) || coalesce(f.colors, ARRAY[]::text[])) AS all_colors(color)
      )) INTO v_union;
      v_color := CASE WHEN v_union = 0 THEN 0 ELSE v_intersection::numeric / v_union END;

      v_score := 0.25 + (0.25 * v_semantic) + (0.20 * v_name) +
                 (0.15 * v_location) + (0.10 * v_date) + (0.05 * v_color);
      IF v_score < 0.3 THEN CONTINUE; END IF;

      v_explanation := ARRAY['Category matches exactly'];
      IF v_semantic >= 0.8 THEN v_explanation := array_append(v_explanation, 'Description is very similar');
      ELSIF v_semantic >= 0.5 THEN
        v_explanation := array_append(v_explanation, CASE WHEN v_source = 'embedding' THEN 'Description is somewhat similar' ELSE 'Description shares key words' END);
      END IF;
      IF v_name >= 0.5 THEN v_explanation := array_append(v_explanation, 'Name or brand is similar (' || round(v_name * 100)::text || '%)');
      END IF;
      IF v_location = 1 THEN v_explanation := array_append(v_explanation, 'Found at the same location');
      ELSIF v_location = 0.5 THEN v_explanation := array_append(v_explanation, 'Found in the same campus zone');
      END IF;
      IF v_color = 1 THEN v_explanation := array_append(v_explanation, 'Colors match');
      ELSIF v_color > 0 THEN v_explanation := array_append(v_explanation, 'Some colors match');
      END IF;
      IF v_date >= 0.8 THEN v_explanation := array_append(v_explanation, 'Found close to the date you lost it'); END IF;

      v_breakdown := jsonb_build_object(
        'signals', jsonb_build_object('category', 1, 'semantic', v_semantic, 'name', v_name, 'location', v_location, 'date', v_date, 'color', v_color),
        'weights', jsonb_build_object('category', 0.25, 'semantic', 0.25, 'name', 0.20, 'location', 0.15, 'date', 0.10, 'color', 0.05),
        'explanation', to_jsonb(v_explanation),
        'semantic_source', v_source
      );
      SELECT EXISTS(SELECT 1 FROM public."Recommendation" r WHERE r.lost_item_id=l.id AND r.found_item_id=f.id) INTO v_existing;
      INSERT INTO public."Recommendation"(lost_item_id, found_item_id, score, score_breakdown)
      VALUES (l.id, f.id, v_score, v_breakdown)
      ON CONFLICT (lost_item_id, found_item_id)
      DO UPDATE SET score=EXCLUDED.score, score_breakdown=EXCLUDED.score_breakdown;
      v_matched_ids := array_append(v_matched_ids, f.id);
      v_matches := v_matches + 1;

      IF NOT v_existing AND v_new_notifications < 3 THEN
        INSERT INTO public."Notification"(user_id, type, title, body, link)
        VALUES (l.user_id, 'MATCH_FOUND', 'New match found',
          format('"%s" may be your "%s" (%s%% match).', f.name, l.name, round(v_score * 100)),
          '/recommendations');
        v_new_notifications := v_new_notifications + 1;
      END IF;
    END LOOP;

    DELETE FROM public."Recommendation" r
      WHERE r.lost_item_id = l.id
        AND NOT (r.found_item_id = ANY(v_matched_ids));
    RETURN jsonb_build_object('matches', v_matches);
  END IF;

  SELECT i.*, loc.zone AS location_zone
    INTO f
    FROM public."FoundItem" i
    LEFT JOIN public."CampusLocation" loc ON loc.id=i.location_id
    WHERE i.id=p_id;
  IF NOT FOUND OR f.status <> 'ACTIVE' THEN
    RETURN jsonb_build_object('matched', 0, 'skipped', true);
  END IF;

  FOR lost_row IN
    SELECT i.*, loc.zone AS location_zone
    FROM public."LostItem" i
    LEFT JOIN public."CampusLocation" loc ON loc.id=i.location_id
    WHERE i.category=f.category
      AND i.status='ACTIVE'
      AND i.user_id <> f.user_id
      AND i.lost_at BETWEEN f.found_at - interval '30 days' AND f.found_at + interval '30 days'
  LOOP
    l := lost_row;
    v_name := greatest(0, least(1, extensions.similarity(
      lower(concat_ws(' ', l.name, coalesce(l.brand, ''))),
      lower(concat_ws(' ', f.name, coalesce(f.brand, '')))
    )));
    v_desc := greatest(0, least(1, extensions.similarity(
      lower(coalesce(l.description, '')), lower(coalesce(f.public_description, ''))
    )));
    IF l.embedding IS NOT NULL AND f.embedding IS NOT NULL THEN
      v_semantic := greatest(0, least(1, 1 - (l.embedding <=> f.embedding)));
      v_source := 'embedding';
    ELSE
      v_semantic := v_desc;
      v_source := 'trigram';
    END IF;
    v_location := CASE
      WHEN l.location_id=f.location_id THEN 1
      WHEN l.location_zone IS NOT NULL AND l.location_zone=f.location_zone THEN 0.5
      ELSE 0
    END;
    v_date := greatest(0, 1 - abs(extract(epoch FROM (l.lost_at - f.found_at))) / 86400 / 30);
    SELECT count(DISTINCT lower(lc.color)) INTO v_intersection
      FROM unnest(coalesce(l.colors, ARRAY[]::text[])) AS lc(color)
      WHERE EXISTS (SELECT 1 FROM unnest(coalesce(f.colors, ARRAY[]::text[])) AS fc(color)
                    WHERE lower(fc.color) = lower(lc.color));
    SELECT cardinality(array(
      SELECT DISTINCT lower(all_colors.color)
      FROM unnest(coalesce(l.colors, ARRAY[]::text[]) || coalesce(f.colors, ARRAY[]::text[])) AS all_colors(color)
    )) INTO v_union;
    v_color := CASE WHEN v_union=0 THEN 0 ELSE v_intersection::numeric / v_union END;
    v_score := 0.25 + (0.25 * v_semantic) + (0.20 * v_name) +
               (0.15 * v_location) + (0.10 * v_date) + (0.05 * v_color);
    IF v_score < 0.3 THEN CONTINUE; END IF;

    v_explanation := ARRAY['Category matches exactly'];
    IF v_semantic >= 0.8 THEN v_explanation := array_append(v_explanation, 'Description is very similar');
    ELSIF v_semantic >= 0.5 THEN
      v_explanation := array_append(v_explanation, CASE WHEN v_source='embedding' THEN 'Description is somewhat similar' ELSE 'Description shares key words' END);
    END IF;
    IF v_name >= 0.5 THEN v_explanation := array_append(v_explanation, 'Name or brand is similar (' || round(v_name * 100)::text || '%)'); END IF;
    IF v_location=1 THEN v_explanation := array_append(v_explanation, 'Found at the same location');
    ELSIF v_location=0.5 THEN v_explanation := array_append(v_explanation, 'Found in the same campus zone'); END IF;
    IF v_color=1 THEN v_explanation := array_append(v_explanation, 'Colors match');
    ELSIF v_color>0 THEN v_explanation := array_append(v_explanation, 'Some colors match'); END IF;
    IF v_date>=0.8 THEN v_explanation := array_append(v_explanation, 'Found close to the date you lost it'); END IF;
    v_breakdown := jsonb_build_object(
      'signals', jsonb_build_object('category',1,'semantic',v_semantic,'name',v_name,'location',v_location,'date',v_date,'color',v_color),
      'weights', jsonb_build_object('category',0.25,'semantic',0.25,'name',0.20,'location',0.15,'date',0.10,'color',0.05),
      'explanation',to_jsonb(v_explanation),'semantic_source',v_source
    );
    SELECT EXISTS(SELECT 1 FROM public."Recommendation" r WHERE r.lost_item_id=l.id AND r.found_item_id=f.id) INTO v_existing;
    INSERT INTO public."Recommendation"(lost_item_id,found_item_id,score,score_breakdown)
    VALUES (l.id,f.id,v_score,v_breakdown)
    ON CONFLICT (lost_item_id,found_item_id)
    DO UPDATE SET score=EXCLUDED.score,score_breakdown=EXCLUDED.score_breakdown;
    v_matched_ids := array_append(v_matched_ids,l.id);
    IF NOT (l.user_id = ANY(v_notified_users)) THEN
      v_notified_users := array_append(v_notified_users,l.user_id);
      IF NOT v_existing THEN
        INSERT INTO public."Notification"(user_id,type,title,body,link)
        VALUES (l.user_id,'MATCH_FOUND','New match found',
          format('"%s" may be your "%s" (%s%% match).',f.name,l.name,round(v_score*100)),
          '/recommendations');
      END IF;
    END IF;
  END LOOP;

  DELETE FROM public."Recommendation" r
    WHERE r.found_item_id=f.id
      AND NOT (r.lost_item_id = ANY(v_matched_ids));

  FOR lost_row IN
    SELECT DISTINCT i.user_id
    FROM public."LostItem" i
    WHERE i.category=f.category AND i.status='ACTIVE'
      AND i.user_id <> f.user_id
      AND NOT (i.user_id = ANY(v_notified_users))
  LOOP
    INSERT INTO public."Notification"(user_id,type,title,body,link)
    VALUES (lost_row.user_id,'CATEGORY_ALERT','New item in a category you reported',
      format('A new found item was added: "%s".',f.name),'/browse');
    v_alerts := v_alerts + 1;
  END LOOP;

  RETURN jsonb_build_object('matched', cardinality(v_notified_users), 'categoryAlerts', v_alerts);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_item_matches(text, text) FROM PUBLIC, anon, authenticated;
