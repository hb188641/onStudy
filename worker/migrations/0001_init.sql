-- Same tables and columns as the Flask app's SQLite database after all of its in-place migrations.
CREATE TABLE IF NOT EXISTS units(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '역사',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  guide_json TEXT,
  topics_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS quiz_sets(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL,
  unit_ids TEXT NOT NULL,
  title TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS questions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_set_id INTEGER NOT NULL REFERENCES quiz_sets(id) ON DELETE CASCADE,
  unit_id INTEGER,
  position INTEGER NOT NULL,
  type TEXT NOT NULL,
  topic TEXT NOT NULL,
  question TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  prompts_json TEXT NOT NULL,
  answer_json TEXT NOT NULL,
  explanation TEXT NOT NULL,
  evidence TEXT NOT NULL,
  difficulty INTEGER DEFAULT 2,
  excluded INTEGER NOT NULL DEFAULT 0,
  unit_revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS attempts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  user_answer_json TEXT NOT NULL,
  is_correct INTEGER NOT NULL,
  feedback TEXT,
  answered_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts_archive(
  id INT, question_id INT, user_answer_json TEXT, is_correct INT, feedback TEXT, answered_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_calls(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  kind TEXT,
  username TEXT NOT NULL DEFAULT '',
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'succeeded',
  reserved_tokens INTEGER NOT NULL DEFAULT 0,
  started REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_events(bucket TEXT NOT NULL, occurred REAL NOT NULL);
CREATE TABLE IF NOT EXISTS operation_locks(key TEXT PRIMARY KEY, token TEXT NOT NULL, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_key TEXT NOT NULL, payload_hash TEXT NOT NULL,
  status TEXT NOT NULL, result TEXT, http_status INTEGER, created REAL NOT NULL,
  UNIQUE(owner, request_key)
);
CREATE INDEX IF NOT EXISTS idx_q_set ON questions(quiz_set_id);
CREATE INDEX IF NOT EXISTS idx_q_unit ON questions(unit_id);
CREATE INDEX IF NOT EXISTS idx_a_q ON attempts(question_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_attempt_once ON attempts(question_id);
CREATE INDEX IF NOT EXISTS idx_calls_day ON ai_calls(day);
CREATE INDEX IF NOT EXISTS idx_calls_user ON ai_calls(username);
CREATE INDEX IF NOT EXISTS idx_units_owner ON units(owner);
CREATE INDEX IF NOT EXISTS idx_qs_owner ON quiz_sets(owner);
CREATE INDEX IF NOT EXISTS idx_rate_bucket ON rate_events(bucket, occurred);
