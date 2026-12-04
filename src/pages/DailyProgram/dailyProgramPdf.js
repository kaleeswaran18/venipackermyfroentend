import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// "14:30" -> "02:30 PM"
const timeText = (value) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || "");
  if (!match) return value || "-";
  const hour = Number(match[1]);
  return `${String(hour % 12 || 12).padStart(2, "0")}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
};

// date is "DD-MM-YYYY"
export function downloadDailyProgramPdf({ date, programs }) {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  const [day, month, year] = date.split("-").map(Number);
  const weekday = new Date(year, month - 1, day).toLocaleDateString("en-IN", { weekday: "long" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("Veni Packers", margin, 15);
  doc.setFontSize(12);
  doc.text(`Daily Program - ${date} (${weekday})`, margin, 23);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Total Programs: ${programs.length}`, pageWidth - margin, 23, { align: "right" });

  const sorted = [...programs].sort((a, b) => (a.time || "").localeCompare(b.time || ""));

  autoTable(doc, {
    startY: 28,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: [37, 99, 235] },
    rowPageBreak: "avoid",
    columnStyles: {
      0: { cellWidth: 13 },
      1: { cellWidth: 22 },
      2: { cellWidth: 45 },
      3: { cellWidth: 32 },
      4: { cellWidth: 38 },
      6: { cellWidth: 25 },
    },
    head: [[
      "S.No", "Time", "Customer / Company", "Meeting With",
      "Location", "Purpose", "Status", "Remarks",
    ]],
    body: sorted.map((item, index) => [
      index + 1,
      timeText(item.time),
      item.customer || "-",
      item.person || "-",
      item.location || "-",
      item.purpose || "-",
      item.status || "-",
      item.remarks || "-",
    ]),
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }

  doc.save(`Daily_Program_${date}.pdf`);
}
