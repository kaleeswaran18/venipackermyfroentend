import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// Daily history: location wise -> attendance, production, consumption,
// delivery, update history, stock
const M = 7;
const HEAD = [63, 90, 84];
const ORDER = ["Working", "Half Day", "Permission", "Leave"];

const clean = (v) => (v === undefined || v === null || v === "" ? "-" : String(v).replace(/₹/g, "Rs "));
const money = (v) => (Number.isFinite(Number(v)) ? String(Math.round(Number(v) * 100) / 100) : v);
const dropZeros = (text) =>
  String(text || "").split(", ").filter((p) => !/: 0$/.test(p)).join(", ") || "0";

// delivery product text -> one line per product: Field Ordered/Delivered/Pending/Stock
const compactProducts = (text) =>
  String(text || "").split("\n\n").map((block) => {
    const [name, ...lines] = block.split("\n");
    const parts = lines.map((line) => {
      const price = line.match(/^Rate: (.*), Amount: (.*)$/);
      if (price) {
        const [rate, amount] = [money(price[1]), money(price[2])];
        return rate === amount ? `Rs ${amount}` : `Rate ${rate}, Amt ${amount}`;
      }
      const f = line.match(/^(.*): Ordered (\S+), Delivered (\S+), Pending ([^,\s]+)(?:, Stock Deducted (\S+))?$/);
      return f ? `${f[1]} ${f.slice(2).filter((x) => x !== undefined).join("/")}` : null;
    }).filter(Boolean);
    return [name, ...parts].join(" | ");
  }).join("\n");

const shortTime = (v) => clean(v).replace(/ ?[ap]\.?m\.?/gi, "");

// one row per status: names with work category, time only when it differs from the common one
function attendanceRows(rows) {
  const statuses = [...new Set([...ORDER, ...rows.map((r) => r[1])])];
  return statuses.map((status) => {
    const list = rows.filter((r) => r[1] === status);
    if (!list.length) return null;
    const timeOf = (r) =>
      shortTime(r[4]) === "-" && shortTime(r[5]) === "-" ? "" : `${shortTime(r[4])}-${shortTime(r[5])}, ${clean(r[6])}h`;
    const times = list.map(timeOf);
    const common = [...times].sort((a, b) => times.filter((t) => t === b).length - times.filter((t) => t === a).length)[0];
    const names = list.map((r, i) => {
      const extra = [r[2], times[i] !== common ? times[i] : "", r[7]].filter((x) => x && x !== "-").join(", ");
      return extra ? `${r[0]} (${extra})` : r[0];
    });
    return [`${status} (${list.length})`, common || "-", names.join(",  ")];
  }).filter(Boolean);
}

// company -> "Product: Base 5, Top 2"  (M CITY first)
function stockRows(rows) {
  const companies = [...new Set(rows.map((r) => r.company || "-"))].sort(
    (a, b) => /m\s*city/i.test(b) - /m\s*city/i.test(a) || a.localeCompare(b)
  );
  return companies.map((company) => {
    const list = rows
      .filter((r) => (r.company || "-") === company)
      .map((r) => {
        const values = Object.entries(r.values || {}).filter(([, v]) => Number(v) !== 0);
        return values.length ? `${r.product}: ${values.map(([k, v]) => `${k} ${v}`).join(", ")}` : null;
      })
      .filter(Boolean);
    return [company, list.join("   |   ") || "No stock"];
  });
}

const locationsOf = (day, stock) => [...new Set([
  ...day.attendance.map((r) => r[3]),
  ...day.production.map((r) => r[3]),
  ...day.consumption.map((r) => r[3]),
  ...day.deliveries.map((r) => r[2]),
  ...day.history.map((r) => r[3]),
  ...stock.map((r) => r.location),
])].filter(Boolean).sort();

