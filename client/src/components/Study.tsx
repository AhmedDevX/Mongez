import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import { api, type ApiResponse } from "../api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { ErrorNote, useApp } from "./ui";

const FIELDS = actionFields<typeof Actions>();

type StudyData = ApiResponse<typeof api, "listStudy">;
type Task = StudyData["tasks"][number];
type TaskKind = Task["kind"];

const SUBJECT_COLORS = ["#0f766e", "#f0562f", "#e9a13b", "#2563eb", "#9333ea", "#db2777", "#059669", "#64748b"];
const KINDS: TaskKind[] = ["assignment", "quiz", "project", "exam", "other"];

function todayStr(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function daysUntil(dateStr: string): number {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export function Study() {
  const { t, lang } = useApp();
  const queryClient = useQueryClient();
  const study = useQuery({ queryKey: ["study"], queryFn: () => api.listStudy({}) });

  const [subjectName, setSubjectName] = useState("");
  const [subjectColor, setSubjectColor] = useState(SUBJECT_COLORS[0] ?? "#0f766e");
  const [subjectError, setSubjectError] = useState("");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskSubject, setTaskSubject] = useState<string>("");
  const [taskKind, setTaskKind] = useState<TaskKind>("assignment");
  const [taskDate, setTaskDate] = useState(todayStr());
  const [taskTime, setTaskTime] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [taskError, setTaskError] = useState("");

  const [gradeSubject, setGradeSubject] = useState<string>("");
  const [gradeLabel, setGradeLabel] = useState("");
  const [gradeScore, setGradeScore] = useState("");
  const [gradeMax, setGradeMax] = useState("");
  const [gradeError, setGradeError] = useState("");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["study"] });

  const addSubject = useMutation({
    mutationFn: async () => await api.addSubject({ name: subjectName.trim(), color: subjectColor }),
    onSuccess: () => {
      setSubjectName("");
      invalidate();
    },
    onError: () => setSubjectError(t.common.error),
  });
  const deleteSubject = useMutation({
    mutationFn: async (id: number) => await api.deleteSubject({ id }),
    onSuccess: invalidate,
    onError: () => setSubjectError(t.common.error),
  });
  const addTask = useMutation({
    mutationFn: async () =>
      await api.addTask({
        subjectId: taskSubject ? parseInt(taskSubject, 10) : null,
        title: taskTitle.trim(),
        kind: taskKind,
        dueDate: taskDate,
        dueTime: taskTime || null,
        notes: taskNotes.trim() || null,
      }),
    onSuccess: () => {
      setTaskTitle("");
      setTaskNotes("");
      setTaskTime("");
      invalidate();
    },
    onError: () => setTaskError(t.common.error),
  });
  const setDone = useMutation({
    mutationFn: async (args: { id: number; done: boolean }) => await api.setTaskDone(args),
    onSuccess: invalidate,
  });
  const deleteTask = useMutation({
    mutationFn: async (id: number) => await api.deleteTask({ id }),
    onSuccess: invalidate,
  });
  const addGrade = useMutation({
    mutationFn: async () =>
      await api.addGrade({
        subjectId: parseInt(gradeSubject, 10),
        label: gradeLabel.trim(),
        score: parseFloat(gradeScore),
        maxScore: parseFloat(gradeMax),
      }),
    onSuccess: () => {
      setGradeLabel("");
      setGradeScore("");
      setGradeMax("");
      invalidate();
    },
    onError: () => setGradeError(t.common.error),
  });
  const deleteGrade = useMutation({
    mutationFn: async (id: number) => await api.deleteGrade({ id }),
    onSuccess: invalidate,
  });

  const subjects = study.data?.subjects ?? [];
  const tasks = useMemo(() => {
    const rows = study.data?.tasks ?? [];
    return [...rows].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [study.data]);
  const grades = study.data?.grades ?? [];
  const subjectById = useMemo(() => {
    const map = new Map<number, StudyData["subjects"][number]>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const submitSubject = (e: FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim()) {
      setSubjectError(t.study.subjectName);
      return;
    }
    setSubjectError("");
    addSubject.mutate();
  };
  const submitTask = (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setTaskError(t.study.taskTitle);
      return;
    }
    if (!taskDate) {
      setTaskError(t.study.dueDate);
      return;
    }
    setTaskError("");
    addTask.mutate();
  };
  const submitGrade = (e: FormEvent) => {
    e.preventDefault();
    if (!gradeSubject) {
      setGradeError(t.study.pickSubjectFirst);
      return;
    }
    if (!gradeLabel.trim() || gradeScore === "" || gradeMax === "") {
      setGradeError(t.study.gradeLabel);
      return;
    }
    setGradeError("");
    addGrade.mutate();
  };

  const dueLabel = (task: Task): { text: string; urgent: boolean } => {
    const diff = daysUntil(task.dueDate);
    if (task.done) return { text: t.study.done, urgent: false };
    if (diff < 0) return { text: `${t.study.overdue} · ${task.dueDate}`, urgent: true };
    if (diff === 0) return { text: t.study.today, urgent: true };
    if (diff === 1) return { text: t.study.tomorrow, urgent: true };
    return { text: `${diff} ${t.study.daysLeft} · ${task.dueDate}`, urgent: diff <= 3 };
  };

  const dateLocale = lang === "ar" ? "ar-EG" : "en-GB";

  return (
    <div className="flex flex-col gap-5">
      {/* Subjects */}
      <section className="surface-card p-4">
        <h3 className="font-heading text-lg font-extrabold">{t.study.subjects}</h3>
        {subjects.length === 0 ? (
          <p className="mt-2" style={{ color: "var(--dim)" }}>
            {t.study.noSubjects}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {subjects.map((s) => (
              <span
                key={s.id}
                className="flex items-center gap-2 rounded-full px-3 py-1.5 font-bold"
                style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
              >
                <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                {s.name}
                <button
                  type="button"
                  aria-label={`${t.common.remove} ${s.name}`}
                  title={t.study.deleteSubjectConfirm}
                  onClick={() => deleteSubject.mutate(s.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-full"
                  style={{ color: "var(--accent-2)" }}
                >
                  <Trash2 size={15} />
                </button>
              </span>
            ))}
          </div>
        )}
        <form onSubmit={submitSubject} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            {...FIELDS.addSubject.name}
            className="field min-w-40 flex-1"
            placeholder={t.study.subjectName}
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            aria-label={t.study.subjectName}
          />
          <div className="flex gap-1.5" role="radiogroup" aria-label={t.theme}>
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={subjectColor === c}
                aria-label={c}
                className="h-8 w-8 rounded-full"
                style={{
                  background: c,
                  outline: subjectColor === c ? "3px solid var(--accent)" : "none",
                  outlineOffset: 2,
                }}
                onClick={() => setSubjectColor(c)}
              />
            ))}
          </div>
          <button type="submit" className="btn-accent flex items-center gap-1" disabled={addSubject.isPending}>
            <Plus size={17} />
            {t.study.addSubject}
          </button>
        </form>
        <ErrorNote>{subjectError}</ErrorNote>
      </section>

      {/* Tasks */}
      <section className="surface-card p-4">
        <h3 className="font-heading text-lg font-extrabold">{t.study.tasks}</h3>
        {tasks.length === 0 ? (
          <p className="mt-2" style={{ color: "var(--dim)" }}>
            {t.study.noTasks}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {tasks.map((task) => {
              const due = dueLabel(task);
              const subj = task.subjectId != null ? subjectById.get(task.subjectId) : undefined;
              return (
                <li
                  key={task.id}
                  className="surface-soft flex items-center gap-3 px-3 py-2.5"
                  style={task.done ? { opacity: 0.55 } : undefined}
                >
                  <button
                    type="button"
                    aria-label={`${t.study.done}: ${task.title}`}
                    aria-pressed={task.done}
                    onClick={() => setDone.mutate({ id: task.id, done: !task.done })}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                    style={{
                      background: task.done ? "var(--accent)" : "var(--surface)",
                      color: task.done ? "var(--on-accent)" : "var(--dim)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <Check size={17} />
                  </button>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate font-bold"
                      style={task.done ? { textDecoration: "line-through" } : undefined}
                    >
                      {task.title}
                    </span>
                    <span className="block text-sm" style={{ color: "var(--dim)" }}>
                      {t.study.kinds[task.kind]}
                      {subj ? ` · ${subj.name}` : ""}
                      {task.dueTime ? ` · ${task.dueTime}` : ""}
                      {task.notes ? ` · ${task.notes}` : ""}
                    </span>
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold"
                    style={{
                      background: due.urgent ? "var(--accent-2)" : "var(--surface)",
                      color: due.urgent ? "#ffffff" : "var(--dim)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {due.text}
                  </span>
                  <button
                    type="button"
                    aria-label={`${t.common.remove} ${task.title}`}
                    onClick={() => deleteTask.mutate(task.id)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                    style={{ color: "var(--accent-2)" }}
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={submitTask} className="mt-4 grid grid-cols-2 gap-2">
          <input
            {...FIELDS.addTask.title}
            className="field col-span-2"
            placeholder={t.study.taskTitle}
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            aria-label={t.study.taskTitle}
          />
          <select
            className="field"
            value={taskSubject}
            onChange={(e) => setTaskSubject(e.target.value)}
            aria-label={t.study.subject}
          >
            <option value="">{t.study.noSubject}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="field"
            value={taskKind}
            onChange={(e) => setTaskKind(e.target.value as TaskKind)}
            aria-label={t.study.kind}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t.study.kinds[k]}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="field"
            value={taskDate}
            onChange={(e) => setTaskDate(e.target.value)}
            aria-label={t.study.dueDate}
          />
          <input
            type="time"
            className="field"
            value={taskTime}
            onChange={(e) => setTaskTime(e.target.value)}
            aria-label={t.study.dueTime}
          />
          <input
            {...FIELDS.addTask.notes}
            className="field col-span-2"
            placeholder={t.study.notes}
            value={taskNotes}
            onChange={(e) => setTaskNotes(e.target.value)}
            aria-label={t.study.notes}
          />
          <button type="submit" className="btn-accent col-span-2 flex items-center justify-center gap-1" disabled={addTask.isPending}>
            <Plus size={17} />
            {t.study.addTask}
          </button>
        </form>
        <ErrorNote>{taskError}</ErrorNote>
      </section>

      {/* Grades */}
      <section className="surface-card p-4">
        <h3 className="font-heading text-lg font-extrabold">{t.study.grades}</h3>
        {subjects.map((s) => {
          const own = grades.filter((g) => g.subjectId === s.id);
          const pct = own.length
            ? own.reduce((sum, g) => sum + (g.score / g.maxScore) * 100, 0) / own.length
            : null;
          return (
            <div key={s.id} className="mt-3">
              <p className="flex items-center gap-2 font-bold">
                <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                {s.name}
                {pct != null ? (
                  <span className="text-sm" style={{ color: "var(--dim)" }}>
                    {t.study.average}: {pct.toFixed(0)}%
                  </span>
                ) : null}
              </p>
              {own.length === 0 ? (
                <p className="mt-1 text-sm" style={{ color: "var(--dim)" }}>
                  {t.study.noGrades}
                </p>
              ) : (
                <ul className="mt-1 flex flex-col gap-1.5">
                  {own.map((g) => (
                    <li key={g.id} className="surface-soft flex items-center gap-3 px-3 py-2">
                      <span className="flex-1 font-semibold">{g.label}</span>
                      <span className="font-bold">
                        {g.score} / {g.maxScore}
                      </span>
                      <span className="text-sm" style={{ color: "var(--dim)" }}>
                        {((g.score / g.maxScore) * 100).toFixed(0)}%
                      </span>
                      <button
                        type="button"
                        aria-label={`${t.common.remove} ${g.label}`}
                        onClick={() => deleteGrade.mutate(g.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-full"
                        style={{ color: "var(--accent-2)" }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <form onSubmit={submitGrade} className="mt-4 grid grid-cols-2 gap-2">
          <select
            className="field col-span-2"
            value={gradeSubject}
            onChange={(e) => setGradeSubject(e.target.value)}
            aria-label={t.study.subject}
          >
            <option value="">{t.study.subject}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            {...FIELDS.addGrade.label}
            className="field col-span-2"
            placeholder={t.study.gradeLabel}
            value={gradeLabel}
            onChange={(e) => setGradeLabel(e.target.value)}
            aria-label={t.study.gradeLabel}
          />
          <input
            {...FIELDS.addGrade.score}
            type="number"
            inputMode="decimal"
            className="field"
            placeholder={t.study.score}
            value={gradeScore}
            onChange={(e) => setGradeScore(e.target.value)}
            aria-label={t.study.score}
          />
          <input
            {...FIELDS.addGrade.maxScore}
            type="number"
            inputMode="decimal"
            className="field"
            placeholder={t.study.maxScore}
            value={gradeMax}
            onChange={(e) => setGradeMax(e.target.value)}
            aria-label={t.study.maxScore}
          />
          <button type="submit" className="btn-accent col-span-2 flex items-center justify-center gap-1" disabled={addGrade.isPending}>
            <Plus size={17} />
            {t.study.addGrade}
          </button>
        </form>
        <ErrorNote>{gradeError}</ErrorNote>
        <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>
          {new Date().toLocaleDateString(dateLocale)}
        </p>
      </section>
    </div>
  );
}
