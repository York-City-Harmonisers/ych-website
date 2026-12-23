-- Made-up people for local development only. Run it with:
-- npx wrangler d1 execute ych-members --local --file scripts/seed-local.sql
INSERT INTO members (email, name, is_admin) VALUES
  ('admin@example.com', 'Alex Admin', 1),
  ('member@example.com', 'Morgan Member', 0)
ON CONFLICT (email) DO UPDATE SET name = excluded.name, is_admin = excluded.is_admin;
