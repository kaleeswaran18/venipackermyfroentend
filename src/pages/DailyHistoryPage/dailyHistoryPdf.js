import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// Daily history PDF (A4 landscape), location wise:
// Attendance -> Production -> Consumption -> Finished Material (M CITY / Others)
// -> Items / Nails / Consumables -> Customer Delivery -> Update History
const M = 10;
const BRAND = [63, 90, 84];
const DARK = [15, 23, 42];
const HEAD_FILL = [230, 236, 234];
const STATUS_COLORS = {
  Working: [21, 128, 61],
  Leave: [180, 83, 9],
  Permission: [37, 99, 235],
};

const clean = (value) =>
  value === undefined || value === null || value === ""
    ? "-"
    : String(value).replace(/₹/g, "Rs ");

const oneLine = (value) => clean(value).replace(/\n+/g, " - ");

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

const pageW = (doc) => doc.internal.pageSize.getWidth();
const bottom = (doc) => doc.internal.pageSize.getHeight() - M;

// Starts a new page when the needed height is not available.
function ensureSpace(doc, y, needed) {
  if (y + needed <= bottom(doc)) return y;
  doc.addPage();
  return M;
}

function sectionTitle(doc, y, title, needed = 24) {
  const top = ensureSpace(doc, y, needed);
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...BRAND);
  doc.text(title, M, top + 3);
  return top + 5;
}

function table(doc, y, title, head, body, options = {}) {
  const top = sectionTitle(doc, y, title);

  if (!body.length) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(110);
    doc.text("No records", M, top + 2);
    return top + 8;
  }

  const { styles, ...rest } = options;

  autoTable(doc, {
    startY: top,
    head,
    body,
    theme: "grid",
    margin: { left: M, right: M, top: M, bottom: M },
    rowPageBreak: "avoid",
    showFoot: "lastPage",
    styles: {
      fontSize: 8,
      cellPadding: 1.4,
      textColor: 20,
      overflow: "linebreak",
      ...styles,
    },
    headStyles: { fillColor: HEAD_FILL, textColor: 20, halign: "center" },
    ...rest,
  });

  return doc.lastAutoTable.finalY + 6;
}

/* ---------------- ATTENDANCE CARDS ---------------- */

// row: [name, status, workCategory, location, punchIn, punchOut, hours, remark]
function drawPerson(doc, row, x, y, width) {
  const [name, , role, , punchIn, punchOut, hours, remark] = row;
  const fit = (text, max) => doc.splitTextToSize(String(text), max)[0];

  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...DARK);
  const shownName = fit(clean(name), width);
  doc.text(shownName, x, y);
  const nameWidth = doc.getTextWidth(shownName);

  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(100);
  if (role && width - nameWidth > 8) {
    doc.text(fit(`(${role})`, width - nameWidth - 1.5), x + nameWidth + 1.5, y);
  }

  const lines = [];
  const has = (time) => time && time !== "-";
  if (has(punchIn) || has(punchOut)) {
    lines.push(`In: ${clean(punchIn)}  Out: ${clean(punchOut)}`);
  }
  if (hours !== undefined && hours !== null) lines.push(`Work time: ${hours}`);
  if (remark) lines.push(fit(clean(remark), width));

  lines.forEach((line, index) => doc.text(line, x, y + 3.4 * (index + 1)));
}

