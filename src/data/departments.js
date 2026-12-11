// Academic departments and the kinds of work an admin can assign to their staff.
// A teacher's department is stored on the user as `subject` (the backend `users.subject` column).

export const DEPARTMENTS = [
  { id: "physics", name: "Physics", subjects: ["physics"], color: "indigo" },
  { id: "chemistry", name: "Chemistry", subjects: ["chemistry"], color: "cyan" },
  { id: "mathematics", name: "Mathematics", subjects: ["mathematics"], color: "amber" },
  { id: "biology", name: "Biology", subjects: ["biology", "botany", "zoology"], color: "emerald" },
];

export const getDepartment = (id) => DEPARTMENTS.find((d) => d.id === id);

// Accepts loose values coming from the database ("Physics", "maths", "Botany", …).
const ALIASES = { maths: "mathematics", math: "mathematics", botany: "biology", zoology: "biology", bio: "biology", phy: "physics", chem: "chemistry" };
export function departmentOf(user) {
  const raw = String(user?.subject ?? "").trim().toLowerCase();
  if (!raw) return "";
  const id = ALIASES[raw] ?? raw;
  return getDepartment(id) ? id : "";
}

export const TASK_TYPES = {
  prepare: { label: "Prepare question paper", short: "Prepare paper" },
  review: { label: "Review / moderate paper", short: "Review paper" },
  questions: { label: "Add questions to bank", short: "Add questions" },
};

export const ASSIGNMENT_STATUS = {
  assigned: { label: "Assigned", color: "slate" },
  in_progress: { label: "In progress", color: "indigo" },
  submitted: { label: "Submitted", color: "amber" },
  changes_requested: { label: "Changes requested", color: "red" },
  approved: { label: "Approved", color: "green" },
};

export const PRIORITIES = { low: { label: "Low", color: "slate" }, normal: { label: "Normal", color: "cyan" }, high: { label: "High", color: "red" } };

export const OPEN_STATUSES = ["assigned", "in_progress", "changes_requested"];

export function isOverdue(assignment) {
  if (!assignment.dueDate || assignment.status === "approved" || assignment.status === "submitted") return false;
  return new Date(`${assignment.dueDate}T23:59:59`) < new Date();
}
