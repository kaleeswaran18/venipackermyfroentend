// =========================================================
// EMPLOYEES PDF  (jspdf + jspdf-autotable)
//
// groups = [
//   { locationName: "V1", employees: [...] },
//   { locationName: "V2", employees: [...] },
// ]
//
// - All Locations  -> one block per location (location name,
//                     then its employees underneath)
// - One location   -> a single block
//
// NOTE: jsPDF's built-in fonts cannot draw the "₹" symbol,
// so wages are written as "Rs." in the PDF.
// =========================================================

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const MARGIN = 14;

const COLORS = {
  text: [15, 23, 42],
  muted: [100, 116, 139],
  border: [226, 232, 240],
  soft: [241, 245, 249],
  blue: [37, 99, 235],
  green: [22, 101, 52],
  red: [185, 28, 28],
};

const fmtDate = (date) => {
  if (!date) return "-";

  const value = new Date(date);

  return Number.isNaN(value.getTime())
    ? "-"
    : value.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
};

const wage = (value) =>
  `Rs. ${Number(value || 0).toLocaleString("en-IN")}`;

const text = (value) => {
  const result = String(value ?? "").trim();
  return result || "-";
};

const safeFileName = (value) =>
  String(value || "All_Locations")
    .trim()
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "");

export const downloadEmployeesPdf = ({ groups, title = "All Locations" }) => {
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const totalEmployees = groups.reduce(
    (sum, group) => sum + group.employees.length,
    0
  );

  // ---------- TITLE ----------

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...COLORS.text);
  doc.text("Employee List", MARGIN, 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);
  doc.text(`Location : ${title}`, MARGIN, 24);

  doc.text(
    `Total Employees : ${totalEmployees}   |   Generated on ${fmtDate(
      new Date()
    )}`,
    pageWidth - MARGIN,
    24,
    { align: "right" }
  );

  let y = 32;

  // ---------- ONE BLOCK PER LOCATION ----------

  groups.forEach((group) => {
    // keep the location title together with the first rows
    if (y + 30 > pageHeight - MARGIN) {
      doc.addPage();
      y = MARGIN;
    }

    doc.setFillColor(...COLORS.blue);
    doc.roundedRect(MARGIN, y, 3, 7, 1, 1, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...COLORS.text);
    doc.text(group.locationName, MARGIN + 6, y + 5.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      `${group.employees.length} employee${
        group.employees.length !== 1 ? "s" : ""
      }`,
      pageWidth - MARGIN,
      y + 5.5,
      { align: "right" }
    );

    autoTable(doc, {
      startY: y + 10,
      theme: "grid",
      margin: { left: MARGIN, right: MARGIN },
      styles: {
        fontSize: 9,
        cellPadding: 2.6,
        textColor: COLORS.text,
        lineColor: COLORS.border,
        lineWidth: 0.2,
        valign: "middle",
      },
      headStyles: {
        fillColor: COLORS.soft,
        textColor: COLORS.text,
        fontStyle: "bold",
      },
      head: [
        [
          "S.No",
          "Employee Code",
          "Employee Name",
          "Phone",
          "Joining Date",
          "Daily Wage",
          "Status",
        ],
      ],
      body: group.employees.map((employee, index) => [
        index + 1,
        text(employee.employeeCode),
        text(employee.name),
        text(employee.phone),
        fmtDate(employee.joiningDate),
        wage(employee.dailyWage),
        employee.isActive === false ? "Inactive" : "Active",
      ]),
      columnStyles: {
        0: { cellWidth: 14 },
        5: { halign: "right" },
      },
      didParseCell: (data) => {
        // colour the Status text
        if (data.section === "body" && data.column.index === 6) {
          data.cell.styles.textColor =
            data.cell.raw === "Active" ? COLORS.green : COLORS.red;
          data.cell.styles.fontStyle = "bold";
        }
      },
    });

    y = doc.lastAutoTable.finalY + 10;
  });

  // ---------- FOOTER (page numbers) ----------

  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - MARGIN, pageHeight - 6, {
      align: "right",
    });
  }

  doc.save(`Employees_${safeFileName(title)}.pdf`);
};