function drawAttendance(doc, y, rows) {
  let top = sectionTitle(doc, y, `1. Attendance (${rows.length})`, 40);

  const statuses = [
    ...new Set([...Object.keys(STATUS_COLORS), ...rows.map((r) => r[1])]),
  ];
  const gap = 4;
  const cardW =
    (pageW(doc) - M * 2 - gap * (statuses.length - 1)) / statuses.length;
  const slot = rows.some((r) => r[7]) ? 16 : 13;

  const cards = statuses.map((status) => ({
    status,
    list: rows.filter((r) => r[1] === status),
    cols: status === "Working" ? 2 : 1,
  }));
  const totalRows = Math.max(
    1,
    ...cards.map((c) => Math.ceil(c.list.length / c.cols))
  );

  let done = 0;
  while (done < totalRows) {
    let fitRows = Math.floor((bottom(doc) - top - 15) / slot);
    if (fitRows < 1) {
      doc.addPage();
      top = M;
      fitRows = Math.floor((bottom(doc) - top - 15) / slot);
    }

    const count = Math.min(fitRows, totalRows - done);
    const cardH = 15 + count * slot;

    cards.forEach((card, index) => {
      const x = M + index * (cardW + gap);
      const color = STATUS_COLORS[card.status] || BRAND;

      doc.setDrawColor(220).setLineWidth(0.2);
      doc.roundedRect(x, top, cardW, cardH, 1.5, 1.5);
      doc.setFillColor(...color).rect(x + 1, top, cardW - 2, 1.2, "F");

      doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...DARK);
      doc.text(clean(card.status), x + 3, top + 8);
      doc.setTextColor(...color);
      doc.text(String(card.list.length), x + cardW - 3, top + 8, {
        align: "right",
      });

      if (!card.list.length) {
        doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100);
        doc.text("No employees", x + 3, top + 15);
        return;
      }

      const colW = (cardW - 4) / card.cols;
      card.list
        .slice(done * card.cols, (done + count) * card.cols)
        .forEach((row, i) =>
          drawPerson(
            doc,
            row,
            x + 3 + (i % card.cols) * colW,
            top + 15 + Math.floor(i / card.cols) * slot,
            colW - 3
          )
        );
    });

    done += count;
    top += cardH + 6;
  }

  return top;
}

/* ---------------- PRODUCTION (VALUE CHIPS) ---------------- */

// "Base: 1, Top: 9" -> chips that wrap inside the given width
function layoutChips(doc, text, maxWidth) {
  doc.setFontSize(8);
  let x = 0;
  let line = 0;

  const chips = String(text || "")
    .split(/, (?=[^,]+: )/)
    .filter(Boolean)
    .map((part) => {
      const cut = part.lastIndexOf(": ");
      const label = part.slice(0, cut).trim();
      const value = part.slice(cut + 2);

      doc.setFont("helvetica", "normal");
      const labelW = doc.getTextWidth(label);
      doc.setFont("helvetica", "bold");
      const width = labelW + Math.max(10, doc.getTextWidth(value) + 4) + 6;

      if (x && x + width > maxWidth) {
        x = 0;
        line += 1;
      }
      const chip = { label, value, labelW, width, x, line };
      x += width + 2.5;
      return chip;
    });

  return { chips, lines: line + 1 };
}

function drawProduction(doc, y, rows) {
  const hasRemark = rows.some((r) => r[4]);
  const valuesW = pageW(doc) - M * 2 - 12 - 55 - (hasRemark ? 50 : 0);

  return table(
    doc,
    y,
    `2. Production (${rows.length})`,
    [["#", "Product", "Values", ...(hasRemark ? ["Remark"] : [])]],
    rows.map((r, i) => [
      i + 1,
      clean(r[0]),
      "",
      ...(hasRemark ? [clean(r[4])] : []),
    ]),
    {
      styles: { fontSize: 9, cellPadding: 2.4, valign: "middle" },
      columnStyles: {
        0: { cellWidth: 12 },
        1: { cellWidth: 55, fontStyle: "bold" },
        2: { cellWidth: valuesW },
        ...(hasRemark ? { 3: { cellWidth: 50 } } : {}),
      },
      didParseCell: (cell) => {
        if (cell.section !== "body" || cell.column.index !== 2) return;
        const { lines } = layoutChips(doc, rows[cell.row.index][2], valuesW - 6);
        cell.cell.styles.minCellHeight = lines * 7 + 2;
      },
      didDrawCell: (cell) => {
        if (cell.section !== "body" || cell.column.index !== 2) return;
        const { chips, lines } = layoutChips(
          doc,
          rows[cell.row.index][2],
          valuesW - 6
        );
        const startY =
          cell.cell.y + (cell.cell.height - lines * 7) / 2 + 3.5;

        chips.forEach((chip) => {
          const x = cell.cell.x + 3 + chip.x;
          const mid = startY + chip.line * 7;

          doc.setDrawColor(215).setLineWidth(0.2);
          doc.roundedRect(x, mid - 3, chip.width, 6, 1.2, 1.2);
          doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100);
          doc.text(chip.label, x + 2, mid + 1);
          doc.setFont("helvetica", "bold").setTextColor(...DARK);
          doc.text(
            chip.value,
            x + chip.labelW + 4 + (chip.width - chip.labelW - 4) / 2,
            mid + 1,
            { align: "center" }
          );
        });
      },
    }
  );
}

/* ---------------- FINISHED MATERIAL ---------------- */

