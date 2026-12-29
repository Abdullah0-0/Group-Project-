CREATE OR REPLACE FUNCTION public.publish_notification_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM pg_notify(
    'new_notification',
    json_build_object('id', NEW.id, 'user_id', NEW.user_id)::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_publish_notification_insert ON public."Notification";
CREATE TRIGGER trg_publish_notification_insert
AFTER INSERT ON public."Notification"
FOR EACH ROW EXECUTE FUNCTION public.publish_notification_insert();

REVOKE EXECUTE ON FUNCTION public.publish_notification_insert() FROM PUBLIC, anon, authenticated;
