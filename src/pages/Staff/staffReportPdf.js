import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// jsPDF default font does not support the ₹ symbol, so "Rs." is used
const money = (value) => `Rs. ${Number(value || 0).toLocaleString("en-IN")}`;

const formatTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
};

const formatTimestamp = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
};

const otText = (item) => {
  if (item?.otType === "Day") return `${item.otDays || 0} day(s)`;
  if (item?.otType === "Hours") return `${item.otHours || 0} hrs`;
  if (item?.otType === "Time Between") {
    return `${item.otStartTime || "-"} to ${item.otEndTime || "-"}`;
  }
  return "-";
};

const advanceTotal = (item) =>
  (item?.advances || []).reduce((sum, a) => sum + Number(a.amount || 0), 0);

// Never printed: secrets and internal database fields
const HIDDEN = /password|token|secret|otp|salt|hash|^_id$|^id$|^__v$/i;

const label = (key) =>
  key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const show = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (Array.isArray(value)) return value.map(show).join("; ") || "-";
  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([k]) => !HIDDEN.test(k))
      .map(([k, v]) => `${label(k)}: ${show(v)}`)
      .join(", ") || "-";
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatTimestamp(value);
  return String(value);
};

const extras = (object, known) =>
  Object.entries(object || {})
    .filter(([k]) => !known.includes(k) && !HIDDEN.test(k))
    .map(([k, v]) => [label(k), show(v)]);

// One row per day, same date rules as the report screen
const buildRows = (record, month, year) => {
  const today = new Date();
  const isCurrent = month === today.getMonth() && year === today.getFullYear();
  const days = isCurrent ? today.getDate() : new Date(year, month + 1, 0).getDate();

  return Array.from({ length: days }, (_, index) => ({
    day: index + 1,
    record: (record?.attendance || []).find((item) => {
      const date = new Date(item.date);
      return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === index + 1;
    }),
  }));
};

const buildSummary = (rows) =>
  rows.reduce((total, { record: item }) => {
    if (!item) return total;
    total.workingHours += Number(item.workingHours || 0);
    if (item.otType === "Day") total.otDays += Number(item.otDays || 0);
    if (item.otType === "Hours") total.otHours += Number(item.otHours || 0);
    if (item.otType === "Time Between" && item.otStartTime && item.otEndTime) {
      const toMinutes = (value) => {
        const [h, m] = value.split(":").map(Number);
        return h * 60 + m;
      };
      total.otBetweenMinutes += (toMinutes(item.otEndTime) - toMinutes(item.otStartTime) + 1440) % 1440;
    }
    total.advance += advanceTotal(item);
    return total;
  }, { workingHours: 0, otDays: 0, otHours: 0, otBetweenMinutes: 0, advance: 0 });

