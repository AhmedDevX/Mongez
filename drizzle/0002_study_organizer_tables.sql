DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#0f766e',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER REFERENCES subjects(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'assignment',
  due_date TEXT NOT NULL,
  due_time TEXT,
  notes TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  label TEXT NOT NULL,
  score REAL NOT NULL,
  max_score REAL NOT NULL,
  created_at INTEGER NOT NULL
);