const FM_SIZES = ["base", "top", "reaper"];
const FM_GROUPS = [
  ["OPENING STOCK", "opening"],
  ["PRODUCTION", "production"],
  ["STOCK TRANSFER", "transfer"],
  ["DISPATCH", "dispatch"],
  ["CLOSING STOCK", "closing"],
];

const keyOf = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const findField = (stock, size) =>
  (stock.fields || []).find((f) => keyOf(f.fieldName) === size);

// "(KAK-30)" below the transfer quantity
function transferText(details = []) {
  const text = details
    .filter((d) => num(d.quantity) !== 0)
    .map((d) => `${d.location || "Unknown"}-${Math.abs(num(d.quantity))}`)
    .join(", ");
  return text ? `\n(${text})` : "";
}

function drawFinished(doc, y, title, stocks) {
  const head = [
    FM_GROUPS.map(([label]) => ({ content: label, colSpan: 4 })),
    FM_GROUPS.flatMap(() => ["SIZE", "BASE", "TOP", "REAPER"]),
  ];

  const body = stocks.map((stock) =>
    FM_GROUPS.flatMap(([, key]) => [
      clean(stock.product),
      ...FM_SIZES.map((size) => {
        const field = findField(stock, size);
        const amount = String(num(field?.[key]));
        return key === "transfer"
          ? amount + transferText(field?.transferDetails)
          : amount;
      }),
    ])
  );

  const total = FM_GROUPS.flatMap(([, key]) => [
    "TOTAL",
    ...FM_SIZES.map((size) =>
      String(
        stocks.reduce((sum, s) => sum + num(findField(s, size)?.[key]), 0)
      )
    ),
  ]);

  const columnStyles = {};
  [0, 4, 8, 12, 16].forEach((i) => {
    columnStyles[i] = { cellWidth: 22 };
  });

  return table(doc, y, title, head, body, {
    foot: [total],
    footStyles: { fillColor: [255, 255, 255], textColor: 20 },
    styles: { fontSize: 7.5, cellPadding: 1.2 },
    columnStyles,
  });
}

/* ---------------- OVERALL STOCK ---------------- */

const categoryName = (category) =>
  typeof category === "string"
    ? category
    : category?.name || category?.categoryName || "-";

function drawStock(doc, y, title, rows) {
  return table(
    doc,
    y,
    title,
    [[
      "Category", "Item Name", "Unit", "Opening", "Purchase / Stock In",
      "Transfer In", "Transfer Out", "Used", "Closing",
    ]],
    rows.map((s) =>
      [
        categoryName(s.category), s.name, s.unit, s.opening, s.purchase,
        s.transferIn, s.transferOut, s.used, s.closing,
      ].map(clean)
    ),
    { columnStyles: { 0: { cellWidth: 40 }, 1: { cellWidth: 55 } } }
  );
}

/* ---------------- CUSTOMER DELIVERY ---------------- */

// Reads the product text built in DailyHistoryPage (getProductText).
function parseProducts(text) {
  return String(text || "")
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const [name, ...lines] = block.split("\n");
      const info = [name];
      const fields = [];

      lines.forEach((line) => {
        const match = line.match(
          /^(.*): Ordered (.*), Delivered (.*), Pending (.*?)(?:, Stock Deducted (.*))?$/
        );
        if (match) fields.push(match.slice(1).map(clean));
        else info.push(clean(line));
      });

      if (!fields.length) fields.push(["-", "-", "-", "-", "-"]);
      return { info: info.join("\n"), fields };
    });
}

// row: [deliveryNo, customer, location, status, productsText, tax, remarks]
function drawDeliveries(doc, y, rows) {
  const body = rows.flatMap((r) => {
    const products = parseProducts(r[4]);
    if (!products.length) {
      products.push({ info: "-", fields: [["-", "-", "-", "-", "-"]] });
    }
    const total = products.reduce((sum, p) => sum + p.fields.length, 0);
    const span = (content, rowSpan) => ({ content: clean(content), rowSpan });

    return products.flatMap((product, p) =>
      product.fields.map((field, f) => {
        const first = p === 0 && f === 0;
        return [
          ...(first
            ? [span(r[0], total), span(r[1], total), span(r[3], total)]
            : []),
          ...(f === 0 ? [span(product.info, product.fields.length)] : []),
          ...field,
          ...(first ? [span(r[5], total), span(r[6], total)] : []),
        ];
      })
    );
  });

  return table(
    doc,
    y,
    `9. Customer Delivery (${rows.length})`,
    [[
      "Delivery No", "Customer", "Status", "Product", "Size / Field",
      "Ordered", "Delivered", "Pending", "Stock Deducted", "Tax", "Remarks",
    ]],
    body,
    { rowPageBreak: "auto", columnStyles: { 3: { cellWidth: 48 } } }
  );
}

