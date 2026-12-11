// Work assignments ("who prepares which question paper") and department HODs.
import { USE_MOCK, request } from "./api";
import { storage } from "./storage";
import { sleep, uid } from "../utils/helpers";
import { applyChanges, canSee, createAssignment as buildAssignment, createCommission as buildCommission, sortAssignments } from "../shared/assignments";

// ── Mock store ─────────────────────────────────────────────────
const SEED_DEPARTMENTS = {
  physics: { hodId: "u-teacher" },
  chemistry: { hodId: "u-t2" },
  mathematics: { hodId: "" },
  biology: { hodId: "" },
};

const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const seedAssignments = () => {
  const admin = { id: "u-admin", fullName: "Anita Rao", role: "admin" };
  return [
    buildAssignment(
      { title: "JEE Main Mock Test 3 – Physics", departmentId: "physics", assigneeId: "u-teacher", assigneeName: "Rahul Verma", taskType: "prepare", examId: "jee-main", dueDate: inDays(5), priority: "high", instructions: "Cover Mechanics and Electrostatics. Keep 30% hard questions." },
      admin,
      "as-seed-1"
    ),
    buildAssignment(
      { title: "NEET UG Practice Paper – Chemistry", departmentId: "chemistry", assigneeId: "u-t2", assigneeName: "Meera Iyer", taskType: "prepare", examId: "neet-ug", dueDate: inDays(9), priority: "normal", instructions: "Organic chemistry focus, Class 12 syllabus." },
      admin,
      "as-seed-2"
    ),
  ];
};

const mockDepartments = () => storage.get("departments") ?? (storage.set("departments", SEED_DEPARTMENTS), SEED_DEPARTMENTS);
const mockAssignments = () => storage.get("assignments") ?? (storage.set("assignments", seedAssignments()), storage.get("assignments"));
const saveAssignments = (list) => storage.set("assignments", list);

// ── Departments ────────────────────────────────────────────────
// Returns { [departmentId]: { hodId } }
export async function getDepartments() {
  if (!USE_MOCK) return request("/departments");
  await sleep(150);
  return mockDepartments();
}

export async function setHod(departmentId, hodId, user) {
  if (!USE_MOCK) return request(`/departments/${departmentId}`, { method: "PUT", body: { hodId } });
  await sleep(250);
  if (user?.role !== "admin") throw new Error("Only administrators can appoint HODs.");
  const departments = { ...mockDepartments(), [departmentId]: { hodId: hodId || "" } };
  storage.set("departments", departments);
  return departments;
}

// ── Assignments ────────────────────────────────────────────────
export async function listAssignments(user) {
  if (!USE_MOCK) return request("/assignments");
  await sleep(250);
  const departments = mockDepartments();
  return sortAssignments(mockAssignments().filter((a) => canSee(a, user, departments)));
}

export async function createAssignment(data, user) {
  if (!USE_MOCK) return request("/assignments", { method: "POST", body: data });
  await sleep(350);
  const created = buildAssignment(data, user, uid("as"));
  saveAssignments([created, ...mockAssignments()]);
  return created;
}

// Commission an exam: one "prepare paper" assignment per subject. Returns the created assignments.
export async function createCommission(data, user) {
  if (!USE_MOCK) return request("/commissions", { method: "POST", body: data });
  await sleep(400);
  const created = buildCommission(data, user, () => uid("as"));
  saveAssignments([...created, ...mockAssignments()]);
  return created;
}

// `changes` = admin edit fields, or { action: "start" | "submit" | "approve" | "request_changes", paperId?, note? }
export async function updateAssignment(id, changes, user) {
  if (!USE_MOCK) return request(`/assignments/${id}`, { method: "PATCH", body: changes });
  await sleep(300);
  const list = mockAssignments();
  const current = list.find((a) => a.id === id);
  if (!current) throw new Error("Assignment not found.");
  const updated = applyChanges(current, changes, user, mockDepartments());
  saveAssignments(list.map((a) => (a.id === id ? updated : a)));
  return updated;
}

export async function deleteAssignment(id, user) {
  if (!USE_MOCK) return request(`/assignments/${id}`, { method: "DELETE" });
  await sleep(250);
  if (user?.role !== "admin") throw new Error("Only administrators can delete assignments.");
  saveAssignments(mockAssignments().filter((a) => a.id !== id));
}
