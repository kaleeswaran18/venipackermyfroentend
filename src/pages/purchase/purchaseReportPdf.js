// Purchase report: Supplier wise -> Date wise
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const M = 10;
const NAVY = [31, 78, 121];
const rs = (v) => `Rs. ${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const clean = (v) => String(v ?? "").replace(/₹/g, "Rs. ").replace(/\r\n?/g, "\n").trim();
const nameOf = (v) => v?.name || v?.itemName || v?.title || "";
const idOf = (v) => String((v && typeof v === "object" ? v._id : v) || "");
const dayKey = (v) => {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) return "0000-00-00";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const showDay = (key) => (key === "0000-00-00" ? "No date" : key.split("-").reverse().join("/"));
const sum = (rows, key) => rows.reduce((t, r) => t + Number(r[key] || 0), 0);
const totals = (rows) => ["totalAmount", "paidAmount", "pendingAmount"].map((k) => rs(sum(rows, k)));
const groupBy = (rows, fn) =>
  rows.reduce((map, r) => map.set(fn(r), [...(map.get(fn(r)) || []), r]), new Map());

// advance = bulk payment money not yet adjusted against any purchase
export const advanceOf = (p) => {
  if (p.unallocatedAmount != null) return Number(p.unallocatedAmount) || 0;
  if (!Array.isArray(p.allocations)) return null; // not sent by the API
  return Math.max(Math.round((Number(p.amount || 0) - sum(p.allocations, "allocatedAmount")) * 100) / 100, 0);
};
const advanceTotal = (list) => list.reduce((t, p) => t + (advanceOf(p) || 0), 0);

const payAmount = (x) => Number(x.amount ?? x.paymentAmount ?? x.paidAmount ?? 0);
const payRef = (x) => x.referenceNumber || x.referenceNo || "-";

// one row per payment; a paid amount without saved details still gets a row
function paymentRows(rows) {
  return rows.flatMap((p) => {
    const history = p.paymentHistory || [];
    const list = history.map((x) => [
      dayKey(x.paymentDate), p.purchaseNo || "-", x.paymentMode || "-", payRef(x), clean(x.remarks) || "-", payAmount(x),
    ]);
    const missing = Number(p.paidAmount || 0) - history.reduce((t, x) => t + payAmount(x), 0);
    if (missing > 0.009) list.push(["0000-00-00", p.purchaseNo || "-", "-", "-", "Payment details not saved", missing]);
    return list;
  }).sort((a, b) => a[0].localeCompare(b[0]));
}

// charges, payments and remarks of one purchase, as one detail line
function detailText(p, main, additional) {
  const charges = ["Product", "Transport", "Loading/Unloading"].map((label) => {
    const m = main.match(new RegExp(`^${label}: Amount (?:₹|Rs\\. )([\\d.]+) \\| Tax ([\\d.]+)% (?:₹|Rs\\. )([\\d.]+) \\| Total (?:₹|Rs\\. )([\\d.]+)`, "m"));
    return m && Number(m[4]) > 0 ? `${label}: ${rs(m[1])} + Tax ${m[2]}% ${rs(m[3])} = ${rs(m[4])}` : null;
  }).filter(Boolean);

  const lines = [];
  if (charges.length) lines.push(charges.join("   |   "));
  if (additional) lines.push(`Remarks: ${clean(additional)}`);
  return lines.join("\n");
}

export function downloadPurchaseReport({ purchases, masters, filters, bulkPayments = [] }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = M;

  const table = (options) => {
    autoTable(doc, {
      startY: y,
      theme: "grid",
      margin: { left: M, right: M, top: M, bottom: 12 },
      rowPageBreak: "avoid",
      showFoot: "lastPage",
      ...options,
      styles: { fontSize: 9, cellPadding: 1.8, textColor: 20, overflow: "linebreak" },
      headStyles: { fillColor: [232, 239, 248], textColor: 20 },
      footStyles: { fillColor: [219, 234, 254], textColor: 20 },
    });
    y = doc.lastAutoTable.finalY;
  };

  const band = (left, right) => {
    if (y + 35 > H) { doc.addPage(); y = M; }
    doc.setFillColor(...NAVY).rect(M, y, W - M * 2, 8, "F");
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(255);
    doc.text(left, M + 3, y + 5.4);
    if (right) doc.setFontSize(9.5).text(right, W - M - 3, y + 5.4, { align: "right" });
    y += 8;
  };

  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...NAVY);
  doc.text("Supplier Purchase Report (Date Wise)", M, y + 5);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(80);
  doc.text(`Supplier: ${filters.supplier || "All"}  |  Location: ${filters.location || "All"}  |  Month: ${filters.month || "All"}`, M, y + 11);
  y += 15;

  const supplierOf = (p) => p.supplierName || "Unknown Supplier";
  const grouped = groupBy(purchases, supplierOf);
  const payments = groupBy(bulkPayments, supplierOf);
  payments.forEach((list, name) => {
    // supplier with only an advance and no purchase in this filter
    if (!grouped.has(name) && advanceTotal(list) > 0) grouped.set(name, []);
  });
  const suppliers = [...grouped]
    .sort((a, b) => a[0].localeCompare(b[0]));
  const right = (i) => (d) => { if (d.column.index >= i) d.cell.styles.halign = "right"; };

  // ---------- SUMMARY OF ALL SUPPLIERS ----------
  table({
    head: [["Supplier", "Purchases", "Total", "Paid", "Pending", "Advance Balance"]],
    body: suppliers.map(([name, rows]) => [name, rows.length, ...totals(rows), rs(advanceTotal(payments.get(name) || []))]),
    foot: [["Grand Total", purchases.length, ...totals(purchases), rs(advanceTotal(bulkPayments))]],
    didParseCell: right(1),
  });
  y += 6;

  // ---------- SUPPLIER -> DATE -> PURCHASE ----------
  suppliers.forEach(([supplier, rows]) => {
    const [total, paid, pending] = totals(rows);
    const paidList = [...(payments.get(supplier) || [])]
      .sort((a, b) => dayKey(a.paymentDate).localeCompare(dayKey(b.paymentDate)));
    const advance = advanceTotal(paidList);
    band(supplier, `Total: ${total}   |   Paid: ${paid}   |   Pending: ${pending}   |   Advance: ${rs(advance)}`);

    if (paidList.length) {
      table({
        head: [["Advance / Bulk Payment Date", "Mode", "Reference", "Remarks", "Amount Paid", "Adjusted to Purchase", "Advance Balance"]],
        body: paidList.map((x) => {
          const left = advanceOf(x);
          const adjusted = (x.allocations || []).map((al) => {
            const id = idOf(al.purchaseId || al.purchase);
            const no = al.purchaseNo || al.purchaseId?.purchaseNo || al.purchase?.purchaseNo ||
              purchases.find((q) => q._id === id)?.purchaseNo || "Purchase";
            return `${no}: ${rs(al.allocatedAmount ?? al.amount)}`;
          }).join("\n");
          return [
            showDay(dayKey(x.paymentDate)), x.paymentMode || "-", payRef(x), clean(x.remarks) || "-",
            rs(x.amount), adjusted || (left == null ? "-" : rs(Number(x.amount || 0) - left)), left == null ? "-" : rs(left),
          ];
        }),
        didParseCell: right(4),
      });
      y += 2;
    }

    const contact = rows.find((r) => r.supplierPhone || r.supplierAddress) || {};
    const body = [];

    [...groupBy(rows, (p) => dayKey(p.purchaseDate))]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .forEach(([day, list]) => {
        const [t, pd, pn] = totals(list);
        body.push([{
          content: `${showDay(day)}   -   ${list.length} purchase(s)   |   Total: ${t}   |   Paid: ${pd}   |   Pending: ${pn}`,
          colSpan: 9,
          styles: { fillColor: [255, 247, 220], fontStyle: "bold" },
        }]);

        list.forEach((p) => {
          const [main, ...extra] = String(p.remarks || "").replace(/\r\n?/g, "\n").split("Additional Remarks:");
          const additional = extra.length
            ? extra.join("").trim()
            : /Stock Details:|Amount Breakup:/.test(main) ? "" : main.trim();
          const stocks = p.stockItems?.length ? p.stockItems : [p];
          const span = stocks.length;

          stocks.forEach((s, i) => {
            const line = main.match(new RegExp(`^${i + 1}\\. (New Item|Used Item|Nail|Consumable) .*(?:₹|Rs\\. )([\\d.]+)$`, "m"));
            const rate = s.rate ?? line?.[2];
            const amount = s.amount ?? (rate != null ? Number(rate) * Number(s.quantity || 0) : null);
            const pieces = s.pieces || [];
            const product = [
              `${nameOf(s.referenceId) || nameOf(masters.find((m) => String(m._id) === idOf(s.referenceId))) || "-"} (${line?.[1] || s.type || "-"})`,
              ...pieces.map((x) => `${x.width} x ${x.height} x ${x.inch} : ${x.count}`),
              pieces.length ? `CFT ${Number(s.cft || 0).toFixed(4)}, CBM ${Number(s.cubicMeter || 0).toFixed(6)}` : "",
            ].filter(Boolean).join("\n");

            const cells = [
              product,
              `${s.quantity ?? "-"} ${s.unit || ""}`,
              rate != null ? rs(rate) : "-",
              amount != null ? rs(amount) : "-",
            ];
            if (i === 0) {
              const once = (content) => ({ content, rowSpan: span });
              cells.unshift(once(`${p.purchaseNo || "-"}\n${nameOf(p.location) || "-"}`));
              cells.push(once(rs(p.taxAmount)), once(rs(p.totalAmount)), once(rs(p.paidAmount)),
                once(`${rs(p.pendingAmount)}\n${p.paymentStatus || ""}`));
            }
            body.push(cells);
          });

          const detail = detailText(p, main, additional);
          if (detail) {
            body.push([{ content: detail, colSpan: 9, styles: { fontSize: 8, textColor: 90, fillColor: [248, 250, 252] } }]);
          }
        });
      });

    const made = paymentRows(rows);
    if (made.length) {
      table({
        head: [["Payment Date", "Purchase No", "Mode", "Reference", "Remarks", "Amount"]],
        body: made.map(([day, no, mode, ref, note, amt]) => [showDay(day), no, mode, ref, note, rs(amt)]),
        foot: [[{ content: "Total paid against purchases (includes adjusted bulk / advance amounts)", colSpan: 5 },
          rs(made.reduce((t, r) => t + r[5], 0))]],
        didParseCell: right(5),
      });
      y += 2;
    }

    if (contact.supplierPhone || contact.supplierAddress) {
      table({
        body: [[`Phone: ${contact.supplierPhone || "-"}   |   Address: ${clean(contact.supplierAddress) || "-"}`]],
      });
    }

    if (body.length) table({
      head: [["Purchase No / Location", "Product", "Qty", "Rate", "Amount", "Tax", "Total", "Paid", "Pending"]],
      body,
      columnStyles: {
        0: { cellWidth: 32 }, 1: { cellWidth: 61 }, 2: { cellWidth: 20 },
        3: { cellWidth: 23, halign: "right" }, 4: { cellWidth: 29, halign: "right" },
        5: { cellWidth: 25, halign: "right" }, 6: { cellWidth: 30, halign: "right" },
        7: { cellWidth: 27, halign: "right" }, 8: { cellWidth: 30, halign: "right" },
      },
    });
    y += 6;
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 5, { align: "right" });
  }

  const file = `purchase-report-${filters.supplier || "all"}-${filters.month || "all"}.pdf`;
  doc.save(file.replace(/\s+/g, "-").toLowerCase());
}
