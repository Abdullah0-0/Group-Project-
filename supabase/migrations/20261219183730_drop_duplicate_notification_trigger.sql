-- The original queues/job migration already installs Notification_notify_insert.
-- Remove the later duplicate trigger so each notification is published only once.
DROP TRIGGER IF EXISTS trg_publish_notification_insert ON public."Notification";
DROP FUNCTION IF EXISTS public.publish_notification_insert();
