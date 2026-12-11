import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, CalendarDays } from "lucide-react";

import Card from "../ui/Card";
import Badge from "../ui/Badge";
import EmptyState from "../ui/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { ASSIGNMENT_STATUS, OPEN_STATUSES, getDepartment, isOverdue } from "../../data/departments";
import { listAssignments } from "../../services/assignmentService";
import { formatDate } from "../../utils/helpers";

// Dashboard panel: admins see institute-wide progress, teachers see what is assigned to them.
export default function AssignmentsWidget({ className = "" }) {
  const { user, isAdmin } = useAuth();
  const [list, setList] = useState(null);

  useEffect(() => {
    listAssignments(user).then(setList).catch(() => setList([]));
  }, [user]);

  if (!list) return null;

  const relevant = isAdmin ? list : list.filter((a) => a.assigneeId === user.id || a.status === "submitted");
  if (!isAdmin && !relevant.length) return null;

  const open = list.filter((a) => OPEN_STATUSES.includes(a.status));
  const toReview = list.filter((a) => a.status === "submitted" && a.assigneeId !== user.id);
  const overdue = list.filter(isOverdue);
  const shown = (isAdmin ? [...toReview, ...open] : relevant.filter((a) => OPEN_STATUSES.includes(a.status) || (a.status === "submitted" && a.assigneeId !== user.id))).slice(0, 5);

  return (
    <Card
      title={isAdmin ? "Work assignments" : "Your assignments"}
      subtitle={`${open.length} open · ${toReview.length} awaiting review${overdue.length ? ` · ${overdue.length} overdue` : ""}`}
      className={className}
      bodyClassName="p-0"
      actions={<Link to="/assignments" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">{isAdmin ? "Manage" : "View all"}</Link>}
    >
      {shown.length ? (
        <ul className="divide-y divide-slate-100">
          {shown.map((a) => {
            const status = ASSIGNMENT_STATUS[a.status];
            const late = isOverdue(a);
            return (
              <li key={a.id}>
                <Link to="/assignments" className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                  <span className="rounded-lg bg-slate-100 p-2 text-slate-500"><ClipboardList className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{a.title}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      {a.assigneeId === user.id ? "You" : a.assigneeName} · {a.subjectName || getDepartment(a.departmentId)?.name}
                      {a.dueDate && (
                        <span className={`inline-flex items-center gap-1 ${late ? "font-medium text-red-600" : ""}`}><CalendarDays className="h-3 w-3" />{formatDate(a.dueDate)}</span>
                      )}
                    </span>
                  </span>
                  <Badge color={late ? "red" : status.color}>{late ? "Overdue" : status.label}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={ClipboardList} title="All caught up" message={isAdmin ? "No open work. Commission the next exam to get papers prepared." : "Nothing pending right now."} />
      )}
    </Card>
  );
}
