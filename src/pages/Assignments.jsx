import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ClipboardList, Plus, Play, Rocket, GraduationCap, Send, CircleCheckBig, Undo2, Pencil, Trash2, CalendarDays, FileText, UserRound, Crown, History, Sparkles,
} from "lucide-react";

import PageHeader from "../components/ui/PageHeader";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import Tabs from "../components/ui/Tabs";
import Select from "../components/ui/Select";
import Textarea from "../components/ui/Textarea";
import Modal from "../components/ui/Modal";
import SearchInput from "../components/ui/SearchInput";
import Loader from "../components/ui/Loader";
import EmptyState from "../components/ui/EmptyState";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import AssignWorkDialog from "../components/assignments/AssignWorkDialog";
import CommissionExamDialog from "../components/assignments/CommissionExamDialog";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ASSIGNMENT_STATUS, DEPARTMENTS, OPEN_STATUSES, PRIORITIES, TASK_TYPES, departmentOf, getDepartment, isOverdue } from "../data/departments";
import { getExam } from "../data/exams";
import { canReview, groupCommissions, isHodOf } from "../shared/assignments";
import { deleteAssignment, getDepartments, listAssignments, setHod, updateAssignment } from "../services/assignmentService";
import { listUsers } from "../services/userService";
import { listPapers } from "../services/paperService";
import { formatDate, timeAgo } from "../utils/helpers";

const STATUS_TABS = [
  { value: "open", label: "Open", match: (a) => OPEN_STATUSES.includes(a.status) },
  { value: "submitted", label: "Awaiting review", match: (a) => a.status === "submitted" },
  { value: "approved", label: "Approved", match: (a) => a.status === "approved" },
  { value: "all", label: "All", match: () => true },
];