function drawDay(doc, day, locationName, stock, size) {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const start = doc.getNumberOfPages();

  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(0);
  doc.text("Veni Packers", M, M + 3);
  doc.setFontSize(9).text(`Daily History - ${day.title}`, width - M, M + 3, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(7.5).text(`Location: ${locationName}`, M, M + 7);
  let y = M + 9;

  const table = (label, head, body, columnStyles = {}) => {
    if (!body.length) {
      if (y + 3 > height - M) { doc.addPage(); y = M; }
      doc.setFont("helvetica", "normal").setFontSize(size).setTextColor(110);
      doc.text(`${label}: No records`, M, y + 2.3);
      y += 3.4;
      return;
    }
    autoTable(doc, {
      startY: y,
      theme: "grid",
      margin: { left: M, right: M, top: M, bottom: M },
      rowPageBreak: "avoid",
      styles: { fontSize: size, cellPadding: 0.55, textColor: 20, lineWidth: 0.1, overflow: "linebreak" },
      headStyles: { fillColor: [230, 236, 234], textColor: 20, fontStyle: "bold" },
      head: [
        [{ content: `${label}`, colSpan: head.length, styles: { fillColor: [255, 255, 255], textColor: HEAD, fontSize: size + 0.5 } }],
        head,
      ],
      body: body.map((r) => r.map(clean)),
      columnStyles,
    });
    y = doc.lastAutoTable.finalY + 1.2;
  };

  locationsOf(day, stock).forEach((loc) => {
    const at = (rows, i) => rows.filter((r) => r[i] === loc);
    const attendance = at(day.attendance, 3);
    if (y + 22 > height - M) { doc.addPage(); y = M; }

    doc.setFillColor(...HEAD).rect(M, y, width - M * 2, 5, "F");
    doc.setFont("helvetica", "bold").setFontSize(size + 2).setTextColor(255);
    doc.text(`LOCATION: ${loc}`, M + 2, y + 3.6);
    y += 5.8;

    table(`Attendance (${attendance.length})`, ["Status", "In-Out", "Employees (Work)"], attendanceRows(attendance),
      { 0: { cellWidth: 22, fontStyle: "bold" }, 1: { cellWidth: 26 } });

    const production = at(day.production, 3);
    table(`Production (${production.length})`, ["Product", "Company", "Values", "Remark", "Updated By"],
      production.map((r) => [r[0], r[1], dropZeros(r[2]), r[4], r[5]]), { 2: { cellWidth: 75 } });

    const consumption = at(day.consumption, 3);
    table(`Consumption (${consumption.length})`, ["Name", "Type", "Values", "Remark", "Updated By"],
      consumption.map((r) => [r[0], r[1], r[2], r[4], r[5]]), { 2: { cellWidth: 75 } });

    const deliveries = at(day.deliveries, 2);
    table(`Customer Delivery (${deliveries.length})`,
      ["Delivery No", "Customer", "Status", "Products (Ordered/Delivered/Pending/Stock)", "Tax", "Remarks"],
      deliveries.map((r) => [r[0], String(r[1]).replace(/\n/g, " - "), r[3], compactProducts(r[4]), r[5], r[6]]),
      { 0: { cellWidth: 20 }, 1: { cellWidth: 28 }, 2: { cellWidth: 15 }, 4: { cellWidth: 9 }, 5: { cellWidth: 18 } });

    const history = at(day.history, 3);
    table(`Update History (${history.length})`, ["Time", "Type", "Action", "Details", "Old Value", "New Value", "By"],
      history.map((r) => [r[0], r[1], r[2], r[4], r[5], r[6], r[7]].map((c) => String(c ?? "-").replace(/\n/g, " - "))),
      { 0: { cellWidth: 23 }, 5: { cellWidth: 62 } });

    table("Overall Stock", ["Company", "Product: Stock"], stockRows(stock.filter((r) => r.location === loc)),
      { 0: { cellWidth: 30, fontStyle: "bold" } });
    y += 1;
  });

  return doc.getNumberOfPages() - start + 1;
}

// largest font that fits one A4 page; very busy days continue on the next page
function fitSize(day, locationName, stock) {
  for (let size = 7.5; size >= 5.5; size -= 0.25) {
    if (drawDay(new jsPDF(), day, locationName, stock, size) === 1) return size;
  }
  return 6.5;
}

export function buildDailyHistoryPdf({ days, locationName, stock = [] }) {
  const doc = new jsPDF();
  // only the chosen location's stock when a location filter is on
  const rows = locationName === "All Locations" ? stock : stock.filter((r) => r.location === locationName);
  const now = new Date().toLocaleString("en-IN");
  days.forEach((day, index) => {
    if (index) doc.addPage();
    drawDay(doc, day, `${locationName}   |   Stock as on ${now}`, rows, fitSize(day, locationName, rows));
  });
  return doc;
}

export function downloadDailyHistoryPdf({ days, locationName, stock }) {
  const keys = days.map((d) => d.dateKey);
  const name = keys.length === 1 ? keys[0] : `${keys[0]}_to_${keys[keys.length - 1]}`;
  buildDailyHistoryPdf({ days, locationName, stock }).save(`daily-history_${name}.pdf`);
}
