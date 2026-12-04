import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const CFT_TO_CUBIC_METER = 0.0283168;

const pieceCft = (piece) =>
  ((Number(piece?.width) || 0) *
    (Number(piece?.height) || 0) *
    (Number(piece?.inch) || 0) *
    (Number(piece?.count) || 0)) / 1728;

const withUnit = (value, unit) =>
  value === undefined || value === null ? "-" : `${value} ${unit || ""}`;

const dateText = (value) => (value ? new Date(value).toLocaleString("en-GB") : "-");

const categoryKey = (stock) =>
  String(stock.category || "").trim().toLowerCase().replace(/\s+/g, "");

export function downloadOpeningStockPdf({ locationName, stockData }) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Veni Packers", margin, 18);
  doc.setFontSize(12);
  doc.text(`Opening Stock Report - ${locationName}`, margin, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Generated: ${dateText(new Date())}`, pageWidth - margin, 26, { align: "right" });

  let y = 37;

  // Heading + table; shows a "no stock" row when the list is empty
  const section = (title, head, body, options = {}) => {
    if (y > pageHeight - 45) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(17, 24, 39);
    doc.text(title, margin, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin },
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235] },
      footStyles: { fillColor: [241, 245, 249], textColor: [17, 24, 39] },
      showFoot: "lastPage",
      rowPageBreak: "avoid",
      head: [head],
      body: body.length
        ? body
        : [[{ content: "No stock found.", colSpan: head.length, styles: { halign: "center" } }]],
      ...(body.length ? options : {}),
    });
    y = doc.lastAutoTable.finalY + 11;
  };

  const items = stockData.items || [];

  // ---------- New Items (with pieces) ----------
  const newItems = items.filter((stock) => categoryKey(stock) === "newitem");
  const newBody = [];
  let totalCft = 0;

  newItems.forEach((stock, index) => {
    const pieces = stock.pieces || [];
    let itemCft = 0;

    (pieces.length ? pieces : [null]).forEach((piece) => {
      const cft = pieceCft(piece);
      itemCft += cft;
      newBody.push([
        index + 1,
        stock.name || "-",
        piece?.width ?? "-",
        piece?.height ?? "-",
        piece?.inch ?? "-",
        piece?.count ?? "-",
        cft.toFixed(4),
        (cft * CFT_TO_CUBIC_METER).toFixed(6),
      ]);
    });

    totalCft += itemCft;
    const bold = { fontStyle: "bold", fillColor: [239, 246, 255] };
    newBody.push([
      { content: `${stock.name || "-"} - Total`, colSpan: 6, styles: { ...bold, halign: "right" } },
      { content: itemCft.toFixed(4), styles: bold },
      { content: (itemCft * CFT_TO_CUBIC_METER).toFixed(6), styles: bold },
    ]);
  });

  section(
    `Items : New Item (${newItems.length})`,
    ["S.No", "Item Name", "Width", "Height", "Inch", "Count", "CFT", "Cubic Meter"],
    newBody,
    {
      foot: [[
        { content: "Grand Total", colSpan: 6, styles: { halign: "right" } },
        totalCft.toFixed(4),
        (totalCft * CFT_TO_CUBIC_METER).toFixed(6),
      ]],
    }
  );

  // ---------- Used Items, Nails, Consumables ----------
  const stockSection = (title, nameLabel, list) =>
    section(
      `${title} (${list.length})`,
      ["S.No", nameLabel, "Opening Stock", "Current Stock", "Created At"],
      list.map((stock, index) => [
        index + 1,
        stock.name || "-",
        withUnit(stock.quantity, stock.unit),
        withUnit(stock.currentStock, stock.unit),
        dateText(stock.createdAt),
      ]),
      { columnStyles: { 0: { cellWidth: 14 }, 1: { cellWidth: 60 } } }
    );

  stockSection("Items : Used Item", "Item Name", items.filter((s) => categoryKey(s) === "useditem"));
  stockSection("Nails", "Nail Name", stockData.nails || []);
  stockSection("Consumables", "Consumable Name", stockData.consumables || []);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  const safeName = locationName.trim().replace(/[^\p{L}\p{N}]+/gu, "_");
  doc.save(`Opening_Stock_${safeName}.pdf`);
}
