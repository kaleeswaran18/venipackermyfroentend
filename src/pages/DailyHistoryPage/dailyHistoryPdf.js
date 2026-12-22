import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const M = 7; // page margin (mm)
const HEAD = [63, 90, 84];

const clean = (v) => (v === undefined || v === null || v === "" ? "-" : String(v));
const money = (v) => (Number.isFinite(Number(v)) ? String(Math.round(Number(v) * 100) / 100) : v);

// "Base: 10, Reaper: 0" -> "Base: 10" (production values only)
const dropZeros = (text) =>
  String(text || "").split(", ").filter((p) => !/: 0$/.test(p)).join(", ") || "0";

// Delivery product text -> one line per product
const compactProducts = (text) =>
  String(text || "")
    .split("\n\n")
    .map((block) => {
      const [name, ...lines] = block.split("\n");
      const parts = lines
        .map((line) => {
          const price = line.match(/^Rate: (.*), Amount: (.*)$/);
          if (price) {
            const [rate, amount] = [money(price[1]), money(price[2])];
            return rate === amount ? `Rs ${amount}` : `Rate ${rate}, Amt ${amount}`;
          }
          const f = line.match(
            /^(.*): Ordered (\S+), Delivered (\S+), Pending ([^,\s]+)(?:, Stock Deducted (\S+))?$/
          );
          // Field: Ordered/Delivered/Pending/Stock
          return f ? `${f[1]} ${f.slice(2).filter((x) => x !== undefined).join("/")}` : null;
        })
        .filter(Boolean); // category line (same as company) is skipped
      return [name, ...parts].join("  |  ");
    })
    .join("\n");

function drawDay(doc, day, locationName, size) {
  const width = doc.internal.pageSize.getWidth();
  const start = doc.getNumberOfPages();

  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(0);
  doc.text("Veni Packers", M, M + 3);
  doc.setFontSize(9).text(`Daily History - ${day.title}`, width - M, M + 3, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(7.5);
  doc.text(`Location: ${locationName}`, M, M + 7);

  let y = M + 10;

  const base = {
    theme: "grid",
    styles: { fontSize: size, cellPadding: 0.6, overflow: "linebreak", textColor: 20, lineWidth: 0.1 },
    headStyles: { fillColor: HEAD, textColor: 255, fontStyle: "bold" },
  };

  const title = (text) => {
    doc.setFont("helvetica", "bold").setFontSize(size + 1.5).setTextColor(...HEAD);
    doc.text(text, M, y + 2.5);
    y += 3.8;
  };

  const table = (label, head, rows, columnStyles = {}) => {
    title(`${label} (${rows.length})`);
    if (!rows.length) {
      doc.setFont("helvetica", "normal").setFontSize(size).setTextColor(100);
      doc.text("No records.", M, y + 2);
      y += 4.5;
      return;
    }
    autoTable(doc, {
      ...base,
      startY: y,
      margin: { left: M, right: M, top: M, bottom: M },
      head: [head],
      body: rows.map((r) => r.map(clean)),
      columnStyles,
    });
    y = doc.lastAutoTable.finalY + 2;
  };

  // ---------- ATTENDANCE: two tables side by side ----------
  const count = {};
  day.attendance.forEach((r) => (count[r[1]] = (count[r[1]] || 0) + 1));
  const summary = Object.entries(count).map(([k, v]) => `${k}: ${v}`).join(", ");
  title(`Attendance (${day.attendance.length})${summary ? ` - ${summary}` : ""}`);

  // name, status, category, location, in-out, hours, (remark only if any)
  const hasRemark = day.attendance.some((r) => r[7] && r[7] !== "-");
  const attRows = day.attendance.map(([name, status, cat, loc, inT, outT, hrs, remark]) => {
    const time = clean(inT) === "-" && clean(outT) === "-" ? "-" : `${clean(inT)}-${clean(outT)}`;
    const row = [name, status, cat, loc, time.replace(/ ?[ap]\.?m\.?/gi, ""), hrs];
    return (hasRemark ? [...row, remark] : row).map(clean);
  });

  if (attRows.length) {
    const half = Math.ceil(attRows.length / 2);
    const colW = (width - M * 2 - 3) / 2;
    const top = y;
    const firstPage = doc.getNumberOfPages();
    let bottom = y;
    [attRows.slice(0, half), attRows.slice(half)].forEach((rows, i) => {
      if (!rows.length) return;
      doc.setPage(firstPage);
      const left = M + i * (colW + 3);
      autoTable(doc, {
        ...base,
        startY: top,
        margin: { left, right: width - left - colW, top: M, bottom: M },
        head: [["Employee", "Status", "Work", "Loc", "In-Out", "Hrs", ...(hasRemark ? ["Remark"] : [])]],
        body: rows,
        didParseCell: (d) => {
          if (d.section === "body" && d.column.index === 1 && d.cell.raw !== "Working") {
            d.cell.styles.fontStyle = "bold";
            d.cell.styles.textColor = d.cell.raw === "Leave" ? [185, 28, 28] : [180, 83, 9];
          }
        },
      });
      bottom = Math.max(bottom, doc.lastAutoTable.finalY);
    });
    y = bottom + 2;
  }

  // ---------- OTHER SECTIONS ----------
  table(
    "Production",
    ["Product", "Company", "Values", "Location", "Remark", "Updated By"],
    day.production.map((r) => [r[0], r[1], dropZeros(r[2]), r[3], r[4], r[5]]),
    { 2: { cellWidth: 60 } }
  );

  if (day.consumption.length) {
    table("Consumption", ["Name", "Type", "Values", "Location", "Remark", "Updated By"], day.consumption);
  } else {
    table("Consumption", [], []);
  }

  table(
    "Customer Delivery",
    ["Delivery No", "Customer", "Loc", "Status", "Products (Ordered/Delivered/Pending/Stock)", "Tax", "Remarks"],
    day.deliveries.map((r) => [
      r[0], r[1], r[2], r[3], compactProducts(r[4]), r[5], r[6],
    ]),
    { 0: { cellWidth: 19 }, 1: { cellWidth: 17 }, 2: { cellWidth: 8 }, 3: { cellWidth: 15 }, 5: { cellWidth: 8 }, 6: { cellWidth: 15 } }
  );

  table(
    "Update History",
    ["Time", "Type", "Action", "Loc", "Details", "Old Value", "New Value", "By"],
    day.history.map((r) => r.map((c) => String(c ?? "-").replace(/\n/g, " - "))),
    { 6: { cellWidth: 55 } }
  );

  return doc.getNumberOfPages() - start + 1;
}

// Largest font that fits the day on one A4 page
function fitSize(day, locationName) {
  for (let size = 7.5; size > 5.5; size -= 0.25) {
    if (drawDay(new jsPDF(), day, locationName, size) === 1) return size;
  }
  return 5.5; // very busy day: it continues on a second page
}

export function buildDailyHistoryPdf({ days, locationName }) {
  const doc = new jsPDF();
  days.forEach((day, index) => {
    if (index) doc.addPage();
    drawDay(doc, day, locationName, fitSize(day, locationName));
  });
  return doc;
}

export function downloadDailyHistoryPdf({ days, locationName }) {
  const keys = days.map((d) => d.dateKey);
  const name = keys.length === 1 ? keys[0] : `${keys[0]}_to_${keys[keys.length - 1]}`;
  buildDailyHistoryPdf({ days, locationName }).save(`daily-history_${name}.pdf`);
}
