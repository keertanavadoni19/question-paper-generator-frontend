import { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";

import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Select from "../ui/Select";
import Textarea from "../ui/Textarea";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { DEPARTMENTS, PRIORITIES, TASK_TYPES, departmentOf, getDepartment } from "../../data/departments";
import { EXAMS, getExam } from "../../data/exams";
import { createAssignment, updateAssignment } from "../../services/assignmentService";

const EMPTY = { subjectName: "", departmentId: "", assigneeId: "", taskType: "prepare", examId: "", title: "", dueDate: "", priority: "normal", instructions: "" };

const suggestTitle = ({ taskType, examId, departmentId }) => {
  const exam = getExam(examId)?.name;
  const dept = getDepartment(departmentId)?.name;
  if (!dept) return "";
  const what = taskType === "questions" ? "Question bank" : taskType === "review" ? "Paper review" : "Question paper";
  return [exam, what, "–", dept].filter(Boolean).join(" ");
};

// Admin form to assign (or edit) a piece of work for a department member.
// `users` = all staff, `departments` = { id: { hodId } }, `assignment` = existing one when editing.
export default function AssignWorkDialog({ open, onClose, users, departments, assignment, defaultDepartment, onSaved }) {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [titleTouched, setTitleTouched] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const start = assignment ? { ...EMPTY, ...assignment } : { ...EMPTY, departmentId: defaultDepartment ?? "" };
    if (!assignment && start.departmentId) start.assigneeId = departments?.[start.departmentId]?.hodId ?? "";
    setForm(start);
    setTitleTouched(Boolean(assignment));
    setShowAll(false);
    setErrors({});
  }, [open, assignment, defaultDepartment, departments]);

  const active = useMemo(() => (users ?? []).filter((u) => u.status === "active"), [users]);

  // HOD first, then the department's teachers; optionally everyone else.
  const assigneeOptions = useMemo(() => {
    const hodId = departments?.[form.departmentId]?.hodId;
    const inDept = active.filter((u) => departmentOf(u) === form.departmentId || u.id === hodId);
    const pool = showAll || !form.departmentId ? active : inDept;
    const label = (u) => {
      const tags = [u.id === hodId && "HOD", u.role === "admin" && "Admin", showAll && departmentOf(u) !== form.departmentId && (getDepartment(departmentOf(u))?.name ?? "No department")].filter(Boolean);
      return tags.length ? `${u.fullName} (${tags.join(" · ")})` : u.fullName;
    };
    const options = [...pool].sort((a, b) => (b.id === hodId) - (a.id === hodId) || a.fullName.localeCompare(b.fullName)).map((u) => ({ value: u.id, label: label(u) }));
    // keep the current assignee selectable even if they moved department
    if (form.assigneeId && !options.some((o) => o.value === form.assigneeId)) {
      const current = (users ?? []).find((u) => u.id === form.assigneeId);
      options.unshift({ value: form.assigneeId, label: current?.fullName ?? form.assigneeName ?? "Current assignee" });
    }
    return options;
  }, [active, users, departments, form.departmentId, form.assigneeId, form.assigneeName, showAll]);

  const set = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "departmentId" && !assignment) next.assigneeId = departments?.[value]?.hodId ?? "";
      if (!titleTouched && ["departmentId", "taskType", "examId"].includes(key)) next.title = suggestTitle(next);
      return next;
    });
    if (key === "title") setTitleTouched(true);
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const deptMembers = active.filter((u) => departmentOf(u) === form.departmentId).length;

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.departmentId && !form.subjectName) next.departmentId = "Choose a department";
    if (!form.assigneeId) next.assigneeId = "Choose who should do this work";
    if (form.title.trim().length < 3) next.title = "Enter a title";
    if (form.taskType !== "questions" && !form.examId) next.examId = "Choose the exam";
    setErrors(next);
    if (Object.keys(next).length) return;

    const assignee = (users ?? []).find((u) => u.id === form.assigneeId);
    const payload = {
      title: form.title,
      departmentId: form.departmentId,
      subjectName: form.subjectName ?? "",
      assigneeId: form.assigneeId,
      assigneeName: assignee?.fullName ?? form.assigneeName ?? "",
      taskType: form.taskType,
      examId: form.examId,
      dueDate: form.dueDate,
      priority: form.priority,
      instructions: form.instructions,
    };
    setSaving(true);
    try {
      const saved = assignment ? await updateAssignment(assignment.id, payload, user) : await createAssignment(payload, user);
      toast.success(assignment ? "Assignment updated" : `Work assigned to ${payload.assigneeName}`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={assignment ? "Edit assignment" : "Assign work"}
      description="Choose a department, then who should prepare, review or add questions."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="assign-work-form" icon={Send} loading={saving}>{assignment ? "Save changes" : "Assign"}</Button>
        </>
      }
    >
      <form id="assign-work-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Select id="aw-dept" label="Department" placeholder="Select department" options={DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))} value={form.departmentId} onChange={set("departmentId")} error={errors.departmentId} />

        <div>
          <Select id="aw-assignee" label="Assign to" placeholder={form.departmentId || showAll ? "Select staff member" : "Pick a department first"} options={assigneeOptions} value={form.assigneeId} onChange={set("assigneeId")} error={errors.assigneeId} disabled={!form.departmentId && !showAll} />
          <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="rounded border-slate-300" />
            Show staff from all departments
          </label>
          {form.departmentId && !showAll && deptMembers === 0 && (
            <p className="mt-1 text-xs text-amber-700">No active teachers in this department yet. Set departments on the Users page.</p>
          )}
        </div>

        <Select id="aw-type" label="Work" options={Object.entries(TASK_TYPES).map(([value, t]) => ({ value, label: t.label }))} value={form.taskType} onChange={set("taskType")} />
        <Select id="aw-exam" label={form.taskType === "questions" ? "Exam (optional)" : "Exam"} placeholder="Select exam" options={EXAMS.map((x) => ({ value: x.id, label: x.name }))} value={form.examId} onChange={set("examId")} error={errors.examId} />

        <Input id="aw-title" label="Title" className="sm:col-span-2" value={form.title} onChange={set("title")} error={errors.title} placeholder="e.g. JEE Main Mock Test 3 – Physics" />

        <Input id="aw-due" label="Due date" type="date" value={form.dueDate} onChange={set("dueDate")} min={assignment ? undefined : new Date().toISOString().slice(0, 10)} />
        <Select id="aw-priority" label="Priority" options={Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.label }))} value={form.priority} onChange={set("priority")} />

        <Textarea id="aw-notes" label="Instructions" className="sm:col-span-2" rows={4} value={form.instructions} onChange={set("instructions")} placeholder="Chapters to cover, difficulty mix, number of sets…" />
      </form>
    </Modal>
  );
}
