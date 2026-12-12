import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const pad = (value) => String(value).padStart(2, "0");

// Local date as YYYY-MM-DD (not UTC, so the day never shifts).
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

// Oldest date first, grouped day by day.
const groupByDate = (transactions) => {
  const groups = new Map();

  [...transactions]
    .sort((a, b) => new Date(a.transactionDate) - new Date(b.transactionDate))
    .forEach((item) => {
      const key = toDateKey(item.transactionDate);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });

  return [...groups].map(([key, items]) => ({
    date: showDate(key),
    items,
    income: sumType(items, "income"),
    expense: sumType(items, "expense"),
  }));
};

const HEADINGS = [
  "Date", "Time", "Type", "Category", "Location",
  "Entry Mode", "Payment", "Description", "Income", "Expense",
];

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

/* ---------------- EXCEL ---------------- */

export function downloadExcel({
  transactions, getCategoryName, getLocationName, fileName,
}) {
  const days = groupByDate(transactions);
  const income = sumType(transactions, "income");
  const expense = sumType(transactions, "expense");

  const rows = [HEADINGS];
  days.forEach((day) => {
    day.items.forEach((item) =>
      rows.push(toRow(day.date, item, getCategoryName, getLocationName))
    );
    rows.push(["", "", "", "", "", "", "", `Total ${day.date}`, day.income, day.expense]);
  });
  rows.push(["", "", "", "", "", "", "", "Grand Total", income, expense]);
  rows.push(["", "", "", "", "", "", "", "Net Balance", income - expense, ""]);

  const details = XLSX.utils.aoa_to_sheet(rows);
  details["!cols"] = [12, 10, 9, 22, 10, 11, 14, 45, 14, 14].map((wch) => ({ wch }));

  const summary = XLSX.utils.aoa_to_sheet([
    ["Date", "Income", "Expense", "Balance"],
    ...days.map((day) => [day.date, day.income, day.expense, day.income - day.expense]),
    ["Total", income, expense, income - expense],
  ]);
  summary["!cols"] = [12, 14, 14, 14].map((wch) => ({ wch }));

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, details, "Transactions");
  XLSX.utils.book_append_sheet(book, summary, "Date Summary");
  XLSX.writeFile(book, `${fileName}.xlsx`);
}

/* ---------------- PDF ---------------- */

// The default PDF font has no ₹ symbol, so "Rs." is used.
const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const pdfText = (value) => String(value).replaceAll("₹", "Rs.");

export function downloadPdf({
  transactions, getCategoryName, getLocationName, fileName, period,
}) {
  const income = sumType(transactions, "income");
  const expense = sumType(transactions, "expense");
  const doc = new jsPDF({ orientation: "landscape" });

  doc.setFontSize(15);
  doc.text("Finance Transactions", 14, 14);
  doc.setFontSize(10);
  doc.text(pdfText(period), 14, 21);
  doc.text(
    `Income: Rs. ${money(income)}    Expense: Rs. ${money(expense)}    Net Balance: Rs. ${money(income - expense)}`,
    14,
    27
  );

  const bold = { fontStyle: "bold", fillColor: [241, 245, 249] };
  const totalRow = (label, dayIncome, dayExpense) => [
    { content: label, colSpan: 8, styles: { ...bold, halign: "right" } },
    { content: money(dayIncome), styles: { ...bold, halign: "right" } },
    { content: money(dayExpense), styles: { ...bold, halign: "right" } },
  ];

  const body = [];
  groupByDate(transactions).forEach((day) => {
    day.items.forEach((item) => {
      const row = toRow(day.date, item, getCategoryName, getLocationName);
      body.push(
        row.map((cell, index) =>
          index >= 8 ? (cell === "" ? "" : money(cell)) : pdfText(cell)
        )
      );
    });
    body.push(totalRow(`Total ${day.date}`, day.income, day.expense));
  });
  body.push(totalRow("Grand Total", income, expense));

  autoTable(doc, {
    startY: 32,
    head: [HEADINGS],
    body,
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: {
      7: { cellWidth: 60 },
      8: { halign: "right" },
      9: { halign: "right" },
    },
  });

  doc.save(`${fileName}.pdf`);
}
