// Work-assignment rules shared by the mock service (browser) and the Express backend.
//
// Who can do what:
//   admin      – create, edit, delete any assignment; approve / request changes
//   HOD        – sees every assignment of their department; approves / requests changes on
//                submissions from other members of the department
//   assignee   – sees own assignments; starts work and submits it
import { ASSIGNMENT_STATUS, PRIORITIES, TASK_TYPES, getDepartment } from "../data/departments.js";
import { getExam } from "../data/exams.js";

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

export const isHodOf = (user, departmentId, departments) => Boolean(user && departments?.[departmentId]?.hodId === user.id);

export function canSee(assignment, user, departments) {
  if (!user) return false;
  return user.role === "admin" || assignment.assigneeId === user.id || isHodOf(user, assignment.departmentId, departments);
}

export function canReview(assignment, user, departments) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return isHodOf(user, assignment.departmentId, departments) && assignment.assigneeId !== user.id;
}

const entry = (user, action, note = "") => ({ at: new Date().toISOString(), by: user.id, byName: user.fullName, action, ...(note ? { note } : {}) });

// Validates admin input and returns the fields an assignment may hold.
function cleanFields(input, { partial = false } = {}) {
  const out = {};
  const has = (k) => input[k] !== undefined;

  if (!partial || has("title")) {
    const title = String(input.title ?? "").trim();
    if (title.length < 3) fail(400, "Give the assignment a title (at least 3 characters).");
    out.title = title.slice(0, 160);
  }
  if (!partial || has("subjectName")) out.subjectName = String(input.subjectName ?? "").trim().slice(0, 60);
  if (!partial || has("departmentId")) {
    // A commissioned "other" subject (e.g. English) has a name but no department.
    if (input.departmentId ? !getDepartment(input.departmentId) : !(out.subjectName ?? input.subjectName)) fail(400, "Choose a department.");
    out.departmentId = input.departmentId || "";
  }
  if (!partial || has("assigneeId")) {
    if (!input.assigneeId) fail(400, "Choose who should do this work.");
    out.assigneeId = String(input.assigneeId);
    out.assigneeName = String(input.assigneeName ?? "").trim();
  }
  if (!partial || has("taskType")) {
    if (!TASK_TYPES[input.taskType]) fail(400, "Choose the type of work.");
    out.taskType = input.taskType;
  }
  if (!partial || has("examId")) {
    if (input.examId && !getExam(input.examId)) fail(400, "Unknown exam.");
    out.examId = input.examId || "";
  }
  if (!partial || has("dueDate")) {
    if (input.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) fail(400, "Due date must be a valid date.");
    out.dueDate = input.dueDate || "";
  }
  if (!partial || has("priority")) out.priority = PRIORITIES[input.priority] ? input.priority : "normal";
  if (!partial || has("instructions")) out.instructions = String(input.instructions ?? "").trim().slice(0, 2000);
  if (!partial || has("paperId")) out.paperId = input.paperId ? String(input.paperId) : "";
  return out;
}

export function createAssignment(input, user, id, extra = {}) {
  if (user?.role !== "admin") fail(403, "Only administrators can assign work.");
  const now = new Date().toISOString();
  return {
    id,
    ...cleanFields(input),
    ...extra,
    status: "assigned",
    submissionNote: "",
    reviewNote: "",
    assignedBy: user.id,
    assignedByName: user.fullName,
    createdAt: now,
    updatedAt: now,
    history: [entry(user, "assigned", `Assigned to ${input.assigneeName || "staff member"}`)],
  };
}

// `changes` is either an admin edit (any assignment field) or a workflow action:
//   { action: "start" }                                  – assignee
//   { action: "submit", paperId?, note? }                – assignee
//   { action: "approve" | "request_changes", note? }     – admin or HOD
export function applyChanges(assignment, changes, user, departments) {
  if (!canSee(assignment, user, departments)) fail(404, "Assignment not found.");
  const now = new Date().toISOString();
  const note = String(changes.note ?? "").trim().slice(0, 2000);
  const isAssignee = assignment.assigneeId === user.id;
  const next = { ...assignment, history: [...(assignment.history ?? [])], updatedAt: now };

  switch (changes.action) {
    case "start":
      if (!isAssignee) fail(403, "Only the assigned person can start this work.");
      if (!["assigned", "changes_requested"].includes(assignment.status)) fail(400, "This work has already been started.");
      next.status = "in_progress";
      next.history.push(entry(user, "started"));
      return next;

    case "submit":
      if (!isAssignee) fail(403, "Only the assigned person can submit this work.");
      if (!["assigned", "in_progress", "changes_requested"].includes(assignment.status)) fail(400, "This work can't be submitted right now.");
      if (assignment.taskType === "prepare" && !changes.paperId && !assignment.paperId) fail(400, "Attach the question paper you prepared.");
      if (changes.paperId) next.paperId = String(changes.paperId);
      next.status = "submitted";
      next.submissionNote = note;
      next.submittedAt = now;
      next.history.push(entry(user, "submitted", note));
      return next;

    case "approve":
    case "request_changes":
      if (!canReview(assignment, user, departments)) fail(403, "Only the admin or the department HOD can review this work.");
      if (assignment.status !== "submitted") fail(400, "Only submitted work can be reviewed.");
      if (changes.action === "request_changes" && !note) fail(400, "Tell them what needs to change.");
      next.status = changes.action === "approve" ? "approved" : "changes_requested";
      next.reviewNote = note;
      next.reviewedBy = user.fullName;
      next.reviewedAt = now;
      next.history.push(entry(user, changes.action === "approve" ? "approved" : "changes requested", note));
      return next;

    case undefined: {
      if (user.role !== "admin") fail(403, "Only administrators can edit assignments.");
      const fields = cleanFields(changes, { partial: true });
      if (changes.status !== undefined) {
        if (!ASSIGNMENT_STATUS[changes.status]) fail(400, "Unknown status.");
        fields.status = changes.status;
      }
      const reassigned = fields.assigneeId && fields.assigneeId !== assignment.assigneeId;
      next.history.push(entry(user, reassigned ? "reassigned" : "edited", reassigned ? `Reassigned to ${fields.assigneeName || "staff member"}` : ""));
      return { ...next, ...fields };
    }

    default:
      fail(400, "Unknown action.");
  }
  return next;
}

