import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const dash = (value) => (value === undefined || value === null || value === "" ? "-" : value);

// "2026-12-02" -> "02-12-2026"
const dateText = (key) => key.split("-").reverse().join("-");

/*
 * days: [{ dateKey, title, attendance, production, consumption, deliveries, history }]
 * Every list is an array of ready-made table rows.
 */
export function downloadDailyHistoryPdf({ days, locationName }) {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  let y = 0;

  const section = (title, color, head, body) => {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 16;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(17, 24, 39);
    doc.text(`${title} (${body.length})`, margin, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin },
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak" },
      headStyles: { fillColor: color },
      rowPageBreak: "avoid",
      head: [head],
      body: body.length
        ? body.map((row) => row.map(dash))
        : [[{ content: "No records.", colSpan: head.length, styles: { halign: "center" } }]],
    });
    y = doc.lastAutoTable.finalY + 9;
  };

  days.forEach((day, index) => {
    // Each date starts on a new page
    if (index > 0) doc.addPage();

    doc.setTextColor(17, 24, 39);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Veni Packers", margin, 14);
    doc.setFontSize(12);
    doc.text(`Daily History - ${day.title}`, margin, 22);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Attendance & Delivery location: ${locationName}`, margin, 28);
    y = 37;

    section(
      "Attendance", [22, 163, 74],
      ["Employee", "Status", "Work Category", "Location", "In", "Out", "Hours", "Remark"],
      day.attendance
    );
    section(
      "Production", [37, 99, 235],
      ["Product", "Company", "Values", "Location", "Remark", "Updated By"],
      day.production
    );
    section(
      "Consumption", [217, 119, 6],
      ["Name", "Type", "Values", "Location", "Remark", "Updated By"],
      day.consumption
    );
    section(
      "Customer Delivery", [124, 58, 237],
      ["Delivery No", "Customer / Company", "Location", "Status", "Product Details", "Tax", "Remarks"],
      day.deliveries
    );
    section(
      "Update History", [71, 85, 105],
      ["Time", "Type", "Action", "Location", "Details", "Old Value", "New Value", "Updated By"],
      day.history
    );
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }

  const first = dateText(days[0].dateKey);
  const last = dateText(days[days.length - 1].dateKey);
  doc.save(
    days.length === 1
      ? `Daily_History_${first}.pdf`
      : `Daily_History_${first}_to_${last}_${days.length}_days.pdf`
  );
}
