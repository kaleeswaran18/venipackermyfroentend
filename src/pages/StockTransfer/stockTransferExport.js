import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const HEADERS = ["Date", "From", "To", "Type", "Item", "Transferred", "Remarks"];

const nameOf = (v) => (typeof v === "string" ? v : v?.name || "-");

const dateOf = (v) => {
  const d = new Date(v);
  return !v || Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const fileName = (ext) => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `stock-transfers_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.${ext}`;
};

// helpers come from the page: getItemName, getPieceSize, isNewItem
const buildRows = (transfers, { getItemName, getPieceSize, isNewItem }) =>
  transfers.map((t) => {
    let moved = `${t.quantity ?? "-"} ${t.unit || ""}`.trim();

    if (t.itemType === "finished_material") {
      moved = Object.entries(t.values || {}).map(([k, v]) => `${k}: ${v}`).join("\n");
    } else if (isNewItem(t)) {
      moved = (t.pieces || [])
        .map((piece, i) => {
          const s = getPieceSize(t, piece);
          const label = s ? `${s.width} x ${s.inch} x ${s.feet}` : `Piece ${i + 1}`;
          return `${label} : ${piece.count} pcs`;
        })
        .join("\n");
    }

    const category = nameOf(t.category);

    return [
      dateOf(t.transferDate),
      nameOf(t.fromLocation).toUpperCase(),
      nameOf(t.toLocation).toUpperCase(),
      category === "-" || category === "—" ? t.itemType : category,
      getItemName(t),
      moved || "-",
      t.remarks || "-",
    ];
  });

export function downloadTransferPdf(transfers, helpers) {
  const doc = new jsPDF({ orientation: "landscape" });

  doc.setFontSize(14).text("Stock Transfer History", 10, 12);
  doc.setFontSize(9).text(`Total transfers: ${transfers.length}`, 10, 18);

  autoTable(doc, {
    startY: 22,
    margin: { left: 10, right: 10 },
    head: [HEADERS],
    body: buildRows(transfers, helpers),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [63, 90, 84] },
  });

  doc.save(fileName("pdf"));
}

export function downloadTransferExcel(transfers, helpers) {
  const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...buildRows(transfers, helpers)]);
  sheet["!cols"] = [14, 14, 14, 18, 28, 32, 30].map((wch) => ({ wch }));
  sheet["!autofilter"] = { ref: sheet["!ref"] };

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Transfers");
  XLSX.writeFile(book, fileName("xlsx"));
}
