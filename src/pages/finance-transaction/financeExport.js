import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const pad = (value) => String(value).padStart(2, "0");

export const toDateKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
};

export const showDate = (key) => key.split("-").reverse().join("/");

const showTime = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

const sumType = (list, type) =>
  list
    .filter((item) => item.type === type)
    .reduce((total, item) => total + Number(item.amount || 0), 0);

// ==========================================
// GROUP BY CATEGORY / LOCATION
// ==========================================

const groupTotals = (transactions, getLabel) => {
  const groups = new Map();

  transactions.forEach((item) => {
    const label = getLabel(item) || "-";

    if (!groups.has(label)) {
      groups.set(label, { label, income: 0, expense: 0 });
    }

    const group = groups.get(label);

    if (item.type === "income") {
      group.income += Number(item.amount || 0);
    } else if (item.type === "expense") {
      group.expense += Number(item.amount || 0);
    }
  });

  return [...groups.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "en")
  );
};

// ==========================================
// GROUP BY DATE
// ==========================================

const groupByDate = (transactions) => {
  const groups = new Map();

  [...transactions]
    .sort(
      (a, b) => new Date(a.transactionDate) - new Date(b.transactionDate)
    )
    .forEach((item) => {
      const key = toDateKey(item.transactionDate);

      if (!groups.has(key)) {
        groups.set(key, []);
      }

      groups.get(key).push(item);
    });

  return [...groups].map(([key, items]) => ({
    date: key ? showDate(key) : "-",
    items,
    income: sumType(items, "income"),
    expense: sumType(items, "expense"),
  }));
};

// ==========================================
// TABLE HEADINGS
// ==========================================

const HEADINGS = [
  "Date",
  "Time",
  "Type",
  "Category",
  "Location",
  "Entry Mode",
  "Payment",
  "Description",
  "Income",
  "Expense",
];

// ==========================================
// TRANSACTION ROW
// ==========================================

const toRow = (date, item, getCategoryName, getLocationName) => [
  date,
  showTime(item.transactionDate),
  item.type,
  getCategoryName(item),
  getLocationName(item),
  item.entryMode,
  String(item.paymentMethod || "-").replaceAll("_", " "),
  item.description || "-",
  item.type === "income" ? Number(item.amount || 0) : "",
  item.type === "expense" ? Number(item.amount || 0) : "",
];

// ==========================================
// EXCEL EXPORT
// ==========================================

export function downloadExcel({
  transactions,
  getCategoryName,
  getLocationName,
  fileName,
}) {
  const days = groupByDate(transactions);

  const income = sumType(transactions, "income");
  const expense = sumType(transactions, "expense");

  const rows = [HEADINGS];
  const totalRow = (label, a, b) => ["", "", "", "", "", "", "", label, a, b];

  days.forEach((day) => {
    day.items.forEach((item) => {
      rows.push(toRow(day.date, item, getCategoryName, getLocationName));
    });

    rows.push(totalRow(`Total ${day.date}`, day.income, day.expense));
  });

  rows.push(totalRow("Grand Total", income, expense));
  rows.push(totalRow("Net Balance", income - expense, ""));

  const details = XLSX.utils.aoa_to_sheet(rows);

  details["!cols"] = [12, 10, 9, 22, 10, 11, 14, 45, 14, 14].map((wch) => ({
    wch,
  }));

  const groupSheet = (title, getLabel) => {
    const sheet = XLSX.utils.aoa_to_sheet([
      [title, "Income", "Expense", "Net"],
      ...groupTotals(transactions, getLabel).map((item) => [
        item.label,
        item.income,
        item.expense,
        item.income - item.expense,
      ]),
    ]);
    sheet["!cols"] = [25, 15, 15, 15].map((wch) => ({ wch }));
    return sheet;
  };

  const summary = XLSX.utils.aoa_to_sheet([
    ["Date", "Income", "Expense", "Balance"],
    ...days.map((day) => [
      day.date,
      day.income,
      day.expense,
      day.income - day.expense,
    ]),
    ["Total", income, expense, income - expense],
  ]);

  const book = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(book, details, "Transactions");
  XLSX.utils.book_append_sheet(book, summary, "Date Summary");
  XLSX.utils.book_append_sheet(
    book,
    groupSheet("Category", getCategoryName),
    "Category Summary"
  );
  XLSX.utils.book_append_sheet(
    book,
    groupSheet("Location", getLocationName),
    "Location Summary"
  );

  XLSX.writeFile(book, `${fileName}.xlsx`);
}

// ==========================================
// PDF HELPERS
// ==========================================

const M = 10;
const NAVY = [31, 56, 100];
const GREEN = [21, 128, 61];
const RED = [185, 28, 28];
const GREY = [238, 241, 246];
const LINE = [213, 218, 227];

// Readable names shown in the PDF
const CATEGORY_LABELS = {
  companydispatchamount: "Dispatch Payment",
  staffadvancesalary: "Staff Advance",
  employeeadvancesalary: "Employee Advance",
  customerDelivery: "Customer Payment",
  masonwork: "Mason Work",
  actingdriver: "Acting Driver",
  othersamount: "Other Amount",
  modifytransfer: "Modify / Transfer",
  ContractWork: "Contract Work",
  purchase: "Purchase",
  "Weekly-Salary": "Weekly Salary",
  "Petrol-expensive": "Petrol",
};

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const amountText = (value) => (Number(value) ? money(value) : "-");

const pdfText = (value) => String(value ?? "-").replaceAll("₹", "Rs.");

// ==========================================
// PDF EXPORT
// SUMMARY PAGE -> DATE -> LOCATION -> TRANSACTIONS
// ==========================================

