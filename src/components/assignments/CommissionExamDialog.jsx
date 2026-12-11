import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, Rocket, Trash2 } from "lucide-react";

import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Textarea from "../ui/Textarea";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { departmentOf, getDepartment } from "../../data/departments";
import { getExam, getSubject } from "../../data/exams";
import { COMMISSION_EXAMS, subjectDepartment } from "../../shared/assignments";
import { createCommission } from "../../services/assignmentService";

const STEPS = ["Exam", "Name & date", "Subjects & teachers"];
const EXAM_TONE = { "neet-ug": "border-emerald-500 bg-emerald-50", kcet: "border-amber-500 bg-amber-50", "jee-main": "border-indigo-500 bg-indigo-50" };
const today = () => new Date().toISOString().slice(0, 10);
const monthYear = () => new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" });

let rowSeq = 0;
const row = (subjectId, subjectName, assigneeId = "") => ({ key: `r${++rowSeq}`, subjectId, subjectName, assigneeId, included: true, custom: !subjectId });

// Admin wizard: pick NEET / KCET / JEE → name and date the exam → choose a teacher per subject → publish.
export default function CommissionExamDialog({ open, onClose, users, departments, onPublished }) {
  const { user } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [examId, setExamId] = useState("");
  const [details, setDetails] = useState({ examName: "", examDate: "", dueDate: "", instructions: "" });
  const [nameTouched, setNameTouched] = useState(false);
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setExamId("");
    setDetails({ examName: "", examDate: "", dueDate: "", instructions: "" });
    setNameTouched(false);
    setRows([]);
    setErrors({});
  }, [open]);

  const active = useMemo(() => (users ?? []).filter((u) => u.status === "active"), [users]);
  const exam = getExam(examId);

  const chooseExam = (id) => {
    setExamId(id);
    setErrors({});
    if (!nameTouched) setDetails((d) => ({ ...d, examName: `${getExam(id).name} Mock Test – ${monthYear()}` }));
    // default teacher for each subject = that department's HOD
    setRows(getExam(id).subjects.map(({ subjectId }) => row(subjectId, getSubject(subjectId)?.name ?? subjectId, departments?.[subjectDepartment(subjectId)]?.hodId ?? "")));
  };

  // Teachers of the subject's department first (HOD on top), then everyone else.
  const teacherOptions = (subjectId) => {
    const dept = subjectDepartment(subjectId);
    const hodId = departments?.[dept]?.hodId;
    const rank = (u) => (u.id === hodId ? 0 : dept && departmentOf(u) === dept ? 1 : 2);
    return [...active]
      .sort((a, b) => rank(a) - rank(b) || a.fullName.localeCompare(b.fullName))
      .map((u) => {
        const tag = u.id === hodId ? "HOD" : rank(u) === 2 ? getDepartment(departmentOf(u))?.name ?? (u.role === "admin" ? "Admin" : "No department") : "";
        return { value: u.id, label: tag ? `${u.fullName} (${tag})` : u.fullName, group: rank(u) < 2 ? "dept" : "other" };
      });
  };

  const setDetail = (key) => (e) => {
    setDetails((d) => ({ ...d, [key]: e.target.value }));
    if (key === "examName") setNameTouched(true);
    setErrors((er) => ({ ...er, [key]: undefined }));
  };
  const updateRow = (key, changes) => {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...changes } : r)));
    setErrors((er) => ({ ...er, [key]: undefined, rows: undefined }));
  };

  const validate = (s) => {
    const next = {};
    if (s === 0 && !examId) next.exam = "Choose an exam";
    if (s === 1) {
      if (details.examName.trim().length < 3) next.examName = "Enter the exam name";
      if (!details.examDate) next.examDate = "Choose the exam date";
      if (details.dueDate && details.examDate && details.dueDate > details.examDate) next.dueDate = "Must be on or before the exam date";
    }
    if (s === 2) {
      const chosen = rows.filter((r) => r.included);
      if (!chosen.length) next.rows = "Include at least one subject";
      const names = new Set();
      for (const r of chosen) {
        const name = r.subjectName.trim().toLowerCase();
        if (!name) next[r.key] = "Enter the subject name";
        else if (names.has(name)) next[r.key] = "This subject is already listed";
        else if (!r.assigneeId) next[r.key] = "Choose a teacher";
        names.add(name);
      }
    }
    setErrors(next);
    return !Object.keys(next).length;
  };

  const goNext = () => validate(step) && setStep((s) => s + 1);

  const publish = async () => {
    if (!validate(2)) return;
    const payload = {
      examId,
      examName: details.examName.trim(),
      examDate: details.examDate,
      dueDate: details.dueDate,
      instructions: details.instructions,
      subjects: rows
        .filter((r) => r.included)
        .map((r) => ({ subjectId: r.subjectId, subjectName: r.subjectName.trim(), assigneeId: r.assigneeId, assigneeName: active.find((u) => u.id === r.assigneeId)?.fullName ?? "" })),
    };
    setSaving(true);
    try {
      const created = await createCommission(payload, user);
      toast.success(`${payload.examName} published to ${created.length} teacher${created.length === 1 ? "" : "s"}`);
      onPublished?.(created);
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const included = rows.filter((r) => r.included).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Commission exam"
      description={exam ? `${exam.name}${details.examName && step > 0 ? ` · ${details.examName}` : ""}` : "Choose the exam, set its name and date, then assign a teacher to each subject."}
      footer={
        <>
          {step > 0 ? <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep((s) => s - 1)} className="mr-auto">Back</Button> : <Button variant="secondary" onClick={onClose} className="mr-auto">Cancel</Button>}
          {step < 2 ? (
            <Button onClick={goNext} disabled={step === 0 && !examId}>Next <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>
          ) : (
            <Button icon={Rocket} loading={saving} onClick={publish} disabled={!included}>Publish to {included} teacher{included === 1 ? "" : "s"}</Button>
          )}
        </>
      }
    >
      <ol className="mb-5 flex items-center gap-2 text-xs font-medium" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${i < step ? "bg-indigo-600 text-white" : i === step ? "bg-indigo-100 text-indigo-700 ring-2 ring-indigo-600" : "bg-slate-100 text-slate-500"}`}>
              {i < step ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span className={i === step ? "text-slate-900" : "text-slate-500"} aria-current={i === step ? "step" : undefined}>{label}</span>
            {i < STEPS.length - 1 && <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Exam">
          {COMMISSION_EXAMS.map((id) => {
            const x = getExam(id);
            const selected = examId === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => chooseExam(id)}
                className={`rounded-xl border-2 p-4 text-left transition ${selected ? EXAM_TONE[id] : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}
              >
                <span className="flex items-center justify-between">
                  <span className="text-base font-semibold text-slate-900">{x.name}</span>
                  {selected && <Check className="h-4 w-4 text-slate-900" aria-hidden="true" />}
                </span>
                <span className="mt-2 block text-xs text-slate-600">{x.subjects.map((s) => getSubject(s.subjectId)?.name).join(" · ")}</span>
              </button>
            );
          })}
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id="ce-name" label="Exam name" className="sm:col-span-2" value={details.examName} onChange={setDetail("examName")} error={errors.examName} placeholder="e.g. JEE Main Mock Test 3" />
          <Input id="ce-date" label="Exam date" type="date" min={today()} value={details.examDate} onChange={setDetail("examDate")} error={errors.examDate} />
          <Input id="ce-due" label="Papers due by (optional)" type="date" min={today()} max={details.examDate || undefined} value={details.dueDate} onChange={setDetail("dueDate")} error={errors.dueDate} />
          <Textarea id="ce-notes" label="Instructions for teachers (optional)" className="sm:col-span-2" rows={3} value={details.instructions} onChange={setDetail("instructions")} placeholder="Chapters to cover, difficulty mix, number of sets…" />
          {!details.dueDate && <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">If no due date is set, papers are due on the exam date.</p>}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          {rows.map((r) => {
            const options = teacherOptions(r.subjectId);
            return (
              <div key={r.key} className={`rounded-xl border p-3 ${r.included ? "border-slate-200" : "border-dashed border-slate-200 bg-slate-50 opacity-70"}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2 sm:w-44">
                    {r.custom ? (
                      <input
                        aria-label="Subject name"
                        value={r.subjectName}
                        onChange={(e) => updateRow(r.key, { subjectName: e.target.value })}
                        placeholder="Subject name"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                      />
                    ) : (
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        <input type="checkbox" checked={r.included} onChange={(e) => updateRow(r.key, { included: e.target.checked })} className="rounded border-slate-300" />
                        {r.subjectName}
                      </label>
                    )}
                  </div>
                  <select
                    aria-label={`Teacher for ${r.subjectName || "subject"}`}
                    value={r.assigneeId}
                    disabled={!r.included}
                    onChange={(e) => updateRow(r.key, { assigneeId: e.target.value })}
                    className={`w-full flex-1 rounded-lg border bg-white px-2.5 py-2 text-sm focus:outline-none focus:ring-4 ${errors[r.key] ? "border-red-400 focus:ring-red-100" : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-100"}`}
                  >
                    <option value="">Select teacher</option>
                    {options.some((o) => o.group === "dept") && (
                      <optgroup label={`${getDepartment(subjectDepartment(r.subjectId))?.name ?? ""} department`}>
                        {options.filter((o) => o.group === "dept").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </optgroup>
                    )}
                    <optgroup label={options.some((o) => o.group === "dept") ? "Other staff" : "All staff"}>
                      {options.filter((o) => o.group === "other").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </optgroup>
                  </select>
                  {r.custom && (
                    <Button size="icon" variant="ghost" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.subjectName || "subject"}`} className="text-red-600 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {errors[r.key] && <p className="mt-1.5 text-xs text-red-600">{errors[r.key]}</p>}
              </div>
            );
          })}
          <Button size="sm" variant="soft" icon={Plus} onClick={() => setRows((list) => [...list, row("", "")])}>Add other subject</Button>
          {errors.rows && <p className="text-xs text-red-600">{errors.rows}</p>}
          {!active.length && <p className="text-xs text-amber-700">No active staff found. Add teachers on the Users page first.</p>}
        </div>
      )}
    </Modal>
  );
}