/* ---------------- ONE DAY ---------------- */

const locationsOf = (day) =>
  [
    ...new Set([
      ...(day.attendance || []).map((r) => r[3]),
      ...(day.production || []).map((r) => r[3]),
      ...(day.consumption || []).map((r) => r[3]),
      ...(day.deliveries || []).map((r) => r[2]),
      ...(day.history || []).map((r) => r[3]),
      ...(day.openingStockRows || []).map((r) => r.location),
      ...(day.finishedMaterialRows || []).map((r) => r.location),
    ]),
  ]
    .filter(Boolean)
    .sort();

function drawHeader(doc, day, locationName) {
  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(0);
  doc.text("Veni Packers", M, M + 4);
  doc.setFontSize(11);
  doc.text(`Daily History - ${day.title}`, pageW(doc) - M, M + 4, {
    align: "right",
  });
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100);
  doc.text(`Location: ${locationName}`, M, M + 9);
  return M + 12;
}

function drawDay(doc, day, locationName) {
  let y = drawHeader(doc, day, locationName);
  const locations = locationsOf(day);

  if (!locations.length) {
    doc.text("No records for this date", M, y + 5);
    return;
  }

  locations.forEach((location, index) => {
    // every location starts on its own page
    if (index) {
      doc.addPage();
      y = M;
    }

    const at = (rows, i) => (rows || []).filter((r) => r[i] === location);
    const here = (rows) =>
      (rows || []).filter((r) => r.location === location);

    doc.setFillColor(...BRAND).rect(M, y, pageW(doc) - M * 2, 7, "F");
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(255);
    doc.text(`LOCATION: ${location}`, M + 3, y + 5);
    y += 10;

    y = drawAttendance(doc, y, at(day.attendance, 3));
    y = drawProduction(doc, y, at(day.production, 3));

    const consumption = at(day.consumption, 3);
    y = table(
      doc,
      y,
      `3. Consumption (${consumption.length})`,
      [["Name", "Type", "Values", "Remark", "Updated By"]],
      consumption.map((r) => [r[0], r[1], r[2], r[4], r[5]].map(clean))
    );

    const finished = here(day.finishedMaterialRows);
    const isMcity = (s) => keyOf(s.company).includes("mcity");
    y = drawFinished(
      doc, y, "4. Finished Material - M CITY", finished.filter(isMcity)
    );
    y = drawFinished(
      doc, y, "5. Finished Material - OTHERS COMPANY",
      finished.filter((s) => !isMcity(s))
    );

    [
      ["item", "6. Overall Stock - Items"],
      ["nail", "7. Overall Stock - Nails"],
      ["consumable", "8. Overall Stock - Consumables"],
    ].forEach(([type, title]) => {
      y = drawStock(
        doc,
        y,
        title,
        here(day.openingStockRows).filter((s) => keyOf(s.type) === type)
      );
    });

    y = drawDeliveries(doc, y, at(day.deliveries, 2));

    const history = at(day.history, 3);
    y = table(
      doc,
      y,
      `10. Update History (${history.length})`,
      [[
        "Time", "Type", "Action", "Details",
        "Old Value", "New Value", "Updated By",
      ]],
      history.map((r) =>
        [r[0], r[1], r[2], r[4], r[5], r[6], r[7]].map(oneLine)
      ),
      { columnStyles: { 4: { cellWidth: 65 }, 5: { cellWidth: 65 } } }
    );
  });
}

export function buildDailyHistoryPdf({ days, locationName }) {
  const doc = new jsPDF({ orientation: "landscape" });

  days.forEach((day, index) => {
    if (index) doc.addPage();
    drawDay(doc, day, locationName);
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(100);
    doc.text(`Page ${page} of ${pages}`, pageW(doc) - M, bottom(doc) + 5, {
      align: "right",
    });
  }

  return doc;
}

export function downloadDailyHistoryPdf({ days, locationName }) {
  const keys = days.map((d) => d.dateKey);
  const name =
    keys.length === 1 ? keys[0] : `${keys[0]}_to_${keys[keys.length - 1]}`;

  buildDailyHistoryPdf({ days, locationName }).save(
    `daily-history_${name}.pdf`
  );
}
