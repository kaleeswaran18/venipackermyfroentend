
// =========================================================
// ORDER PDF (jspdf + jspdf-autotable)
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
  purple: [124, 58, 237],
  green: [22, 163, 74],
  orange: [255, 247, 237],
  greenSoft: [240, 253, 244],
};

// ---------- HELPERS ----------

const round2 = (value) => Math.round(value * 100) / 100;

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const rs = (value) => `Rs. ${money(value)}`;

const fmtDate = (date) => {
  if (!date) return "-";

  const value = new Date(date);

  return Number.isNaN(value.getTime())
    ? "-"
    : value.toLocaleDateString("en-GB");
};

const text = (value) => {
  const result = String(value ?? "").trim();
  return result || "-";
};

const companyOf = (order) =>
  order.companyId && typeof order.companyId === "object"
    ? order.companyId.companyName || "-"
    : order.companyName || "-";

const locationOf = (order) =>
  order.assignedLocation?.name || order.assignedLocation || "-";

const getPaid = (order) => {
  if (
    Array.isArray(order.paymentHistory) &&
    order.paymentHistory.length > 0
  ) {
    return round2(
      order.paymentHistory.reduce(
        (sum, payment) =>
          sum + Number(payment.paymentAmount || 0),
        0
      )
    );
  }

  return Number(
    order.alreadyPaidAmount ?? order.advanceAmount ?? 0
  );
};

const getStatus = (order, paid) => {
  const total = Number(order.totalAmount || 0);

  if (paid <= 0) return "Not Received";
  if (total > 0 && paid >= total) return "Fully Received";

  return "Partially Received";
};

// ---------- DRAWING HELPERS ----------

const baseTable = {
  theme: "grid",
  margin: {
    left: MARGIN,
    right: MARGIN,
    top: MARGIN,
    bottom: MARGIN,
  },
  styles: {
    fontSize: 9,
    cellPadding: 2.6,
    textColor: COLORS.text,
    lineColor: COLORS.border,
    lineWidth: 0.2,
    valign: "middle",
    overflow: "linebreak",
  },
  headStyles: {
    fillColor: COLORS.soft,
    textColor: COLORS.text,
    fontStyle: "bold",
  },
};

const sectionTitle = (doc, title, color, y) => {
  const pageHeight = doc.internal.pageSize.getHeight();

  if (y + 30 > pageHeight - MARGIN) {
    doc.addPage();
    y = MARGIN;
  }

  doc.setFillColor(...color);
  doc.roundedRect(MARGIN, y, 3, 7, 1, 1, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.text);

  doc.text(title, MARGIN + 6, y + 5.5);

  return y + 10;
};

const nextY = (doc, gap = 8) =>
  doc.lastAutoTable.finalY + gap;

// Label / Value information table

const infoTable = (doc, rows, startY) => {
  autoTable(doc, {
    ...baseTable,
    startY,
    body: rows,
    columnStyles: {
      0: {
        cellWidth: 34,
        fontStyle: "bold",
        fillColor: COLORS.soft,
        textColor: COLORS.muted,
      },
      1: { cellWidth: "auto" },
      2: {
        cellWidth: 34,
        fontStyle: "bold",
        fillColor: COLORS.soft,
        textColor: COLORS.muted,
      },
      3: { cellWidth: "auto" },
    },
  });
};

// =========================================================
// MAIN PDF FUNCTION
// =========================================================

