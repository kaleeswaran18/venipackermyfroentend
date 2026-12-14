import { useState } from "react";
import { X } from "lucide-react";
import api from "../../api/axios";

const STATUSES = ["Working", "Half Day", "Leave", "Permission", "Absent"];
const COLORS = {
  Working: "#16a34a",
  "Half Day": "#d97706",
  Leave: "#7c3aed",
  Permission: "#2563eb",
  Absent: "#dc2626",
};

const pad = (n) => String(n).padStart(2, "0");

const toISO = (date, time) => {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  const d = new Date(date);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const hoursBetween = (a, b) => {
  if (!a || !b) return 0;
  const min = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return ((min(b) - min(a) + 1440) % 1440) / 60;
};

export default function BulkAttendance({
  employees, date, dayKey, locationId, locationName, categories,
  defaultTimes, weekId, onClose, onDone,
}) {
  const [rows, setRows] = useState(() =>
    employees.map((emp) => {
      const d = emp.details?.[dayKey];
      return {
        emp,
        exists: Boolean(d),
        status: d ? emp.attendance[dayKey] : "",
        category: d?.workCategory || emp.workingCategory || "",
        ot: d?.otApplicable ? d.otHours : "",
        changed: false,
      };
    })
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = (id, patch) =>
    setRows((list) =>
      list.map((r) => (r.emp.id === id ? { ...r, ...patch, changed: true } : r))
    );

  const markRemaining = () =>
    setRows((list) =>
      list.map((r) => (r.status ? r : { ...r, status: "Working", changed: true }))
    );

  const buildDay = ({ emp, status, category, ot }) => {
    const old = emp.details?.[dayKey] || {};
    const off = status === "Leave" || status === "Absent";
    const full = status === "Working";
    const punchIn = off ? "" : old.punchIn || (full ? defaultTimes.punchIn : "");
    const punchOut = off ? "" : old.punchOut || (full ? defaultTimes.punchOut : "");
    const to = !off && old.transferWorker && old.toLocation ? old.toLocation : null;
    const otHours = off ? 0 : Number(ot) || 0;

    return {
      date,
      status,
      workCategory: full ? category || null : null,
      permanentLocationId: locationId,
      workLocationId: to || locationId,
      temporaryRelocation: Boolean(to),
      toLocationId: to,
      punchIn: toISO(dateObj, punchIn),
      punchOut: toISO(dateObj, punchOut),
      workingHours: hoursBetween(punchIn, punchOut),
      otApplicable: otHours > 0,
      otHours,
      advance: {
        amount: Number(old.advanceAmount) || 0,
        remark: old.advanceRemark || null,
      },
      remark: old.remark || null,
    };
  };

  const [y, m, dd] = date.split("-").map(Number);
  const dateObj = new Date(y, m - 1, dd);

  const save = async () => {
    const pending = rows.filter((r) => r.changed && r.status);
    if (!pending.length) return setError("Status edhuvum maathala.");

    setSaving(true);
    setError("");
    const failed = [];

    // one by one, so the weekly record is not overwritten
    for (const row of pending) {
      const day = buildDay(row);
      try {
        if (row.exists) {
          await api.patch(`/employee-attendance/${weekId}`, {
            locationId, employeeId: row.emp.id, date, day,
          });
        } else {
          await api.post("/employee-attendance", {
            date,
            locations: [
              { locationId, employees: [{ employeeId: row.emp.id, name: row.emp.name, day }] },
            ],
          });
        }
      } catch (e) {
        failed.push(`${row.emp.name}: ${e.response?.data?.message || e.message}`);
      }
    }

    setSaving(false);
    await onDone(pending.length - failed.length, failed);
  };

  const count = (s) => rows.filter((r) => r.status === s).length;

  return (
    <div className="attendance-details-overlay">
      <div className="attendance-details-modal" style={{ maxWidth: 1000, width: "96vw" }}>
        <div className="attendance-details-header">
          <div>
            <h2>Bulk Attendance - {locationName}</h2>
            <p>{`${pad(dd)}-${pad(m)}-${y}`}</p>
          </div>
          <button type="button" className="attendance-modal-close" onClick={onClose} disabled={saving}>
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: 16, maxHeight: "60vh", overflow: "auto" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 12 }}>
            {STATUSES.map((s) => (
              <strong key={s} style={{ color: COLORS[s] }}>{s}: {count(s)}</strong>
            ))}
            <button type="button" onClick={markRemaining} disabled={saving}>
              Mark remaining as Working
            </button>
          </div>

          <table className="employee-attendance-table">
            <thead>
              <tr><th>Employee</th><th>Status</th><th>Category</th><th>OT Hours</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.emp.id}>
                  <td>{r.emp.name}</td>
                  <td>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={saving}
                          onClick={() => update(r.emp.id, { status: s })}
                          style={{
                            padding: "5px 9px",
                            borderRadius: 6,
                            border: `1px solid ${COLORS[s]}`,
                            background: r.status === s ? COLORS[s] : "#fff",
                            color: r.status === s ? "#fff" : COLORS[s],
                            cursor: "pointer",
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <select
                      value={r.category}
                      disabled={saving || r.status !== "Working"}
                      onChange={(e) => update(r.emp.id, { category: e.target.value })}
                    >
                      <option value="">Select</option>
                      {categories.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td>
                    <input
                      type="number" min="0" step="0.5" style={{ width: 70 }}
                      value={r.ot}
                      disabled={saving || r.status === "Leave" || r.status === "Absent"}
                      onChange={(e) => update(r.emp.id, { ot: e.target.value })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && <p style={{ color: "#dc2626", padding: "0 16px" }}>{error}</p>}

        <div className="attendance-details-footer">
          <button type="button" className="attendance-cancel-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="attendance-save-btn" onClick={save} disabled={saving}>
            {saving ? "Saving..." : "Save All"}
          </button>
        </div>
      </div>
    </div>
  );
}
