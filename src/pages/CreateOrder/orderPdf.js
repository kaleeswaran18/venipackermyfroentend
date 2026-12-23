// =========================================================
// ORDER PDF (jspdf + jspdf-autotable)
// =========================================================
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const M = 12;
const C = {
  text: [23, 32, 51], muted: [91, 101, 119], border: [213, 221, 234],
  navy: [31, 78, 121], head: [232, 239, 248], soft: [246, 249, 252],
  green: [21, 128, 61], red: [185, 28, 28],
};

// ---------- HELPERS ----------
const round2 = (v) => Math.round(v * 100) / 100;
const rs = (v) =>
  `Rs. ${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (d) => {
  const v = new Date(d);
  return !d || Number.isNaN(v.getTime()) ? "-" : v.toLocaleDateString("en-GB");
};
const text = (v) => String(v ?? "").trim() || "-";

const companyOf = (o) =>
  text(o.companyId && typeof o.companyId === "object" ? o.companyId.companyName : o.companyName);
const locationOf = (o) => text(o.assignedLocation?.name || o.assignedLocation);

const getPaid = (o) =>
  Array.isArray(o.paymentHistory) && o.paymentHistory.length
    ? round2(o.paymentHistory.reduce((s, p) => s + Number(p.paymentAmount || 0), 0))
    : Number(o.alreadyPaidAmount ?? o.advanceAmount ?? 0);

const getStatus = (o, paid) => {
  const total = Number(o.totalAmount || 0);
  if (paid <= 0) return "Not Received";
  return total > 0 && paid >= total ? "Fully Received" : "Partially Received";
};

// ---------- DRAWING ----------
const table = (doc, y, options) => {
  autoTable(doc, {
    theme: "grid",
    startY: y,
    margin: { left: M, right: M, top: M, bottom: 12 },
    rowPageBreak: "avoid",
    ...options,
    styles: {
      fontSize: 9, cellPadding: 2.2, textColor: C.text, lineColor: C.border,
      lineWidth: 0.2, valign: "top", overflow: "linebreak", ...options.styles,
    },
    headStyles: { fillColor: C.head, textColor: C.text, fontStyle: "bold" },
  });
  return doc.lastAutoTable.finalY;
};

// navy band; moves to a new page if little space is left
const band = (doc, title, y) => {
  if (y + 30 > doc.internal.pageSize.getHeight()) {
    doc.addPage();
    y = M;
  }
  doc.setFillColor(...C.navy).rect(M, y, doc.internal.pageSize.getWidth() - M * 2, 7, "F");
  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(255);
  doc.text(title, M + 3, y + 4.8);
  return y + 7;
};

// label | value | label | value
const info = (doc, y, body) => {
  const label = { cellWidth: 38, fontStyle: "bold", fillColor: C.soft, textColor: C.muted };
  return table(doc, y, { body, columnStyles: { 0: label, 2: label } });
};

const wide = (label, value) => [label, { content: text(value), colSpan: 3 }];

// =========================================================
// MAIN PDF FUNCTION
// =========================================================
export const downloadOrderPdf = (order) => {
  if (!order) return;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();

  const paid = getPaid(order);
  const total = Number(order.totalAmount || 0);
  const pending = Math.max(round2(total - paid), 0);
  const tax = Number(order.taxPercentage || 0);

  // ---------- HEADER ----------
  doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(...C.navy);
  doc.text(`Order ${order.orderNo || ""}`.trim(), M, M + 6);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...C.muted);
  doc.text(`Source: ${text(order.source)}   |   Enquiry No: ${text(order.enquiryNo)}`, W - M, M + 2, { align: "right" });
  doc.text(`${fmtDate(order.startDate)}  to  ${fmtDate(order.endDate)}`, W - M, M + 7, { align: "right" });
  doc.setDrawColor(...C.navy).setLineWidth(1).line(M, M + 10, W - M, M + 10);

  // ---------- SUMMARY CARDS ----------
  const cards = [
    ["Total Amount", rs(total), C.text],
    ["Already Paid", rs(paid), C.green],
    ["Pending Amount", rs(pending), pending > 0 ? C.red : C.green],
    ["Payment Status", getStatus(order, paid), C.text],
  ];
  const cardW = (W - M * 2 - 9) / 4;
  cards.forEach(([label, value, color], i) => {
    const x = M + i * (cardW + 3);
    doc.setFillColor(...C.soft).setDrawColor(...C.border).setLineWidth(0.2);
    doc.roundedRect(x, M + 14, cardW, 16, 2, 2, "FD");
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...C.muted);
    doc.text(label, x + 3, M + 19.5);
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...color);
    doc.text(value, x + 3, M + 26.5);
  });

  // ---------- CUSTOMER ----------
  let y = band(doc, "Customer & Enquiry", M + 35);
  y = info(doc, y, [
    ["Customer Name", text(order.customerName), "Company Name", companyOf(order)],
    ["Phone Number", text(order.phone), "Platform", text(order.platform)],
    ["Customer Location", text(order.customerLocation), "Assigned Location", locationOf(order)],
    wide("Delivery Address", order.deliveryAddress),
    wide("Original Requirement", order.originalRequirement),
    wide("Additional Details", order.additionalDetails),
  ]);

  // ---------- PRODUCTS + ADDITIONAL ITEMS (one table) ----------
  const products = (order.products || []).map((p) => [
    text(p.finishedMaterialCategoryName || p.finishedMaterialCategoryId?.name),
    text(p.productName || p.productId?.name),
    text(p.size),
    (p.fields || [])
      .map((f) => `${f.fieldName || f.fieldId?.fieldName || f.fieldId?.label || "-"}: ${f.requestedQuantity ?? 0}`)
      .join(",  ") || "-",
    rs(p.amount ?? p.ratePerPiece),
  ]);
  const extras = (order.descriptions || []).map((d) => {
    const q = Number(d.quantity || 0);
    const r = Number(d.rate || 0);
    return ["Additional Item", text(d.description), "-", `Qty: ${q}  x  ${rs(r)}`, rs(d.amount ?? q * r)];
  });
  const items = [...products, ...extras].map((row, i) => [i + 1, ...row]);
  const taxAmount = Number(order.taxAmount || 0);
  const subTotal = order.subTotal ?? round2(total - taxAmount);

  const totalRow = (label, value) => [
    { content: label, colSpan: 5, styles: { halign: "right", fillColor: C.soft, fontStyle: "bold" } },
    { content: rs(value), styles: { fillColor: C.soft, fontStyle: "bold" } },
  ];

  y = band(doc, "Product / Item Details", y + 5);
  y = table(doc, y, {
    head: [["#", "Material / Type", "Product / Description", "Size", "Quantity", { content: "Amount", styles: { halign: "right" } }]],
    body: [
      ...(items.length ? items : [[{ content: "No items.", colSpan: 6, styles: { halign: "center" } }]]),
      totalRow("Sub Total", subTotal),
      totalRow(tax > 0 ? `Tax (${tax}%)` : "Tax", taxAmount),
      totalRow("Total Amount", total),
    ],
    showHead: "everyPage",
    columnStyles: {
      0: { cellWidth: 10 }, 1: { cellWidth: 40 }, 2: { cellWidth: 70 },
      3: { cellWidth: 30 }, 5: { cellWidth: 35, halign: "right" },
    },
  });

  // ---------- PAYMENT HISTORY ----------
  const history = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
  y = band(doc, "Payment History", y + 5);
  y = table(doc, y, {
    head: [["#", "Date", "Mode", "Reference", "Remarks", { content: "Amount", styles: { halign: "right" } }]],
    body: history.length
      ? history.map((p, i) => [
          i + 1, fmtDate(p.paymentDate), text(p.paymentMode),
          text(p.referenceNumber), text(p.remarks), rs(p.paymentAmount),
        ])
      : [[{ content: paid > 0 ? "No payment entries saved." : "No payment received yet.", colSpan: 6, styles: { halign: "center", textColor: C.muted } }]],
    columnStyles: { 0: { cellWidth: 10 }, 5: { cellWidth: 35, halign: "right" } },
  });

  // ---------- REMARKS ----------
  if (String(order.remarks ?? "").trim()) info(doc, y + 5, [wide("Remarks", order.remarks)]);

  // ---------- PAGE NUMBERS ----------
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...C.muted);
    doc.text(`Page ${page} of ${pages}`, W - M, H - 5, { align: "right" });
  }

  doc.save(`${order.orderNo || "order"}.pdf`);
};
