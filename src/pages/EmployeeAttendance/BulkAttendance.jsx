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
  locations = [],
}) {
  const [y, m, dd] = date.split("-").map(Number);
  const dateObj = new Date(y, m - 1, dd);

  const [rows, setRows] = useState(() =>
    employees.map((emp) => {
      const d = emp.details?.[dayKey];
      return {
        emp,
        exists: Boolean(d),
        status: d ? emp.attendance[dayKey] : "",
        category: d?.workCategory || emp.workingCategory || "",
        ot: d?.otApplicable ? d.otHours : "",
        transfer: Boolean(d?.transferWorker),            // default: No
        toLocation: d?.transferWorker ? d.toLocation || "" : "",
        advance: Number(d?.advanceAmount) > 0 ? d.advanceAmount : "",
        changed: false,
      };
    })
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const otherLocations = locations.filter(
    (l) => String(l._id) !== String(locationId)
  );

  const update = (id, patch) =>
    setRows((list) =>
      list.map((r) => (r.emp.id === id ? { ...r, ...patch, changed: true } : r))
    );

  const markRemaining = () =>
    setRows((list) =>
      list.map((r) => (r.status ? r : { ...r, status: "Working", changed: true }))
    );

  const isOff = (status) => status === "Leave" || status === "Absent";

  const buildDay = ({ emp, status, category, ot, transfer, toLocation, advance }) => {
    const old = emp.details?.[dayKey] || {};
    const off = isOff(status);
    const full = status === "Working";
    const punchIn = off ? "" : old.punchIn || (full ? defaultTimes.punchIn : "");
    const punchOut = off ? "" : old.punchOut || (full ? defaultTimes.punchOut : "");
    const to = !off && transfer && toLocation ? toLocation : null;
    const otHours = off ? 0 : Number(ot) || 0;
    const advanceAmount = status === "Leave" ? 0 : Number(advance) || 0;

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
        amount: advanceAmount,
        remark: old.advanceRemark || null,
      },
      remark: old.remark || null,
    };
  };

  const save = async () => {
    const pending = rows.filter((r) => r.changed && r.status);
    if (!pending.length) return setError("Status edhuvum maathala.");

    // Transfer = Yes la To Location kattayam
    const missing = pending.filter(
      (r) => !isOff(r.status) && r.transfer && !r.toLocation
    );
    if (missing.length) {
      return setError(
        `To Location select pannunga: ${missing.map((r) => r.emp.name).join(", ")}`
      );
    }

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
      <div className="attendance-details-modal" style={{ maxWidth: 1200, width: "96vw" }}>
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
              <tr>
                <th>Employee</th>
                <th>Status</th>
                <th>Category</th>
                <th>Transfer Worker</th>
                <th>To Location</th>
                <th>OT Hours</th>
                <th>Advance (₹)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const off = isOff(r.status);

                return (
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
                      <select
                        value={r.transfer ? "yes" : "no"}
                        disabled={saving || off || !r.status}
                        onChange={(e) => {
                          const yes = e.target.value === "yes";
                          update(r.emp.id, {
                            transfer: yes,
                            toLocation: yes ? r.toLocation : "",
                          });
                        }}
                      >
                        <option value="no">No</option>
                        <option value="yes">Yes</option>
                      </select>
                    </td>

                    <td>
                      <select
                        value={r.toLocation}
                        disabled={saving || off || !r.transfer}
                        onChange={(e) => update(r.emp.id, { toLocation: e.target.value })}
                        style={
                          r.transfer && !off && !r.toLocation
                            ? { borderColor: "#dc2626" }
                            : undefined
                        }
                      >
                        <option value="">Select Location</option>
                        {otherLocations.map((l) => (
                          <option key={l._id} value={l._id}>{l.name}</option>
                        ))}
                      </select>
                    </td>

                    <td>
                      <input
                        type="number" min="0" step="0.5" style={{ width: 70 }}
                        value={r.ot}
                        disabled={saving || off}
                        onChange={(e) => update(r.emp.id, { ot: e.target.value })}
                      />
                    </td>

                    <td>
                      <input
                        type="number" min="0" style={{ width: 90 }}
                        placeholder="0"
                        value={r.advance}
                        disabled={saving || r.status === "Leave" || !r.status}
                        onChange={(e) => update(r.emp.id, { advance: e.target.value })}
                      />
                    </td>
                  </tr>
                );
              })}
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
