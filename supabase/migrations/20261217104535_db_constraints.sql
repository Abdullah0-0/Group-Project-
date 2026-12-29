-- Constraints Prisma cannot express. Apply once after `prisma migrate dev` / `prisma migrate deploy`:
--   npm run db:constraints
-- Idempotent: safe to run repeatedly. (Spec section 3: enforced at the database layer.)

-- ADMIN is a separate elevation: an admin holds no other role.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS user_admin_is_exclusive;
ALTER TABLE "User" ADD CONSTRAINT user_admin_is_exclusive
  CHECK (NOT ('ADMIN'::"Role" = ANY (roles)) OR cardinality(roles) = 1);

-- A super-admin must be an admin.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS user_super_admin_is_admin;
ALTER TABLE "User" ADD CONSTRAINT user_super_admin_is_admin
  CHECK (NOT is_super_admin OR 'ADMIN'::"Role" = ANY (roles));

-- The super-admin cannot be demoted, deactivated or deleted, by the app or by hand.
CREATE OR REPLACE FUNCTION prevent_super_admin_demotion() RETURNS trigger AS $$
BEGIN
  IF OLD.is_super_admin THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'The super-admin account cannot be deleted';
    END IF;
    IF NEW.is_super_admin IS NOT TRUE OR NOT ('ADMIN'::"Role" = ANY (NEW.roles)) OR NEW.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'The super-admin account cannot be demoted or deactivated';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS user_protect_super_admin ON "User";
CREATE TRIGGER user_protect_super_admin BEFORE UPDATE OR DELETE ON "User"
  FOR EACH ROW EXECUTE FUNCTION prevent_super_admin_demotion();

-- Pre-existing rows must already satisfy the rules, otherwise ADD CONSTRAINT above fails loudly (which is what we want).
