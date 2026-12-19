import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const pad = (value) => String(value).padStart(2, "0");

export const toDateKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const showDate = (key) => key.split("-").reverse().join("/");

const showTime = (value) =>
  new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });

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
      groups.set(label, {
        label,
        income: 0,
        expense: 0,
      });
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
      (a, b) =>
        new Date(a.transactionDate) - new Date(b.transactionDate)
    )
    .forEach((item) => {
      const key = toDateKey(item.transactionDate);

      if (!groups.has(key)) {
        groups.set(key, []);
      }

      groups.get(key).push(item);
    });

  return [...groups].map(([key, items]) => ({
    date: showDate(key),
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

const toRow = (
  date,
  item,
  getCategoryName,
  getLocationName
) => [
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

  days.forEach((day) => {
    day.items.forEach((item) => {
      rows.push(
        toRow(
          day.date,
          item,
          getCategoryName,
          getLocationName
        )
      );
    });

    rows.push([
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      `Total ${day.date}`,
      day.income,
      day.expense,
    ]);
  });

  rows.push([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Grand Total",
    income,
    expense,
  ]);

  rows.push([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Net Balance",
    income - expense,
    "",
  ]);

  const details = XLSX.utils.aoa_to_sheet(rows);

  details["!cols"] = [
    12, 10, 9, 22, 10, 11, 14, 45, 14, 14,
  ].map((wch) => ({ wch }));

  // Category summary
  const categoryGroups = groupTotals(
    transactions,
    getCategoryName
  );

  const categoryRows = [
    ["Category", "Income", "Expense", "Net"],
    ...categoryGroups.map((item) => [
      item.label,
      item.income,
      item.expense,
      item.income - item.expense,
    ]),
  ];

  // Location summary
  const locationGroups = groupTotals(
    transactions,
    getLocationName
  );

  const locationRows = [
    ["Location", "Income", "Expense", "Net"],
    ...locationGroups.map((item) => [
      item.label,
      item.income,
      item.expense,
      item.income - item.expense,
    ]),
  ];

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

  const categorySheet = XLSX.utils.aoa_to_sheet(categoryRows);
  const locationSheet = XLSX.utils.aoa_to_sheet(locationRows);

  categorySheet["!cols"] = [25, 15, 15, 15].map((wch) => ({ wch }));
  locationSheet["!cols"] = [25, 15, 15, 15].map((wch) => ({ wch }));

  const book = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(book, details, "Transactions");
  XLSX.utils.book_append_sheet(book, summary, "Date Summary");
  XLSX.utils.book_append_sheet(book, categorySheet, "Category Summary");
  XLSX.utils.book_append_sheet(book, locationSheet, "Location Summary");

  XLSX.writeFile(book, `${fileName}.xlsx`);
}

// ==========================================
// PDF HELPERS
// ==========================================

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const pdfText = (value) =>
  String(value ?? "-").replaceAll("₹", "Rs.");

const addBreakdownTable = (
  doc,
  title,
  groups,
  startY
) => {
  doc.setFontSize(11);
  doc.setFont(undefined, "bold");

  doc.text(title, 14, startY);

  const body = groups.map((group) => [
    pdfText(group.label),
    money(group.income),
    money(group.expense),
    money(group.income - group.expense),
  ]);

  const totalIncome = groups.reduce(
    (sum, group) => sum + group.income,
    0
  );

  const totalExpense = groups.reduce(
    (sum, group) => sum + group.expense,
    0
  );

  body.push([
    {
      content: "Total",
      styles: { fontStyle: "bold" },
    },
    {
      content: money(totalIncome),
      styles: { fontStyle: "bold", halign: "right" },
    },
    {
      content: money(totalExpense),
      styles: { fontStyle: "bold", halign: "right" },
    },
    {
      content: money(totalIncome - totalExpense),
      styles: { fontStyle: "bold", halign: "right" },
    },
  ]);

  autoTable(doc, {
    startY: startY + 3,

    head: [[
      "Name",
      "Income",
      "Expense",
      "Net",
    ]],

    body,

    theme: "grid",

    styles: {
      fontSize: 8,
      cellPadding: 2,
    },

    headStyles: {
      fillColor: [51, 65, 85],
    },

    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
    },

    margin: {
      left: 14,
      right: 14,
    },
  });

  return doc.lastAutoTable.finalY;
};

// ==========================================
// PDF EXPORT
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

  const doc = new jsPDF({
    orientation: "landscape",
  });

  doc.setFontSize(15);
  doc.text("Finance Transactions", 14, 14);

  doc.setFontSize(10);
  doc.text(pdfText(period), 14, 21);

  doc.text(
    `Income: Rs. ${money(income)}    Expense: Rs. ${money(expense)}    Net Balance: Rs. ${money(income - expense)}`,
    14,
    27
  );

  const bold = {
    fontStyle: "bold",
    fillColor: [241, 245, 249],
  };

  const totalRow = (label, dayIncome, dayExpense) => [
    {
      content: label,
      colSpan: 8,
      styles: {
        ...bold,
        halign: "right",
      },
    },
    {
      content: money(dayIncome),
      styles: {
        ...bold,
        halign: "right",
      },
    },
    {
      content: money(dayExpense),
      styles: {
        ...bold,
        halign: "right",
      },
    },
  ];

  const body = [];

  groupByDate(transactions).forEach((day) => {
    day.items.forEach((item) => {
      const row = toRow(
        day.date,
        item,
        getCategoryName,
        getLocationName
      );

      body.push(
        row.map((cell, index) =>
          index >= 8
            ? cell === ""
              ? ""
              : money(cell)
            : pdfText(cell)
        )
      );
    });

    body.push(
      totalRow(
        `Total ${day.date}`,
        day.income,
        day.expense
      )
    );
  });

  body.push(
    totalRow("Grand Total", income, expense)
  );

  autoTable(doc, {
    startY: 32,

    head: [HEADINGS],

    body,

    styles: {
      fontSize: 8,
      cellPadding: 2,
    },

    columnStyles: {
      7: { cellWidth: 60 },
      8: { halign: "right" },
      9: { halign: "right" },
    },
  });

  // ========================================
  // CATEGORY-WISE SUMMARY
  // ========================================

  let nextY = doc.lastAutoTable.finalY + 12;

  const categoryGroups = groupTotals(
    transactions,
    getCategoryName
  );

  const locationGroups = groupTotals(
    transactions,
    getLocationName
  );

  if (nextY > 175) {
    doc.addPage();
    nextY = 18;
  }

  nextY =
    addBreakdownTable(
      doc,
      "Category-wise Summary",
      categoryGroups,
      nextY
    ) + 12;

  // ========================================
  // LOCATION-WISE SUMMARY
  // ========================================

  if (nextY > 175) {
    doc.addPage();
    nextY = 18;
  }

  addBreakdownTable(
    doc,
    "Location-wise Summary",
    locationGroups,
    nextY
  );

  doc.save(`${fileName}.pdf`);
}