export const downloadOrderPdf = (order) => {
  if (!order) return;

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const paid = getPaid(order);

  const total = Number(order.totalAmount || 0);

  const pending = Math.max(
    round2(total - paid),
    0
  );

  const status = getStatus(order, paid);

  const taxPercentage = Number(
    order.taxPercentage || 0
  );

  // ---------- TITLE ----------

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...COLORS.text);

  doc.text(
    `Order ${order.orderNo || ""}`.trim(),
    MARGIN,
    18
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);

  doc.text(
    `Source: ${text(order.source)}`,
    MARGIN,
    24
  );

  if (order.enquiryNo) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COLORS.blue);

    doc.text(
      `Enquiry No : ${order.enquiryNo}`,
      pageWidth - MARGIN,
      18,
      { align: "right" }
    );
  }

  let y = 32;

  // =======================================================
  // 1. CUSTOMER & ENQUIRY INFORMATION
  // =======================================================

  y = sectionTitle(
    doc,
    "Customer & Enquiry Information",
    COLORS.blue,
    y
  );

  infoTable(
    doc,
    [
      [
        "Customer Name *",
        text(order.customerName),
        "Company Name",
        companyOf(order),
      ],
      [
        "Phone Number",
        text(order.phone),
        "Platform",
        text(order.platform),
      ],
      [
        "Customer Location",
        text(order.customerLocation),
        "Enquiry No",
        text(order.enquiryNo),
      ],
      [
        "Original Requirement *",
        {
          content: text(order.originalRequirement),
          colSpan: 3,
        },
      ],
      [
        "Additional Details",
        {
          content: text(order.additionalDetails),
          colSpan: 3,
        },
      ],
      [
        "Delivery Address *",
        {
          content: text(order.deliveryAddress),
          colSpan: 3,
        },
      ],
      [
        "Assigned Location *",
        {
          content: text(locationOf(order)),
          colSpan: 3,
        },
      ],
    ],
    y
  );

  y = nextY(doc);

  // =======================================================
  // 2. ORDER SCHEDULE
  // =======================================================

  y = sectionTitle(
    doc,
    "Order Schedule",
    COLORS.blue,
    y
  );

  infoTable(
    doc,
    [
      [
        "Start Date *",
        fmtDate(order.startDate),
        "Expected / End Date *",
        fmtDate(order.endDate),
      ],
    ],
    y
  );

  y = nextY(doc);

  // =======================================================
  // 3. PRODUCT / ITEM DETAILS
  // =======================================================

  y = sectionTitle(
    doc,
    "Product / Item Details",
    COLORS.purple,
    y
  );

  // PRODUCT ROWS

  const productRows = (order.products || []).map(
    (product, index) => {

      const fieldsText = (
        product.fields || []
      )
        .map(
          (field) =>
            `${field.fieldName || field.fieldId?.fieldName || "-"}: ${field.requestedQuantity ?? 0}`
        )
        .join("\n");

      return [
        index + 1,

        text(product.finishedMaterialCategoryName),

        text(
          product.productName ||
          product.productId?.name
        ),

        text(product.size),

        fieldsText || "-",

        rs(
          product.amount ??
          product.ratePerPiece ??
          0
        ),
      ];
    }
  );

  autoTable(doc, {
    ...baseTable,

    startY: y,

    head: [[
      "S.No",
      "Finished Material",
      "Product",
      "Size",
      "Fields / Quantity",
      "Amount",
    ]],

    body: productRows.length
      ? productRows
      : [
          [
            {
              content: "No products.",
              colSpan: 6,
              styles: {
                halign: "center",
              },
            },
          ],
        ],

    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 31 },
      2: { cellWidth: 28 },
      3: { cellWidth: 20 },
      4: { cellWidth: "auto" },
      5: {
        cellWidth: 25,
        halign: "right",
      },
    },
  });

  y = nextY(doc);

  // =======================================================
  // 3A. ADDITIONAL ITEMS / DESCRIPTION DETAILS
  // =======================================================

  const descriptionRows = (
    order.descriptions || []
  ).map((item, index) => {

    const quantity = Number(item.quantity || 0);

    const rate = Number(item.rate || 0);

    const amount = Number(
      item.amount ?? quantity * rate
    );

    return [
      index + 1,

      text(item.description),

      quantity,

      rs(rate),

      rs(amount),
    ];
  });

  if (descriptionRows.length > 0) {

    y = sectionTitle(
      doc,
      "Additional Items / Description Details",
      COLORS.purple,
      y
    );

    autoTable(doc, {
      ...baseTable,

      startY: y,

      head: [[
        "S.No",
        "Description",
        "Quantity",
        "Rate",
        "Amount",
      ]],

      body: descriptionRows,

      columnStyles: {
        0: { cellWidth: 15 },
        1: { cellWidth: "auto" },
        2: {
          cellWidth: 23,
          halign: "right",
        },
        3: {
          cellWidth: 30,
          halign: "right",
        },
        4: {
          cellWidth: 30,
          halign: "right",
        },
      },
    });

    y = nextY(doc);
  }

  // =======================================================
  // 4. ADDITIONAL INFORMATION
  // =======================================================

  y = sectionTitle(
    doc,
    "Additional Information",
    COLORS.purple,
    y
  );

  infoTable(
    doc,
    [
      [
        "Remarks",
        {
          content: text(order.remarks),
          colSpan: 3,
        },
      ],
    ],
    y
  );

  y = nextY(doc);

  // =======================================================
  // 5. PAYMENT DETAILS
  // =======================================================

  y = sectionTitle(
    doc,
    "Payment Details",
    COLORS.green,
    y
  );

  // TOTAL AMOUNT + TAX AMOUNT

  infoTable(
    doc,
    [
      [
        "Total Amount",
        {
          content: rs(total),
          styles: { fontStyle: "bold" },
        },

        taxPercentage > 0
          ? `Tax Amount (${taxPercentage}%)`
          : "Tax Amount",

        {
          content: rs(order.taxAmount),
          styles: { fontStyle: "bold" },
        },
      ],
    ],
    y
  );

  y = nextY(doc, 4);

  // PAYMENT HISTORY

  const history = Array.isArray(order.paymentHistory)
    ? order.paymentHistory
    : [];

  autoTable(doc, {
    ...baseTable,

    startY: y,

    head: [[
      "#",
      "Date",
      "Amount",
      "Mode",
      "Reference",
    ]],

    body: history.length
      ? history.map((payment, index) => [
          index + 1,
          fmtDate(payment.paymentDate),
          rs(payment.paymentAmount),
          text(payment.paymentMode),
          text(payment.referenceNumber),
        ])
      : [
          [
            {
              content: "No payment received yet.",
              colSpan: 5,
              styles: {
                halign: "center",
                textColor: COLORS.muted,
              },
            },
          ],
        ],

    columnStyles: {
      0: { cellWidth: 12 },
      2: { halign: "right" },
    },
  });

  y = nextY(doc, 4);

  // ALREADY PAID / PENDING / STATUS

  autoTable(doc, {
    ...baseTable,

    startY: y,

    head: [[
      "Already Paid",
      "Pending Amount",
      "Payment Status",
    ]],

    body: [[
      rs(paid),
      rs(pending),
      status,
    ]],

    headStyles: {
      fillColor: COLORS.soft,
      textColor: COLORS.muted,
      fontStyle: "normal",
      fontSize: 8,
    },

    styles: {
      ...baseTable.styles,
      fontStyle: "bold",
      fontSize: 10,
      cellPadding: 3.5,
    },

    columnStyles: {
      1: { fillColor: COLORS.orange },
      2: { fillColor: COLORS.greenSoft },
    },
  });

  // =======================================================
  // FOOTER - PAGE NUMBERS
  // =======================================================

  const pageCount = doc.getNumberOfPages();

  for (
    let page = 1;
    page <= pageCount;
    page += 1
  ) {
    doc.setPage(page);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);

    doc.text(
      `Page ${page} of ${pageCount}`,
      pageWidth - MARGIN,
      pageHeight - 6,
      { align: "right" }
    );
  }

  // DOWNLOAD PDF

  doc.save(`${order.orderNo || "order"}.pdf`);
};