export default function Assignments() {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [assignments, setAssignments] = useState(null);
  const [departments, setDepartments] = useState({});
  const [users, setUsers] = useState([]);
  const [tab, setTab] = useState("open");
  const [scope, setScope] = useState("mine"); // teachers who are HOD: "mine" | "department"
  const [deptFilter, setDeptFilter] = useState("");
  const [search, setSearch] = useState("");

  const [editor, setEditor] = useState(null); // { assignment?, departmentId? }
  const [commissioning, setCommissioning] = useState(false);

  // Dashboard "Commission exam" links here with ?commission=1
  useEffect(() => {
    if (isAdmin && params.get("commission")) {
      setCommissioning(true);
      setParams({}, { replace: true });
    }
  }, [isAdmin, params, setParams]);
  const [submitting, setSubmitting] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [toDelete, setToDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, deps, staff] = await Promise.all([listAssignments(user), getDepartments(), isAdmin ? listUsers() : Promise.resolve([])]);
      setAssignments(list);
      setDepartments(deps ?? {});
      setUsers(staff);
    } catch (err) {
      toast.error(err.message);
      setAssignments([]);
    }
  }, [user, isAdmin, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const hodOf = DEPARTMENTS.filter((d) => isHodOf(user, d.id, departments));
  const replace = (updated) => setAssignments((list) => list.map((a) => (a.id === updated.id ? updated : a)));

  const scoped = useMemo(() => {
    const list = assignments ?? [];
    if (isAdmin) return list;
    return scope === "mine" ? list.filter((a) => a.assigneeId === user.id) : list.filter((a) => isHodOf(user, a.departmentId, departments));
  }, [assignments, isAdmin, scope, user, departments]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const match = STATUS_TABS.find((t) => t.value === tab).match;
    return scoped.filter(
      (a) =>
        match(a) &&
        (!deptFilter || a.departmentId === deptFilter) &&
        (!term || a.title.toLowerCase().includes(term) || (a.assigneeName ?? "").toLowerCase().includes(term))
    );
  }, [scoped, tab, deptFilter, search]);

  const runAction = async (assignment, changes, message) => {
    try {
      const updated = await updateAssignment(assignment.id, changes, user);
      replace(updated);
      toast.success(message);
      return updated;
    } catch (err) {
      toast.error(err.message);
      return null;
    }
  };

  const start = async (a) => {
    const updated = a.status === "in_progress" ? a : await runAction(a, { action: "start" }, "Marked as in progress");
    if (!updated) return;
    if (a.taskType === "prepare") navigate(a.examId ? `/generate?exam=${a.examId}` : "/generate");
    else if (a.taskType === "questions") navigate("/question-bank");
  };

  const changeHod = async (departmentId, hodId) => {
    try {
      setDepartments(await setHod(departmentId, hodId, user));
      const name = users.find((u) => u.id === hodId)?.fullName;
      toast.success(name ? `${name} is now HOD of ${getDepartment(departmentId).name}` : "HOD removed");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteAssignment(toDelete.id, user);
      setAssignments((list) => list.filter((a) => a.id !== toDelete.id));
      toast.success("Assignment deleted");
    } catch (err) {
      toast.error(err.message);
    }
    setToDelete(null);
  };

  const counts = Object.fromEntries(STATUS_TABS.map((t) => [t.value, scoped.filter(t.match).length]));

  return (
    <>
      <PageHeader
        title={isAdmin ? "Work assignments" : "My assignments"}
        subtitle={
          isAdmin
            ? "Commission an exam and assign a teacher to prepare each subject's paper."
            : hodOf.length
              ? `You are HOD of ${hodOf.map((d) => d.name).join(", ")}. Review your department's work here.`
              : "Question papers and tasks assigned to you by the admin."
        }
        actions={isAdmin && <Button icon={Rocket} onClick={() => setCommissioning(true)}>Commission exam</Button>}
      />

      {!assignments ? (
        <Loader />
      ) : (
        <div className="space-y-6">
          {isAdmin && <CommissionList assignments={assignments} />}

          {isAdmin && (
            <DepartmentGrid users={users} departments={departments} assignments={assignments} onHodChange={changeHod} onAssign={(departmentId) => setEditor({ departmentId })} />
          )}

          <Card bodyClassName="p-0">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
              {!isAdmin && hodOf.length > 0 && (
                <Tabs tabs={[{ value: "mine", label: "Assigned to me" }, { value: "department", label: "My department" }]} value={scope} onChange={setScope} />
              )}
              <Tabs tabs={STATUS_TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} value={tab} onChange={setTab} />
              <div className="flex flex-1 flex-col gap-3 sm:flex-row lg:justify-end">
                {(isAdmin || hodOf.length > 1) && (
                  <Select id="as-dept" aria-label="Filter by department" placeholder="All departments" options={DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="sm:w-48" />
                )}
                <SearchInput value={search} onChange={setSearch} placeholder="Search title or person" className="sm:w-64" />
              </div>
            </div>

            {!filtered.length ? (
              <EmptyState
                icon={ClipboardList}
                title={scoped.length ? "Nothing here" : isAdmin ? "No work assigned yet" : "No assignments yet"}
                message={scoped.length ? "Try another tab or filter." : isAdmin ? "Commission an exam and pick a teacher for each subject." : "When the admin assigns you a paper to prepare it will appear here."}
                action={isAdmin && !scoped.length && <Button size="sm" icon={Rocket} onClick={() => setCommissioning(true)}>Commission exam</Button>}
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <AssignmentItem
                    key={a.id}
                    assignment={a}
                    me={user}
                    isAdmin={isAdmin}
                    canReviewIt={canReview(a, user, departments)}
                    onStart={() => start(a)}
                    onSubmit={() => setSubmitting(a)}
                    onReview={() => setReviewing(a)}
                    onEdit={() => setEditor({ assignment: a })}
                    onDelete={() => setToDelete(a)}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {isAdmin && (
        <CommissionExamDialog
          open={commissioning}
          onClose={() => setCommissioning(false)}
          users={users}
          departments={departments}
          onPublished={(created) => {
            setAssignments((list) => [...created, ...list]);
            setTab("open");
          }}
        />
      )}
      {isAdmin && (
        <AssignWorkDialog
          open={Boolean(editor)}
          onClose={() => setEditor(null)}
          users={users}
          departments={departments}
          assignment={editor?.assignment}
          defaultDepartment={editor?.departmentId}
          onSaved={(saved) => {
            setAssignments((list) => (list.some((a) => a.id === saved.id) ? list.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...list]));
            setTab(OPEN_STATUSES.includes(saved.status) ? "open" : "all");
          }}
        />
      )}
      <SubmitDialog assignment={submitting} user={user} onClose={() => setSubmitting(null)} onDone={replace} />
      <ReviewDialog assignment={reviewing} user={user} onClose={() => setReviewing(null)} onDone={replace} />
      <ConfirmDialog open={Boolean(toDelete)} title="Delete assignment?" message={`"${toDelete?.title}" will be removed for ${toDelete?.assigneeName}. Papers already created are kept.`} onCancel={() => setToDelete(null)} onConfirm={handleDelete} />
    </>
  );
}

// ── Commissioned exams (admin) ─────────────────────────────────
function CommissionList({ assignments }) {
  const upcoming = groupCommissions(assignments).filter((c) => c.assignments.some((a) => a.status !== "approved") || c.examDate >= new Date().toISOString().slice(0, 10));
  if (!upcoming.length) return null;
  return (
    <Card title="Commissioned exams" subtitle={`${upcoming.length} in progress`} bodyClassName="p-0">
      <ul className="divide-y divide-slate-100">
        {upcoming.map((c) => {
          const done = c.assignments.filter((a) => a.status === "approved").length;
          return (
            <li key={c.commissionId} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center">
              <div className="flex min-w-0 items-center gap-3 lg:w-80">
                <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600"><GraduationCap className="h-4 w-4" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{c.examName}</p>
                  <p className="text-xs text-slate-500">{getExam(c.examId)?.name} · Exam {formatDate(c.examDate)} · {done}/{c.assignments.length} approved</p>
                </div>
              </div>
              <div className="flex flex-1 flex-wrap gap-2">
                {c.assignments.map((a) => {
                  const st = isOverdue(a) ? { label: "Overdue", color: "red" } : ASSIGNMENT_STATUS[a.status] ?? ASSIGNMENT_STATUS.assigned;
                  return (
                    <span key={a.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-xs">
                      <span className="font-medium text-slate-800">{a.subjectName || getDepartment(a.departmentId)?.name}</span>
                      <span className="text-slate-500">{a.assigneeName}</span>
                      <Badge color={st.color}>{st.label}</Badge>
                    </span>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ── Department overview (admin) ────────────────────────────────
function DepartmentGrid({ users, departments, assignments, onHodChange, onAssign }) {
  const active = users.filter((u) => u.status === "active");
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {DEPARTMENTS.map((d) => {
        const members = active.filter((u) => departmentOf(u) === d.id);
        const hodId = departments[d.id]?.hodId ?? "";
        const hodCandidates = [...members];
        const currentHod = users.find((u) => u.id === hodId);
        if (currentHod && !hodCandidates.includes(currentHod)) hodCandidates.unshift(currentHod);
        const mine = assignments.filter((a) => a.departmentId === d.id);
        const open = mine.filter((a) => OPEN_STATUSES.includes(a.status)).length;
        const review = mine.filter((a) => a.status === "submitted").length;
        const overdue = mine.filter(isOverdue).length;

        return (
          <div key={d.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{d.name}</h3>
                <p className="text-xs text-slate-500">{members.length} active teacher{members.length === 1 ? "" : "s"}</p>
              </div>
              <Badge color={d.color}>{d.name.slice(0, 3).toUpperCase()}</Badge>
            </div>

            <label htmlFor={`hod-${d.id}`} className="mt-3 flex items-center gap-1 text-xs font-medium text-slate-600">
              <Crown className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" /> Head of department
            </label>
            <select
              id={`hod-${d.id}`}
              value={hodId}
              onChange={(e) => onHodChange(d.id, e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
            >
              <option value="">— Not appointed —</option>
              {hodCandidates.map((u) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </select>
            {!members.length && <p className="mt-1 text-[11px] text-slate-400">Set teachers' department on the Users page.</p>}

            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Open" value={open} />
              <Stat label="To review" value={review} tone={review ? "text-amber-600" : undefined} />
              <Stat label="Overdue" value={overdue} tone={overdue ? "text-red-600" : undefined} />
            </dl>

            <Button size="sm" variant="soft" icon={Plus} className="mt-3" onClick={() => onAssign(d.id)}>Assign to {d.name}</Button>
          </div>
        );
      })}
    </div>
  );
}

const Stat = ({ label, value, tone = "text-slate-900" }) => (
  <div className="rounded-lg bg-slate-50 py-1.5">
    <dd className={`text-base font-bold tabular-nums ${tone}`}>{value}</dd>
    <dt className="text-[11px] text-slate-500">{label}</dt>
  </div>
);

// ── One assignment row ─────────────────────────────────────────
function AssignmentItem({ assignment: a, me, isAdmin, canReviewIt, onStart, onSubmit, onReview, onEdit, onDelete }) {
  const status = ASSIGNMENT_STATUS[a.status] ?? ASSIGNMENT_STATUS.assigned;
  const dept = getDepartment(a.departmentId);
  const exam = getExam(a.examId);
  const overdue = isOverdue(a);
  const isMine = a.assigneeId === me.id;
  const canWork = isMine && OPEN_STATUSES.includes(a.status);

  return (
    <li className="p-4 sm:px-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge color={status.color}>{status.label}</Badge>
            <Badge color="slate">{TASK_TYPES[a.taskType]?.short}</Badge>
            {exam && <Badge color="indigo">{exam.name}</Badge>}
            {a.examDate && <Badge color="cyan">Exam {formatDate(a.examDate)}</Badge>}
            {a.priority === "high" && <Badge color={PRIORITIES.high.color}>High priority</Badge>}
            {overdue && <Badge color="red">Overdue</Badge>}
          </div>
          <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{a.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />{isMine ? "You" : a.assigneeName} · {a.subjectName || dept?.name}</span>
            {a.dueDate && (
              <span className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-red-600" : ""}`}><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />Due {formatDate(a.dueDate)}</span>
            )}
            <span>Assigned by {a.assignedByName} · {timeAgo(a.createdAt)}</span>
          </p>

          {a.instructions && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{a.instructions}</p>}

          {a.status === "changes_requested" && a.reviewNote && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"><span className="font-semibold">Changes requested by {a.reviewedBy}:</span> {a.reviewNote}</p>
          )}
          {a.status === "approved" && a.reviewNote && (
            <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700"><span className="font-semibold">{a.reviewedBy}:</span> {a.reviewNote}</p>
          )}
          {a.submissionNote && a.status === "submitted" && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><span className="font-semibold">Submission note:</span> {a.submissionNote}</p>
          )}

          {a.paperId && (
            <Link to={`/papers/${a.paperId}`} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-500">
              <FileText className="h-4 w-4" aria-hidden="true" /> Open submitted paper
            </Link>
          )}

          {a.history?.length > 1 && (
            <details className="mt-2 text-xs text-slate-500">
              <summary className="inline-flex cursor-pointer items-center gap-1 hover:text-slate-700"><History className="h-3.5 w-3.5" aria-hidden="true" />Activity ({a.history.length})</summary>
              <ol className="mt-2 space-y-1 border-l border-slate-200 pl-3">
                {a.history.map((h, i) => (
                  <li key={i}>
                    <span className="font-medium text-slate-700">{h.byName}</span> {h.action} · {formatDate(h.at, true)}
                    {h.note && <span className="block text-slate-500">“{h.note}”</span>}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-col md:items-end">
          {canWork && a.status !== "in_progress" && (
            <Button size="sm" icon={a.taskType === "prepare" ? Sparkles : Play} onClick={onStart}>{a.status === "changes_requested" ? "Rework" : "Start"}</Button>
          )}
          {canWork && a.status === "in_progress" && a.taskType === "prepare" && (
            <Button size="sm" variant="secondary" icon={Sparkles} onClick={onStart}>Generate paper</Button>
          )}
          {canWork && <Button size="sm" variant={a.status === "in_progress" ? "primary" : "secondary"} icon={Send} onClick={onSubmit}>Submit</Button>}
          {canReviewIt && a.status === "submitted" && <Button size="sm" icon={CircleCheckBig} onClick={onReview}>Review</Button>}
          {isAdmin && (
            <div className="flex gap-1">
              <Button size="icon" variant="ghost" onClick={onEdit} aria-label={`Edit ${a.title}`}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" onClick={onDelete} aria-label={`Delete ${a.title}`} className="text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

// ── Submit work (assignee) ─────────────────────────────────────
function SubmitDialog({ assignment, user, onClose, onDone }) {
  const toast = useToast();
  const [papers, setPapers] = useState(null);
  const [paperId, setPaperId] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!assignment) return;
    setPaperId(assignment.paperId ?? "");
    setNote("");
    setError("");
    setPapers(null);
    listPapers(user)
      .then((list) => {
        const own = list.filter((p) => !p.createdBy?.id || p.createdBy.id === user.id);
        // papers for the assignment's exam first
        setPapers([...own].sort((a, b) => (b.examId === assignment.examId) - (a.examId === assignment.examId)));
      })
      .catch(() => setPapers([]));
  }, [assignment, user]);

  if (!assignment) return null;
  const needsPaper = assignment.taskType === "prepare";

  const submit = async () => {
    if (needsPaper && !paperId) return setError("Choose the paper you prepared");
    setSaving(true);
    try {
      onDone(await updateAssignment(assignment.id, { action: "submit", paperId, note }, user));
      toast.success("Submitted for review");
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Submit work"
      description={assignment.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button icon={Send} loading={saving} onClick={submit} disabled={needsPaper && papers?.length === 0}>Submit for review</Button>
        </>
      }
    >
      <div className="space-y-4">
        {!papers ? (
          <Loader />
        ) : papers.length === 0 && needsPaper ? (
          <EmptyState icon={FileText} title="No papers yet" message="Generate the question paper first, then come back to submit it." action={<Link to={assignment.examId ? `/generate?exam=${assignment.examId}` : "/generate"} className="text-sm font-medium text-indigo-600">Generate paper →</Link>} />
        ) : (
          <Select
            id="submit-paper"
            label={needsPaper ? "Question paper" : "Attach a paper (optional)"}
            placeholder="Select a paper"
            options={papers.map((p) => ({ value: p.id, label: `${p.title} · ${getExam(p.examId)?.name ?? p.examId} · ${formatDate(p.createdAt)}` }))}
            value={paperId}
            onChange={(e) => {
              setPaperId(e.target.value);
              setError("");
            }}
            error={error}
          />
        )}
        <Textarea id="submit-note" label="Note for the reviewer (optional)" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the HOD/admin should know…" />
      </div>
    </Modal>
  );
}

// ── Review submitted work (admin / HOD) ────────────────────────
function ReviewDialog({ assignment, user, onClose, onDone }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setNote("");
    setError("");
  }, [assignment]);

  if (!assignment) return null;

  const decide = async (action) => {
    if (action === "request_changes" && !note.trim()) return setError("Tell them what needs to change");
    setSaving(action);
    try {
      onDone(await updateAssignment(assignment.id, { action, note }, user));
      toast.success(action === "approve" ? "Work approved" : "Sent back for changes");
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving("");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Review submission"
      description={`${assignment.title} · ${assignment.assigneeName}`}
      footer={
        <>
          <Button variant="secondary" icon={Undo2} loading={saving === "request_changes"} disabled={Boolean(saving)} onClick={() => decide("request_changes")}>Request changes</Button>
          <Button icon={CircleCheckBig} loading={saving === "approve"} disabled={Boolean(saving)} onClick={() => decide("approve")}>Approve</Button>
        </>
      }
    >
      <div className="space-y-4">
        {assignment.paperId && (
          <Link to={`/papers/${assignment.paperId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-500">
            <FileText className="h-4 w-4" aria-hidden="true" /> Open the submitted paper
          </Link>
        )}
        {assignment.submissionNote && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">“{assignment.submissionNote}”</p>}
        <Textarea
          id="review-note"
          label="Feedback"
          hint="Required when requesting changes."
          rows={4}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setError("");
          }}
          error={error}
        />
      </div>
    </Modal>
  );
}
