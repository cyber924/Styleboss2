PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS milo_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '새 대화',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_milo_conversations_user_updated
  ON milo_conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS milo_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES milo_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_milo_messages_conversation
  ON milo_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS milo_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  conversation_id TEXT REFERENCES milo_conversations(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_milo_tasks_user_created
  ON milo_tasks(user_id, created_at DESC);

ALTER TABLE inquiries ADD COLUMN admin_reply TEXT;
ALTER TABLE inquiries ADD COLUMN replied_at TEXT;
ALTER TABLE inquiries ADD COLUMN replied_by TEXT REFERENCES users(id);