export function downloadPdf({
  transactions,
  getCategoryName,
  getLocationName,
  fileName,
  period,
}) {
  const income = sumType(transactions, "income");
  const expense = sumType(transactions, "expense");

  const locationName = (item) => {
    const name = getLocationName(item);
    return !name || name === "-" ? "No Location" : String(name);
  };

  const categoryName = (item) => {
    const name = getCategoryName(item);
    if (!name || name === "-") return "Uncategorized";
    return CATEGORY_LABELS[name] || String(name);
  };

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const width = pageWidth - M * 2;
  const bottom = pageHeight - M - 3;

  const ensureSpace = (y, needed) => {
    if (y + needed <= bottom) return y;
    doc.addPage();
    return M;
  };

  // Shared table style: grey head, bottom lines only, amounts on the right
  const table = (startY, head, body, foot, columnStyles) => {
    const columns = head.length;

    autoTable(doc, {
      startY,
      head: [head],
      body,
      foot: [foot],
      theme: "plain",
      margin: { left: M, right: M, top: M, bottom: M + 3 },
      rowPageBreak: "avoid",
      showFoot: "lastPage",
      styles: {
        fontSize: 8,
        cellPadding: 1.4,
        textColor: 20,
        overflow: "linebreak",
        lineColor: LINE,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: { fillColor: GREY, textColor: 20, fontStyle: "bold" },
      footStyles: { fillColor: GREY, textColor: 20, fontStyle: "bold" },
      columnStyles,
      didParseCell: ({ cell, column, section }) => {
        const fromEnd = columns - column.index;
        if (fromEnd > 2) return;

        cell.styles.halign = "right";
        if (section !== "head") {
          cell.styles.textColor = fromEnd === 2 ? GREEN : RED;
        }
      },
    });

    return doc.lastAutoTable.finalY;
  };

  // ========================================
  // TITLE + TOTAL BOXES
  // ========================================

  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...NAVY);
  doc.text("Finance Transactions Report", M, M + 6);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(20);
  doc.text(pdfText(period), M, M + 11);

  const gap = 2;
  const boxWidth = (width - gap * 2) / 3;

  [
    ["TOTAL INCOME", income, GREEN, [232, 245, 236]],
    ["TOTAL EXPENSE", expense, RED, [251, 234, 234]],
    ["NET BALANCE", income - expense, NAVY, GREY],
  ].forEach(([label, value, color, fill], index) => {
    const x = M + index * (boxWidth + gap);
    const center = x + boxWidth / 2;

    doc.setFillColor(...fill).rect(x, M + 15, boxWidth, 18, "F");
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(60);
    doc.text(label, center, M + 20.5, { align: "center" });
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(...color);
    doc.text(`Rs. ${money(value)}`, center, M + 28.5, { align: "center" });
  });

  // ========================================
  // LOCATION + CATEGORY SUMMARY
  // ========================================

  let y = M + 40;

  const summary = (title, label, getLabel) => {
    y = ensureSpace(y, 30);
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...NAVY);
    doc.text(title, M, y + 3);

    const rows = groupTotals(transactions, getLabel)
      .sort((a, b) => b.expense - a.expense || b.income - a.income)
      .map((g) => [
        pdfText(g.label),
        amountText(g.income),
        amountText(g.expense),
      ]);

    y =
      table(
        y + 5,
        [label, "Income", "Expense"],
        rows,
        ["TOTAL", amountText(income), amountText(expense)],
        { 1: { cellWidth: 36 }, 2: { cellWidth: 36 } }
      ) + 8;
  };

  summary("Location Summary", "Location", locationName);
  summary("Category Summary", "Category", categoryName);

  // ========================================
  // DATE -> LOCATION -> TRANSACTIONS
  // ========================================

  doc.addPage();
  y = M;

  groupByDate(transactions).forEach((day) => {
    y = ensureSpace(y, 35);

    doc.setFillColor(...NAVY).rect(M, y, width, 7.5, "F");
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(255);
    doc.text(day.date, M + 2.5, y + 5);
    doc.text(
      `Income: ${amountText(day.income)}     Expense: ${amountText(
        day.expense
      )}`,
      pageWidth - M - 2.5,
      y + 5,
      { align: "right" }
    );
    y += 10;

    const locations = new Map();
    day.items.forEach((item) => {
      const name = locationName(item);
      if (!locations.has(name)) locations.set(name, []);
      locations.get(name).push(item);
    });

    [...locations]
      .sort((a, b) => a[0].localeCompare(b[0], "en"))
      .forEach(([name, items]) => {
        y = ensureSpace(y, 22);
        doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...NAVY);
        doc.text(pdfText(name).toUpperCase(), M, y + 3);

        y =
          table(
            y + 4.5,
            ["Category", "Description", "Income", "Expense"],
            items.map((item) => [
              pdfText(categoryName(item)),
              pdfText(item.description || "-"),
              item.type === "income" ? money(item.amount) : "-",
              item.type === "expense" ? money(item.amount) : "-",
            ]),
            [
              { content: `${pdfText(name)} Total`, colSpan: 2 },
              amountText(sumType(items, "income")),
              amountText(sumType(items, "expense")),
            ],
            {
              0: { cellWidth: 35 },
              2: { cellWidth: 28 },
              3: { cellWidth: 28 },
            }
          ) + 4;
      });

    y += 2;
  });

  // ========================================
  // PAGE NUMBERS
  // ========================================

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(80);
    doc.text(`Page ${page} of ${pages}`, pageWidth - M, pageHeight - 6, {
      align: "right",
    });
  }

  doc.save(`${fileName}.pdf`);
}
