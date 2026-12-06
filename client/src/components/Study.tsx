import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { ErrorNote, useApp } from "./ui";

// The study organizer lives entirely on the device (localStorage), so it
// works the same in the browser and in the standalone APK with no server.

type TaskKind = "assignment" | "quiz" | "project" | "exam" | "other";

interface Subject {
  id: number;
  name: string;
  color: string;
}

interface TaskItem {
  id: number;
  subjectId: number | null;
  title: string;
  kind: TaskKind;
  dueDate: string;
  dueTime: string | null;
  notes: string | null;
  done: boolean;
}

interface Grade {
  id: number;
  subjectId: number;
  label: string;
  score: number;
  maxScore: number;
}

interface StudyStore {
  subjects: Subject[];
  tasks: TaskItem[];
  grades: Grade[];
  nextId: number;
}

const STORE_KEY = "mongez-study-v1";
const EMPTY_STORE: StudyStore = { subjects: [], tasks: [], grades: [], nextId: 1 };

function loadStore(): StudyStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return EMPTY_STORE;
    const parsed = JSON.parse(raw) as Partial<StudyStore>;
    return {
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      grades: Array.isArray(parsed.grades) ? parsed.grades : [],
      nextId: typeof parsed.nextId === "number" && parsed.nextId > 0 ? parsed.nextId : 1,
    };
  } catch {
    return EMPTY_STORE;
  }
}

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
  const [store, setStore] = useState<StudyStore>(loadStore);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      /* storage unavailable — data stays in memory for this session */
    }
  }, [store]);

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

  const subjects = store.subjects;
  const tasks = useMemo(() => {
    return [...store.tasks].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate) || a.id - b.id;
    });
  }, [store.tasks]);
  const grades = store.grades;
  const subjectById = useMemo(() => {
    const map = new Map<number, Subject>();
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
    setStore((s) => ({
      ...s,
      subjects: [...s.subjects, { id: s.nextId, name: subjectName.trim(), color: subjectColor }],
      nextId: s.nextId + 1,
    }));
    setSubjectName("");
  };

  const deleteSubject = (id: number) => {
    setStore((s) => ({
      ...s,
      subjects: s.subjects.filter((x) => x.id !== id),
      tasks: s.tasks.filter((x) => x.subjectId !== id),
      grades: s.grades.filter((x) => x.subjectId !== id),
    }));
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
    setStore((s) => ({
      ...s,
      tasks: [
        ...s.tasks,
        {
          id: s.nextId,
          subjectId: taskSubject ? parseInt(taskSubject, 10) : null,
          title: taskTitle.trim(),
          kind: taskKind,
          dueDate: taskDate,
          dueTime: taskTime || null,
          notes: taskNotes.trim() || null,
          done: false,
        },
      ],
      nextId: s.nextId + 1,
    }));
    setTaskTitle("");
    setTaskNotes("");
    setTaskTime("");
  };

  const toggleDone = (task: TaskItem) => {
    setStore((s) => ({
      ...s,
      tasks: s.tasks.map((x) => (x.id === task.id ? { ...x, done: !x.done } : x)),
    }));
  };

  const deleteTask = (id: number) => {
    setStore((s) => ({ ...s, tasks: s.tasks.filter((x) => x.id !== id) }));
  };

  const submitGrade = (e: FormEvent) => {
    e.preventDefault();
    if (!gradeSubject) {
      setGradeError(t.study.pickSubjectFirst);
      return;
    }
    const score = parseFloat(gradeScore);
    const maxScore = parseFloat(gradeMax);
    if (!gradeLabel.trim() || gradeScore === "" || gradeMax === "" || !(maxScore > 0) || Number.isNaN(score)) {
      setGradeError(t.study.gradeLabel);
      return;
    }
    setGradeError("");
    setStore((s) => ({
      ...s,
      grades: [
        ...s.grades,
        {
          id: s.nextId,
          subjectId: parseInt(gradeSubject, 10),
          label: gradeLabel.trim(),
          score,
          maxScore,
        },
      ],
      nextId: s.nextId + 1,
    }));
    setGradeLabel("");
    setGradeScore("");
    setGradeMax("");
  };

  const deleteGrade = (id: number) => {
    setStore((s) => ({ ...s, grades: s.grades.filter((x) => x.id !== id) }));
  };

  const dueLabel = (task: TaskItem): { text: string; urgent: boolean } => {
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
      <p className="text-sm font-semibold" style={{ color: "var(--dim)" }}>
        {t.study.localNote}
      </p>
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
                  onClick={() => deleteSubject(s.id)}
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
            className="field min-w-40 flex-1"
            placeholder={t.study.subjectName}
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            aria-label={t.study.subjectName}
            maxLength={80}
            required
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
          <button type="submit" className="btn-accent flex items-center gap-1">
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
                    onClick={() => toggleDone(task)}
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
                    onClick={() => deleteTask(task.id)}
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
            className="field col-span-2"
            placeholder={t.study.taskTitle}
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            aria-label={t.study.taskTitle}
            maxLength={160}
            required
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
            className="field col-span-2"
            placeholder={t.study.notes}
            value={taskNotes}
            onChange={(e) => setTaskNotes(e.target.value)}
            aria-label={t.study.notes}
            maxLength={500}
          />
          <button type="submit" className="btn-accent col-span-2 flex items-center justify-center gap-1">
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
                        onClick={() => deleteGrade(g.id)}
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
            className="field col-span-2"
            placeholder={t.study.gradeLabel}
            value={gradeLabel}
            onChange={(e) => setGradeLabel(e.target.value)}
            aria-label={t.study.gradeLabel}
            maxLength={120}
            required
          />
          <input
            type="number"
            inputMode="decimal"
            min={0}
            className="field"
            placeholder={t.study.score}
            value={gradeScore}
            onChange={(e) => setGradeScore(e.target.value)}
            aria-label={t.study.score}
            required
          />
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            className="field"
            placeholder={t.study.maxScore}
            value={gradeMax}
            onChange={(e) => setGradeMax(e.target.value)}
            aria-label={t.study.maxScore}
            required
          />
          <button type="submit" className="btn-accent col-span-2 flex items-center justify-center gap-1">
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
