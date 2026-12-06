// Drizzle schema for this space: the study organizer's tables.
// The summarize/media tools are stateless (files live in the browser);
// only user-entered study records persist here.

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const subjects = sqliteTable("subjects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  color: text("color").notNull().default("#0f766e"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  subjectId: integer("subject_id").references(() => subjects.id),
  title: text("title").notNull(),
  kind: text("kind", {
    enum: ["assignment", "quiz", "project", "exam", "other"],
  })
    .notNull()
    .default("assignment"),
  dueDate: text("due_date").notNull(), // local calendar date, YYYY-MM-DD
  dueTime: text("due_time"), // optional HH:MM text
  notes: text("notes"),
  done: integer("done", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const grades = sqliteTable("grades", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  label: text("label").notNull(),
  score: real("score").notNull(),
  maxScore: real("max_score").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
