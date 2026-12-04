import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// "2026-11-14" -> "14-11-2026"
const dateText = (value) => (value ? value.split("-").reverse().join("-") : "-");

export function downloadEnquiryPdf({ enquiries, startDate, endDate, status, platform, search }) {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("Veni Packers", margin, 15);
  doc.setFontSize(12);
  doc.text("Enquiry Report", margin, 22);

  const period =
    startDate || endDate
      ? `${startDate ? dateText(startDate) : "Beginning"} to ${endDate ? dateText(endDate) : "Latest"}`
      : "All Dates";
  const filters = [
    `Date: ${period}`,
    `Status: ${status}`,
    `Platform: ${platform}`,
    search.trim() ? `Search: ${search.trim()}` : "",
  ].filter(Boolean).join("   |   ");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(filters, margin, 29);
  doc.text(`Total Enquiries: ${enquiries.length}`, pageWidth - margin, 22, { align: "right" });

  // Oldest date first
  const sorted = [...enquiries].sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  autoTable(doc, {
    startY: 33,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak" },
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 22 },
      2: { cellWidth: 20 },
      5: { cellWidth: 22 },
      6: { cellWidth: 19 },
      8: { cellWidth: 40 },
      9: { cellWidth: 40 },
      10: { cellWidth: 21 },
    },
    head: [[
      "S.No", "Enquiry No", "Date", "Customer", "Company", "Phone",
      "Platform", "Location", "Requirement", "Details", "Status",
    ]],
    body: sorted.map((item, index) => [
      index + 1,
      item.id || "-",
      dateText(item.date),
      item.customer || "-",
      item.companyName || "-",
      item.phone || "-",
      item.platform || "-",
      item.location || "-",
      item.requirement || "-",
      item.details || "-",
      item.status || "-",
    ]),
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }

  const range = [startDate, endDate].filter(Boolean).map(dateText).join("_to_");
  doc.save(`Enquiry_Report${range ? `_${range}` : ""}.pdf`);
}
