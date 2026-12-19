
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

const getPdfLocationName = (item, getLocationName) => {
  const name = getLocationName(item);

  if (!name || name === "-") {
    return "No Location";
  }

  return String(name);
};

const getPdfCategoryName = (item, getCategoryName) => {
  const name = getCategoryName(item);

  if (!name || name === "-") {
    return "Uncategorized";
  }

  return String(name);
};

// ==========================================
// PDF EXPORT
// LOCATION → CATEGORY → TRANSACTIONS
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
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // ========================================
  // REPORT HEADER
  // ========================================

  doc.setFontSize(16);
  doc.setFont(undefined, "bold");
  doc.text("Finance Transactions Report", 14, 14);

  doc.setFontSize(10);
  doc.setFont(undefined, "normal");
  doc.text(`Period: ${pdfText(period)}`, 14, 21);

  doc.setFont(undefined, "bold");
  doc.text(
    `Income: Rs. ${money(income)}     Expense: Rs. ${money(
      expense
    )}     Net Balance: Rs. ${money(income - expense)}`,
    14,
    28
  );

  // ========================================
  // GROUP TRANSACTIONS BY LOCATION
  // ========================================

  const locationGroups = new Map();

  transactions.forEach((item) => {
    const locationName = getPdfLocationName(
      item,
      getLocationName
    );

    if (!locationGroups.has(locationName)) {
      locationGroups.set(locationName, []);
    }

    locationGroups.get(locationName).push(item);
  });

  const sortedLocations = [...locationGroups.entries()].sort(
    (a, b) => a[0].localeCompare(b[0], "en")
  );

  const tableBody = [];

  let grandIncome = 0;
  let grandExpense = 0;

  // ========================================
  // LOCATION LOOP
  // ========================================

  sortedLocations.forEach(([locationName, locationTransactions]) => {
    let locationIncome = 0;
    let locationExpense = 0;

    // Location heading
    tableBody.push([
      {
        content: `LOCATION: ${pdfText(locationName)}`,
        colSpan: 8,
        styles: {
          fontStyle: "bold",
          fillColor: [30, 64, 175],
          textColor: [255, 255, 255],
          fontSize: 10,
          cellPadding: 3,
        },
      },
    ]);

    // ======================================
    // GROUP BY CATEGORY INSIDE LOCATION
    // ======================================

    const categoryGroups = new Map();

    locationTransactions.forEach((item) => {
      const categoryName = getPdfCategoryName(
        item,
        getCategoryName
      );

      if (!categoryGroups.has(categoryName)) {
        categoryGroups.set(categoryName, []);
      }

      categoryGroups.get(categoryName).push(item);
    });

    const sortedCategories = [...categoryGroups.entries()].sort(
      (a, b) => a[0].localeCompare(b[0], "en")
    );

    // ======================================
    // CATEGORY LOOP
    // ======================================

    sortedCategories.forEach(
      ([categoryName, categoryTransactions]) => {
        let categoryIncome = 0;
        let categoryExpense = 0;

        // Category heading
        tableBody.push([
          {
            content: `CATEGORY: ${pdfText(categoryName)}`,
            colSpan: 8,
            styles: {
              fontStyle: "bold",
              fillColor: [219, 234, 254],
              textColor: [30, 41, 59],
              fontSize: 9,
              cellPadding: 2.5,
            },
          },
        ]);

        // Sort transactions by date
        const sortedTransactions = [...categoryTransactions].sort(
          (a, b) =>
            new Date(a.transactionDate) -
            new Date(b.transactionDate)
        );

        // ==================================
        // INDIVIDUAL TRANSACTIONS
        // ==================================

        sortedTransactions.forEach((item) => {
          const amount = Number(item.amount || 0);

          const itemIncome =
            item.type === "income" ? amount : 0;

          const itemExpense =
            item.type === "expense" ? amount : 0;

          categoryIncome += itemIncome;
          categoryExpense += itemExpense;

          locationIncome += itemIncome;
          locationExpense += itemExpense;

          grandIncome += itemIncome;
          grandExpense += itemExpense;

          const dateKey = toDateKey(item.transactionDate);

          tableBody.push([
            dateKey ? showDate(dateKey) : "-",
            showTime(item.transactionDate),
            pdfText(item.type),
            pdfText(item.entryMode),
            pdfText(
              String(item.paymentMethod || "-").replaceAll(
                "_",
                " "
              )
            ),
            pdfText(item.description || "-"),
            item.type === "income" ? money(amount) : "-",
            item.type === "expense" ? money(amount) : "-",
          ]);
        });

        // ==================================
        // CATEGORY TOTAL
        // ==================================

        tableBody.push([
          {
            content: `Category Total - ${pdfText(categoryName)}`,
            colSpan: 6,
            styles: {
              fontStyle: "bold",
              halign: "right",
              fillColor: [241, 245, 249],
            },
          },
          {
            content: money(categoryIncome),
            styles: {
              fontStyle: "bold",
              halign: "right",
              fillColor: [241, 245, 249],
            },
          },
          {
            content: money(categoryExpense),
            styles: {
              fontStyle: "bold",
              halign: "right",
              fillColor: [241, 245, 249],
            },
          },
        ]);
      }
    );

    // ======================================
    // LOCATION TOTAL
    // ======================================

    tableBody.push([
      {
        content: `LOCATION TOTAL - ${pdfText(locationName)}`,
        colSpan: 6,
        styles: {
          fontStyle: "bold",
          halign: "right",
          fillColor: [203, 213, 225],
          textColor: [15, 23, 42],
        },
      },
      {
        content: money(locationIncome),
        styles: {
          fontStyle: "bold",
          halign: "right",
          fillColor: [203, 213, 225],
        },
      },
      {
        content: money(locationExpense),
        styles: {
          fontStyle: "bold",
          halign: "right",
          fillColor: [203, 213, 225],
        },
      },
    ]);

    // Space between locations
    tableBody.push([
      {
        content: "",
        colSpan: 8,
        styles: {
          cellPadding: 1,
          minCellHeight: 1,
          lineWidth: 0,
        },
      },
    ]);
  });

  // ========================================
  // GRAND TOTAL
  // ========================================

  tableBody.push([
    {
      content: "GRAND TOTAL",
      colSpan: 6,
      styles: {
        fontStyle: "bold",
        halign: "right",
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 10,
      },
    },
    {
      content: money(grandIncome),
      styles: {
        fontStyle: "bold",
        halign: "right",
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
      },
    },
    {
      content: money(grandExpense),
      styles: {
        fontStyle: "bold",
        halign: "right",
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
      },
    },
  ]);

  // ========================================
  // GENERATE PDF TABLE
  // ========================================

  autoTable(doc, {
    startY: 34,

    head: [[
      "Date",
      "Time",
      "Type",
      "Entry Mode",
      "Payment",
      "Description",
      "Income",
      "Expense",
    ]],

    body: tableBody,

    theme: "grid",

    styles: {
      fontSize: 8,
      cellPadding: 2,
      overflow: "linebreak",
      valign: "middle",
    },

    headStyles: {
      fillColor: [51, 65, 85],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },

    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 16 },
      2: { cellWidth: 18 },
      3: { cellWidth: 20 },
      4: { cellWidth: 23 },
      5: { cellWidth: "auto" },
      6: { cellWidth: 25, halign: "right" },
      7: { cellWidth: 25, halign: "right" },
    },

    margin: {
      top: 12,
      left: 14,
      right: 14,
      bottom: 15,
    },

    showHead: "everyPage",

    didDrawPage: (data) => {
      doc.setFontSize(8);
      doc.setFont(undefined, "normal");

      doc.text(
        `Page ${data.pageNumber}`,
        pageWidth - 25,
        pageHeight - 7
      );
    },
  });

  // ========================================
  // SAVE PDF
  // ========================================

  doc.save(`${fileName}.pdf`);
}