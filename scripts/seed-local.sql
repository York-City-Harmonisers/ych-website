-- Made-up people for local development only. Run it with:
-- npx wrangler d1 execute ych-members --local --file scripts/seed-local.sql
INSERT INTO members (email, name, is_admin) VALUES
  ('admin@example.com', 'Alex Admin', 1),
  ('member@example.com', 'Morgan Member', 0)
ON CONFLICT (email) DO UPDATE SET name = excluded.name, is_admin = excluded.is_admin;

-- Made-up songs and files. The files' contents aren't in the database, so to
-- play one, put any MP3 in your local file storage under its r2_key:
-- npx wrangler r2 object put ych-members-files/seed-lantern-bb-mix --local --file some.mp3
INSERT INTO songs (id, title, credit, notes, is_current) VALUES
  ('seed-lantern', 'Lantern on the Ouse', 'arr. Robin Example', 'Sing the last chorus twice.', 1),
  ('seed-kettle', 'The Kettle''s Lament', NULL, NULL, 1),
  ('seed-snow', 'Noël in November', 'Sam Sample', NULL, 0)
ON CONFLICT (id) DO NOTHING;
INSERT INTO files (id, song_id, kind, part, position, label, group_name, r2_key, file_name, content_type, size_bytes) VALUES
  ('seed-lantern-bb-mix', 'seed-lantern', 'track', 'Full mix', 1, NULL, 'Bb major (chorus key)', 'seed-lantern-bb-mix', 'Lantern - full mix.mp3', 'audio/mpeg', 1000000),
  ('seed-lantern-bb-lead', 'seed-lantern', 'track', 'Lead', 2, 'predominant', 'Bb major (chorus key)', 'seed-lantern-bb-lead', 'Lantern - lead.mp3', 'audio/mpeg', 1000000),
  ('seed-lantern-a-mix', 'seed-lantern', 'track', 'Full mix', 3, NULL, 'A major', 'seed-lantern-a-mix', 'Lantern in A - full mix.mp3', 'audio/mpeg', 1000000),
  ('seed-lantern-score', 'seed-lantern', 'score', NULL, 4, 'Full score', NULL, 'seed-lantern-score', 'Lantern.pdf', 'application/pdf', 100000),
  ('seed-snow-bass', 'seed-snow', 'track', 'Bass', 1, NULL, NULL, 'seed-snow-bass', 'Noël "bass" 🎵.mp3', 'audio/mpeg', 1000000),
  ('seed-recording', NULL, 'recording', NULL, 1, 'Warm-up and Lantern', '2026-04-28', 'seed-recording', 'Rehearsal.mp3', 'audio/mpeg', 1000000),
  ('seed-document', NULL, 'document', NULL, 1, 'Concert day checklist', NULL, 'seed-document', 'Checklist.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 100000)
ON CONFLICT (id) DO NOTHING;