export function downloadStaffReportPdf({ staff }) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  let month = 0;
  let year = 0;

  const formatDay = (day) =>
    new Date(Date.UTC(year, month, day)).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      weekday: "short",
      timeZone: "UTC",
    });

  // Draws a heading followed by a table, moving to a new page if needed
  let y = 0;
  const section = (title, options) => {
    if (y > pageHeight - 45) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(17, 24, 39);
    doc.text(title, margin, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin },
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235] },
      rowPageBreak: "avoid",
      ...options,
    });
    y = doc.lastAutoTable.finalY + 10;
  };

  // ---------- Header ----------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Veni Packers", margin, 18);
  doc.setFontSize(12);
  doc.text("Staff Full Report", margin, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Name: ${staff?.staffName || "-"}`, margin, 34);
  doc.text(`Phone: ${staff?.phoneNumber || "-"}`, margin, 40);
  doc.text(`Monthly Salary: ${money(staff?.monthlySalary)}`, pageWidth - margin, 34, { align: "right" });
  doc.text(`Generated: ${formatTimestamp(new Date())}`, pageWidth - margin, 40, { align: "right" });
  y = 50;

  const details = extras(staff, ["monthlyRecords", "staffName", "phoneNumber", "monthlySalary"]);
  if (details.length) {
    section("Staff Details", { head: [["Field", "Value"]], body: details });
  }

  const records = [...(staff?.monthlyRecords || [])].sort(
    (a, b) => Number(a.year) - Number(b.year) || Number(a.month) - Number(b.month)
  );
  if (!records.length) {
    section("Monthly Records", { body: [["No monthly records found."]] });
  }

  records.forEach((monthlyRecord, index) => {
  month = Number(monthlyRecord.month) - 1;
  year = Number(monthlyRecord.year);
  const rows = buildRows(monthlyRecord, month, year);
  const summary = buildSummary(rows);

  // Each month starts on a new page
  if (index > 0 || details.length) {
    doc.addPage();
    y = 18;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(37, 99, 235);
  doc.text(new Date(year, month, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" }), margin, y);
  y += 10;

  // ---------- Summary with dates ----------
  const pick = (...statuses) => rows.filter((r) => statuses.includes(r.record?.dayInWork));
  const dateList = (list) => list.map((r) => formatDay(r.day)).join(",  ") || "-";

  const groups = [
    ["Working Days", pick("Full Day", "Half Day")],
    ["Full Days", pick("Full Day")],
    ["Half Days", pick("Half Day")],
    ["Leave", pick("Leave")],
    ["Permission", pick("Permission")],
    ["Not Marked", rows.filter((r) => !r.record?.dayInWork)],
  ];

  section("Attendance Summary", {
    head: [["Type", "Count", "Dates"]],
    body: groups.map(([label, list]) => [label, list.length, dateList(list)]),
    columnStyles: {
      0: { cellWidth: 32, fontStyle: "bold" },
      1: { cellWidth: 16, halign: "center" },
    },
  });

  const minutes = summary.otBetweenMinutes;
  section("Hours, OT and Advance Totals", {
    head: [["Working Hours", "OT Days", "OT Hours", "Time Between OT", "Total Advances"]],
    body: [[
      `${summary.workingHours.toFixed(2)} hrs`,
      summary.otDays,
      `${summary.otHours.toFixed(2)} hrs`,
      `${Math.floor(minutes / 60)}h ${minutes % 60}m`,
      money(summary.advance),
    ]],
  });

  // ---------- Date-wise details ----------
  const colors = {
    "Full Day": [22, 163, 74],
    "Half Day": [217, 119, 6],
    Leave: [220, 38, 38],
    Permission: [124, 58, 237],
    "Not Marked": [100, 116, 139],
  };

  section("Date-wise Attendance", {
    head: [["Date", "Status", "Punch In", "Punch Out", "Hours", "OT", "Advance"]],
    body: rows.map(({ day, record }) => [
      formatDay(day),
      record?.dayInWork || "Not Marked",
      formatTime(record?.punchIn),
      formatTime(record?.punchOut),
      record?.workingHours ?? "-",
      otText(record),
      advanceTotal(record) ? money(advanceTotal(record)) : "-",
    ]),
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 1) {
        data.cell.styles.textColor = colors[data.cell.raw] || [17, 24, 39];
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  // ---------- Advance details ----------
  const advances = rows.flatMap(({ day, record }) =>
    (record?.advances || []).map((a) => [formatDay(day), money(a.amount), a.paymentMode || "-"])
  );
  if (advances.length) {
    section("Advance Details", { head: [["Date", "Amount", "Payment Mode"]], body: advances });
  }

  // ---------- Salary payment (saved values only) ----------
  const isPaid = monthlyRecord?.paymentStatus === "Paid";
  section("Monthly Salary Payment", {
    head: [["Payment Status", "Paid Amount", "Paid At"]],
    body: [[
      monthlyRecord?.paymentStatus || "Unpaid",
      money(monthlyRecord?.paidAmount),
      formatTimestamp(monthlyRecord?.paidAt),
    ]],
    headStyles: { fillColor: isPaid ? [22, 163, 74] : [220, 38, 38] },
  });

  const history = monthlyRecord?.paymentHistory || [];
  if (history.length) {
    section("Payment History", {
      head: [["Changed On", "Action", "Status", "Amount", "Paid At"]],
      body: history.map((h) => [
        formatTimestamp(h.changedAt),
        h.action || "UPDATE",
        h.paymentStatus || "-",
        money(h.paidAmount),
        formatTimestamp(h.paidAt),
      ]),
    });
  }

  // ---------- Any other fields the API returns ----------
  const monthExtras = extras(monthlyRecord, [
    "month", "year", "attendance", "paymentStatus", "paidAmount", "paidAt", "paymentHistory",
  ]);
  if (monthExtras.length) {
    section("Other Month Details", { head: [["Field", "Value"]], body: monthExtras });
  }

  const dayExtras = rows
    .map(({ day, record }) => [
      formatDay(day),
      extras(record, [
        "date", "dayInWork", "punchIn", "punchOut", "workingHours",
        "otType", "otDays", "otHours", "otStartTime", "otEndTime", "advances",
      ]).map(([k, v]) => `${k}: ${v}`).join(", "),
    ])
    .filter(([, text]) => text);
  if (dayExtras.length) {
    section("Other Attendance Details", { head: [["Date", "Details"]], body: dayExtras });
  }
  });

  // ---------- Page numbers ----------
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  const safeName = (staff?.staffName || "Staff").trim().replace(/[^\p{L}\p{N}]+/gu, "_");
  doc.save(`${safeName}_Full_Report.pdf`);
}