export function sortAssignments(list) {
  const rank = { changes_requested: 0, assigned: 1, in_progress: 2, submitted: 3, approved: 4 };
  return [...list].sort(
    (a, b) =>
      (rank[a.status] ?? 9) - (rank[b.status] ?? 9) ||
      (a.dueDate || "9999").localeCompare(b.dueDate || "9999") ||
      String(b.createdAt).localeCompare(String(a.createdAt))
  );
}

// ── Commissioned exams ─────────────────────────────────────────
// The admin commissions an exam (NEET / KCET / JEE), names and dates it, and picks a teacher per
// subject. Publishing creates one linked "prepare paper" assignment per subject.
export const COMMISSION_EXAMS = ["neet-ug", "kcet", "jee-main"];
const SUBJECT_DEPARTMENT = { physics: "physics", chemistry: "chemistry", mathematics: "mathematics", biology: "biology", botany: "biology", zoology: "biology" };
export const subjectDepartment = (subjectId) => SUBJECT_DEPARTMENT[subjectId] ?? "";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// input = { examId, examName, examDate, dueDate?, instructions?, subjects: [{ subjectId?, subjectName, assigneeId, assigneeName }] }
// `makeId()` returns a fresh id. Returns the list of created assignments.
export function createCommission(input, user, makeId) {
  if (user?.role !== "admin") fail(403, "Only administrators can commission exams.");
  const exam = getExam(input?.examId);
  if (!exam || !COMMISSION_EXAMS.includes(exam.id)) fail(400, "Choose NEET, KCET or JEE.");
  const examName = String(input.examName ?? "").trim().slice(0, 120);
  if (examName.length < 3) fail(400, "Give the exam a name (at least 3 characters).");
  if (!DATE.test(input.examDate ?? "")) fail(400, "Choose the exam date.");
  if (input.dueDate && !DATE.test(input.dueDate)) fail(400, "Papers-due date must be a valid date.");
  if (input.dueDate && input.dueDate > input.examDate) fail(400, "Papers must be due on or before the exam date.");

  const subjects = Array.isArray(input.subjects) ? input.subjects : [];
  if (!subjects.length) fail(400, "Add at least one subject.");
  const seen = new Set();
  for (const s of subjects) {
    const name = String(s.subjectName ?? "").trim();
    if (!name) fail(400, "Every subject needs a name.");
    if (seen.has(name.toLowerCase())) fail(400, `${name} is listed twice.`);
    seen.add(name.toLowerCase());
    if (!s.assigneeId) fail(400, `Choose a teacher for ${name}.`);
  }

  const commissionId = makeId();
  const extra = { commissionId, examName, examDate: input.examDate };
  return subjects.map((s) => {
    const subjectName = String(s.subjectName).trim();
    return createAssignment(
      {
        title: `${examName} – ${subjectName}`,
        departmentId: subjectDepartment(s.subjectId),
        subjectName,
        assigneeId: s.assigneeId,
        assigneeName: s.assigneeName,
        taskType: "prepare",
        examId: exam.id,
        dueDate: input.dueDate || input.examDate,
        priority: "normal",
        instructions: input.instructions,
      },
      user,
      makeId(),
      { ...extra, subjectId: s.subjectId || "" }
    );
  });
}

// Groups commissioned assignments: [{ commissionId, examId, examName, examDate, assignments }], soonest exam first.
export function groupCommissions(list) {
  const groups = new Map();
  for (const a of list) {
    if (!a.commissionId) continue;
    if (!groups.has(a.commissionId)) groups.set(a.commissionId, { commissionId: a.commissionId, examId: a.examId, examName: a.examName, examDate: a.examDate, createdAt: a.createdAt, assignments: [] });
    groups.get(a.commissionId).assignments.push(a);
  }
  return [...groups.values()].sort((a, b) => String(a.examDate).localeCompare(String(b.examDate)));
}
