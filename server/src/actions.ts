// Actions for this artifact.
//
// - summarizeText: server-side model inference over text the client extracted
//   from an uploaded file (PDF/Word/Excel/PowerPoint/text). Returns a summary,
//   a cleaned-up version, and a structured outline the client turns into
//   generated documents (PDF / DOCX / PPTX / TXT / MD / HTML).
// - Study organizer: subjects, deadline tasks, and grades persisted in ctx.db.
//   Everything else in the app (converter, media tools) runs client-side with
//   browser Web APIs — actions have no shell/ffmpeg access.

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const okResponse = z.object({ ok: z.literal(true) });

const subjectShape = z.object({
  id: z.number(),
  name: z.string(),
  color: z.string(),
});

const taskShape = z.object({
  id: z.number(),
  subjectId: z.number().nullable(),
  title: z.string(),
  kind: z.enum(["assignment", "quiz", "project", "exam", "other"]),
  dueDate: z.string(),
  dueTime: z.string().nullable(),
  notes: z.string().nullable(),
  done: z.boolean(),
});

const gradeShape = z.object({
  id: z.number(),
  subjectId: z.number(),
  label: z.string(),
  score: z.number(),
  maxScore: z.number(),
});

const summaryResponse = z.object({
  title: z.string(),
  summary: z.string(),
  cleaned: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      bullets: z.array(z.string()),
    }),
  ),
});

export const Actions = {
  summarizeText: defineAction({
    description:
      "Summarizes and tidies text extracted from an uploaded file, and returns a structured outline for generating new documents from it.",
    request: z.object({
      text: z.string().min(1).max(60000),
      lang: z.enum(["ar", "en"]),
      sourceName: z.string().max(200).optional(),
    }),
    response: summaryResponse,
    async handler(ctx, args): Promise<z.infer<typeof summaryResponse>> {
      const langName = args.lang === "ar" ? "Arabic" : "English";
      const prompt = [
        `You are given the extracted text of a document${args.sourceName ? ` named "${args.sourceName}"` : ""}.`,
        `Write everything in ${langName}.`,
        "Produce:",
        "1. title: a short, clear title for the document.",
        "2. summary: a faithful summary capturing the main points, in flowing prose (a few paragraphs at most).",
        "3. cleaned: the document's content rewritten in a tidy, well-organized form — clear headings where they help, consistent formatting, no extraction noise, no duplicated lines, no page-number artifacts. Keep all substantive content; do not invent facts that are not in the text.",
        "4. sections: an outline of 3 to 10 sections; each section has a heading and 2 to 6 short bullet points with the key ideas. This outline will be turned into presentation slides and documents, so make headings slide-worthy and bullets concise.",
        "",
        "DOCUMENT TEXT:",
        args.text,
      ].join("\n");
      const result = await ctx.inference.complete(prompt, {
        schema: summaryResponse,
      });
      return result;
    },
  }),

  listStudy: defineAction({
    description:
      "Lists all study subjects, deadline tasks (by due date), and grades for the study organizer.",
    request: z.object({}),
    response: z.object({
      subjects: z.array(subjectShape),
      tasks: z.array(taskShape),
      grades: z.array(gradeShape),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [subjectRows, taskRows, gradeRows] = await Promise.all([
        db.select().from(schema.subjects).orderBy(asc(schema.subjects.id)),
        db
          .select()
          .from(schema.tasks)
          .orderBy(asc(schema.tasks.dueDate), asc(schema.tasks.id)),
        db.select().from(schema.grades).orderBy(desc(schema.grades.id)),
      ]);
      return {
        subjects: subjectRows.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
        })),
        tasks: taskRows.map((t) => ({
          id: t.id,
          subjectId: t.subjectId,
          title: t.title,
          kind: t.kind,
          dueDate: t.dueDate,
          dueTime: t.dueTime,
          notes: t.notes,
          done: t.done,
        })),
        grades: gradeRows.map((g) => ({
          id: g.id,
          subjectId: g.subjectId,
          label: g.label,
          score: g.score,
          maxScore: g.maxScore,
        })),
      };
    },
  }),

  addSubject: defineAction({
    description: "Adds a study subject with a name and a color.",
    request: z.object({
      name: z.string().trim().min(1).max(80),
      color: z.string().max(20).default("#0f766e"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.subjects)
        .values({ name: args.name, color: args.color })
        .returning({ id: schema.subjects.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addSubject: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteSubject: defineAction({
    description:
      "Deletes a study subject together with its tasks and grades.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.grades)
        .where(eq(schema.grades.subjectId, args.id));
      await db.delete(schema.tasks).where(eq(schema.tasks.subjectId, args.id));
      await db.delete(schema.subjects).where(eq(schema.subjects.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addTask: defineAction({
    description:
      "Adds a deadline task (assignment, quiz, project, exam) with a due date.",
    request: z.object({
      subjectId: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(1).max(160),
      kind: z
        .enum(["assignment", "quiz", "project", "exam", "other"])
        .default("assignment"),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dueTime: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .nullable()
        .default(null),
      notes: z.string().max(500).nullable().default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.tasks)
        .values({
          subjectId: args.subjectId,
          title: args.title,
          kind: args.kind,
          dueDate: args.dueDate,
          dueTime: args.dueTime,
          notes: args.notes,
        })
        .returning({ id: schema.tasks.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addTask: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  setTaskDone: defineAction({
    description: "Marks a deadline task as done or not done.",
    request: z.object({
      id: z.number().int().positive(),
      done: z.boolean(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.tasks)
        .set({ done: args.done })
        .where(eq(schema.tasks.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTask: defineAction({
    description: "Deletes a deadline task.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tasks).where(eq(schema.tasks.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addGrade: defineAction({
    description: "Adds a grade (score out of a maximum) for a subject.",
    request: z.object({
      subjectId: z.number().int().positive(),
      label: z.string().trim().min(1).max(120),
      score: z.number().min(0).max(100000),
      maxScore: z.number().positive().max(100000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.grades)
        .values({
          subjectId: args.subjectId,
          label: args.label,
          score: args.score,
          maxScore: args.maxScore,
        })
        .returning({ id: schema.grades.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addGrade: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteGrade: defineAction({
    description: "Deletes a grade.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.grades).where(eq(schema.grades.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
