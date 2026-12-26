import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Users,
  Factory,
  Boxes,
  Truck,
  History,
  MapPin,
  Clock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import * as XLSX from "xlsx";

import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import api from "../../api/axios";

import { downloadDailyHistoryPdf } from "./dailyHistoryPdf";
import "./DailyHistoryPage.css";
import "./DailyHistoryRedesign.css";

const HISTORY_FILTERS = [
  { id: "all", label: "All" },
  { id: "attendance", label: "Attendance" },
  { id: "production", label: "Production" },
  { id: "consumption", label: "Consumption" },
  { id: "customer_delivery", label: "Delivery" },
];

/* ========================================================= */
/* HELPERS                                                    */
/* ========================================================= */

const formatDateKey = (value) => {
  if (!value) return "";

  // Keep date-only values unchanged to avoid timezone shifting.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  // Use the browser's local date instead of UTC (toISOString).
  // Example: 2026-11-30T18:30:00.000Z becomes 2026-12-01 in India.
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatFullDate = (date) => {
  if (!date) return "";

  return new Date(date).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

const formatTime = (date) => {
  if (!date) return "-";

  return new Date(date).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDateTime = (date) => {
  if (!date) return "-";

  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// "base" -> "Base", "cubicMeter" -> "Cubic Meter"
const formatLabel = (key) =>
  String(key || "")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (char) => char.toUpperCase());

const getTypeLabel = (type) => {
  switch (type) {
    case "production":
      return "Production";
    case "consumption":
      return "Consumption";
    case "customer_delivery":
      return "Delivery";
    case "attendance":
      return "Attendance";
    default:
      return type || "-";
  }
};

const getActionLabel = (action) => {
  switch (action) {
    case "created":
      return "Created";
    case "updated":
      return "Updated";
    case "deleted":
      return "Deleted";
    default:
      return action || "-";
  }
};

const getLocationName = (location) =>
  location?.name || (typeof location === "string" ? location : "-");

// Safely resolve populated names or plain string values used in stock reports.
const getName = (value) => {
  if (!value) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    return value.name || value.categoryName || value.itemName || value.productName || "—";
  }
  return String(value);
};

const getId = (value) => {
  if (!value) return "";
  if (typeof value === "object") return String(value._id || value.id || "");
  return String(value);
};

const getLocalDateKey = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getDayStatus = (employeeDay) => employeeDay?.status || "-";

const getUserName = (user) =>
  user?.name || user?.email || (typeof user === "string" ? user : "-");

// Stock report helpers
const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const getStockHistoryDate = (entry) =>
  formatDateKey(entry?.movementDate || entry?.date || entry?.createdAt);

const getStockReferenceName = (stock) => {
  const reference = stock?.referenceId;
  if (reference && typeof reference === "object") {
    return reference.name || reference.itemName || reference.productName || "-";
  }
  return stock?.itemName || stock?.name || "-";
};

const getStockValues = (value) => {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value);
  if (typeof value.toObject === "function") return value.toObject();
  return typeof value === "object" ? value : {};
};

// Calculate active customer dispatch quantity for one stock field.
// A RETURN before the first DISPATCH in the selected day's history reverses
// a dispatch made earlier (outside this day), so it must not reduce today's
// dispatch total. After a DISPATCH appears, subsequent RETURN/DISPATCH entries
// are applied in chronological order for that delivery.
const getActiveDispatchQuantity = (history, fieldName) => {
  const deliveryMovements = (history || [])
    .filter((entry) => {
      const type = String(entry?.movementType || "").toUpperCase();
      const direction = String(entry?.movementDirection || "").toUpperCase();
      const referenceId = getId(entry?.referenceId);
      const quantity = Math.abs(toNumber(getStockValues(entry?.values)[fieldName]));

      return (
        referenceId &&
        String(entry?.referenceType || "").toLowerCase() === "customerdelivery" &&
        quantity > 0 &&
        ((type === "DISPATCH" && direction === "REMOVE") ||
          (type === "RETURN" && direction === "ADD"))
      );
    })
    .slice()
    .sort((a, b) => {
      const timeA = new Date(a.createdAt || a.date || 0).getTime();
      const timeB = new Date(b.createdAt || b.date || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      // ObjectId timestamps provide a stable fallback when timestamps match.
      return String(a._id || "").localeCompare(String(b._id || ""));
    });

  const quantityByDelivery = new Map();

  deliveryMovements.forEach((entry) => {
    const referenceId = getId(entry.referenceId);
    const type = String(entry.movementType || "").toUpperCase();
    const quantity = Math.abs(toNumber(getStockValues(entry.values)[fieldName]));
    const current = quantityByDelivery.get(referenceId) || {
      hasDispatch: false,
      quantity: 0,
    };

    if (type === "DISPATCH") {
      current.hasDispatch = true;
      current.quantity += quantity;
    } else if (type === "RETURN" && current.hasDispatch) {
      current.quantity = Math.max(0, current.quantity - quantity);
    }

    quantityByDelivery.set(referenceId, current);
  });

  return [...quantityByDelivery.values()].reduce(
    (sum, item) => sum + item.quantity,
    0
  );
};

const getSnapshotValues = (snapshot) => {
  if (!snapshot) return {};
  if (snapshot.values) return getStockValues(snapshot.values);
  return getStockValues(snapshot);
};

const getStockMovementTotal = (values) =>
  Object.values(getStockValues(values)).reduce((sum, value) => sum + toNumber(value), 0);

// Format movement details as location-wise quantities.
const formatLocationBreakdown = (entries) =>
  entries
    .filter((entry) => toNumber(entry.quantity) !== 0)
    .map((entry) => `${entry.location || "Unknown"}-${Math.abs(toNumber(entry.quantity))}`)
    .join(", ");

// Company name: categoryDetails (updates) or company (updatesHistory)
const getCompanyName = (data) => {
  if (!data) return "";

  if (data.categoryDetails?.name) return data.categoryDetails.name;

  if (data.company && typeof data.company === "object") {
    return data.company.name || "";
  }

  return data.company || "";
};

const getRemark = (data) => data?.remark || data?.workerDetails || "";

// Value chips of one record (attendance / production / consumption)
const getValueItems = (data) => {
  if (!data) return [];

  const items = [];

  if (data.workersPresent !== undefined) {
    items.push({ label: "Workers", value: data.workersPresent });
  }

  if (data.values && typeof data.values === "object") {
    Object.entries(data.values).forEach(([key, value]) => {
      items.push({ label: formatLabel(key), value });
    });
  }

  if (data.quantity !== undefined) {
    items.push({
      label: "Quantity",
      value: `${data.quantity}${data.unit ? ` ${data.unit}` : ""}`,
    });
  }

  if (Number(data.cft || 0) > 0) {
    items.push({ label: "CFT", value: data.cft });
  }

  if (Number(data.cubicMeter || 0) > 0) {
    items.push({ label: "Cubic Meter", value: data.cubicMeter });
  }

  if (Array.isArray(data.pieces)) {
    data.pieces
      .filter((piece) => Number(piece.count || 0) > 0)
      .forEach((piece) => {
        items.push({
          label: `${piece.width}x ${piece.height} x ${piece.inch} `,
          value: piece.count,
        });
      });
  }

  return items;
};

// "2026-12" -> "December 2026"
const formatMonthLabel = (monthKey) => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
};

const getAttendanceRecords = (weeks, dateKey, locationId) => {
  const records = [];
  weeks.forEach((week) => {
    (week.locations || []).forEach((locationEntry) => {
      (locationEntry.employees || []).forEach((employee) => {
        (employee.days || []).forEach((day) => {
          if (getLocalDateKey(day.date) !== dateKey) return;

          const actualWorkLocationId = getId(day.workLocationId);
          if (!actualWorkLocationId) return;
          if (locationId !== "all" && actualWorkLocationId !== locationId) return;

          records.push({
            ...day,
            employeeId: employee.employeeId,
            employeeName: employee.name || employee.employeeName || "Unknown Employee",
            workLocationId: actualWorkLocationId,
          });
        });
      });
    });
  });
  return records;
};

const getDeliveryRecords = (deliveries, dateKey, locationId) =>
  deliveries.filter((delivery) => {
    if (getLocalDateKey(delivery.actualDeliveryDate) !== dateKey) return false;
    const assignedLocationId = getId(delivery.orderId?.assignedLocation);
    if (!assignedLocationId) return false;
    return locationId === "all" || assignedLocationId === locationId;
  });

const getValueText = (data) =>
  getValueItems(data)
    .map((item) => `${String(item.label).trim()}: ${item.value}`)
    .join(", ");

const getProductText = (product) =>
  [
    `${product.productName || "-"}${product.size ? ` (${product.size})` : ""}`,
    product.finishedMaterialCategoryName || "",
    `Rate: ${product.ratePerPiece ?? "-"}, Amount: ${product.amount ?? "-"}`,
    ...(product.fields || []).map(
      (field) =>
        `${field.fieldName}: Ordered ${field.orderedQuantity ?? "-"}, Delivered ${
          field.deliveredQuantity ?? "-"
        }, Pending ${field.pendingQuantity ?? "-"}${
          field.stockDeductedQuantity !== undefined
            ? `, Stock Deducted ${field.stockDeductedQuantity}`
            : ""
        }`
    ),
  ]
    .filter(Boolean)
    .join("\n");



// Reusable date-specific stock calculations for PDF exports.
function buildOpeningStockReportForDate({ openingStocks, stockTransfers, dateKey, locationId }) {

    if (!dateKey) return [];

    return openingStocks
      .filter((stock) => locationId === "all" ||
        getId(stock.locationId || stock.location) === locationId)
      .filter((stock) => stock.type !== "finished_material")
      .map((stock) => {
        const stockHistory = [...(stock.stockHistory || [])]
          .filter((entry) => getStockHistoryDate(entry))
          .sort((a, b) => new Date(a.movementDate || a.date || a.createdAt) - new Date(b.movementDate || b.date || b.createdAt));
        const dayHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) === dateKey);
        const priorHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) < dateKey);
        const nextHistory = stockHistory.find((entry) => getStockHistoryDate(entry) > dateKey);
        const openingSource = priorHistory.length
          ? "priorHistory"
          : dayHistory.length
            ? "dayHistory"
            : nextHistory
              ? "nextHistory"
              : "currentStock";
        const opening = priorHistory.length
          ? toNumber(priorHistory[priorHistory.length - 1].newStock ?? priorHistory[priorHistory.length - 1].afterStock?.quantity)
          : dayHistory.length
            ? toNumber(dayHistory[0].oldStock ?? dayHistory[0].beforeStock?.quantity)
            : nextHistory
              ? toNumber(nextHistory.oldStock ?? nextHistory.beforeStock?.quantity)
              : toNumber(stock.currentStock);

        // DEBUG: Show the exact source used for each row's Opening Stock.
        if (
          String(getStockReferenceName(stock)).toLowerCase().includes("plywood") ||
          String(getStockReferenceName(stock)).toLowerCase().includes("pinewood")
        ) {
          console.log("[DailyHistory] Opening Stock calculation:", {
            id: stock._id,
            name: getStockReferenceName(stock),
            type: stock.type || stock.itemType,
            location: getLocationName(stock.locationId || stock.location),
            selectedDate,
            currentStock: stock.currentStock,
            openingSource,
            opening,
            stockHistoryCount: stockHistory.length,
            priorHistoryCount: priorHistory.length,
            dayHistoryCount: dayHistory.length,
            hasNextHistory: Boolean(nextHistory),
            stockHistory: stockHistory,
          });
        }

        const sumBy = (predicate) => dayHistory.reduce((sum, entry) => {
          if (!predicate(entry)) return sum;
          const before = toNumber(entry.oldStock ?? entry.beforeStock?.quantity);
          const after = toNumber(entry.newStock ?? entry.afterStock?.quantity);
          return sum + Math.abs(toNumber(entry.quantity) || (after - before));
        }, 0);

        const purchase = sumBy((entry) =>
          ["PURCHASE", "OPENING_STOCK", "STOCK_IN", "ADD"].includes(String(entry.movementType || "").toUpperCase()) &&
          String(entry.referenceType || "").toLowerCase() !== "stocktransfer"
        );
        const used = sumBy((entry) =>
          ["CONSUMPTION", "USED", "STOCK_OUT", "REMOVE"].includes(String(entry.movementType || "").toUpperCase())
        );
        const closing = dayHistory.length
          ? toNumber(dayHistory[dayHistory.length - 1].newStock ?? dayHistory[dayHistory.length - 1].afterStock?.quantity)
          : opening;

        const transferRows = stockTransfers.filter((transfer) =>
          String(transfer.itemType) === String(stock.type) &&
          getId(transfer.referenceId) === getId(stock.referenceId) &&
          (stock.type !== "item" || getId(transfer.category) === getId(stock.category)) &&
          formatDateKey(transfer.transferDate || transfer.createdAt) === dateKey
        );
        const locationId = getId(stock.locationId || stock.location);
        const transferIn = transferRows.filter((t) => getId(t.toLocation) === locationId)
          .reduce((sum, t) => sum + toNumber(t.quantity) + (t.pieces || []).reduce((n, piece) => n + toNumber(piece.count), 0), 0);
        const transferOut = transferRows.filter((t) => getId(t.fromLocation) === locationId)
          .reduce((sum, t) => sum + toNumber(t.quantity) + (t.pieces || []).reduce((n, piece) => n + toNumber(piece.count), 0), 0);

        return {
          id: stock._id,
          type: stock.type || stock.itemType || "-",
          category: stock.category || stock.categoryId || null,
          name: getStockReferenceName(stock),
          location: getLocationName(stock.locationId || stock.location),
          unit: stock.unit || "",
          opening, purchase, transferIn, transferOut, used, closing,
          pieces: stock.pieces || [],
        };
      });
}

function buildFinishedMaterialStockReportForDate({ finishedMaterialStocks, stockTransfers, dateKey, locationId, history: dailyHistory }) {

    if (!dateKey) return [];

    return finishedMaterialStocks
      .filter((stock) => locationId === "all" ||
        getId(stock.locationId || stock.location) === locationId)
      .map((stock) => {
        const stockHistory = [...(stock.stockHistory || [])]
          .filter((entry) => getStockHistoryDate(entry))
          .sort((a, b) => new Date(a.date || a.createdAt) - new Date(b.date || b.createdAt));
        const dayHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) === dateKey);
        const priorHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) < dateKey);
        const nextHistory = stockHistory.find((entry) => getStockHistoryDate(entry) > dateKey);
        const firstDay = dayHistory[0];
        const lastDay = dayHistory[dayHistory.length - 1];
        const openingSnapshot = priorHistory.length
          ? getSnapshotValues(priorHistory[priorHistory.length - 1].afterStock)
          : firstDay ? getSnapshotValues(firstDay.beforeStock)
            : nextHistory ? getSnapshotValues(nextHistory.beforeStock) : {};
        const closingSnapshot = lastDay ? getSnapshotValues(lastDay.afterStock) : openingSnapshot;
        const currentValues = getStockValues(stock.values);
        const allFieldNames = new Set([
          ...Object.keys(currentValues),
          ...Object.keys(openingSnapshot),
          ...Object.keys(closingSnapshot),
          ...stockTransfers
            .filter((transfer) =>
              transfer.itemType === "finished_material" &&
              formatDateKey(transfer.transferDate || transfer.createdAt) === dateKey &&
              getId(transfer.productId) === getId(stock.productId || stock.product) &&
              getId(transfer.categoryId) === getId(stock.categoryId || stock.category)
            )
            .flatMap((transfer) => Object.keys(getStockValues(transfer.values))),
          ...stockHistory.flatMap((entry) => [
            ...Object.keys(getStockValues(entry.values)),
            ...Object.keys(getSnapshotValues(entry.beforeStock)),
            ...Object.keys(getSnapshotValues(entry.afterStock)),
          ]),
        ]);

        const fields = [...allFieldNames].map((fieldName) => {
          const movement = (types, direction) => dayHistory.reduce((sum, entry) => {
            const type = String(entry.movementType || "").toUpperCase();
            const entryDirection = String(entry.movementDirection || "").toUpperCase();
            if (!types.includes(type) || (direction && entryDirection !== direction)) return sum;
            return sum + toNumber(getStockValues(entry.values)[fieldName]);
          }, 0);
          // Production report must show the final saved production quantity
          // from DailyHistory.updates, not the stockHistory audit deltas.
          // Edit audit entries can contain REMOVE values (e.g. -5) even when
          // the final production value is zero.
          const stockLocationId = getId(stock.locationId || stock.location);
          const stockProductId = getId(stock.productId || stock.product);
          const stockCategoryId = getId(stock.categoryId || stock.category);
          const production = (dailyHistory?.updates || []).reduce((sum, update) => {
            if (update.type !== "production") return sum;
            if (getId(update.locationId) !== stockLocationId) return sum;
            const data = update.data || {};
            if (getId(data.productId) !== stockProductId) return sum;
            if (stockCategoryId && getId(data.categoryId) !== stockCategoryId) return sum;
            return sum + toNumber(getStockValues(data.values)[fieldName]);
          }, 0);
          // Calculate finished-material transfers from Stock Transfer API.
          // This captures transfers by their actual source/destination locations,
          // even when the destination stockHistory has no TRANSFER_IN entry.
          const matchingTransfers = stockTransfers.filter((transfer) =>
            transfer.itemType === "finished_material" &&
            formatDateKey(transfer.transferDate || transfer.createdAt) === dateKey &&
            getId(transfer.productId) === stockProductId &&
            (!stockCategoryId || getId(transfer.categoryId) === stockCategoryId)
          );
          const transferInRows = matchingTransfers.filter(
            (transfer) => getId(transfer.toLocation) === stockLocationId
          );
          const transferOutRows = matchingTransfers.filter(
            (transfer) => getId(transfer.fromLocation) === stockLocationId
          );
          const transferIn = transferInRows.reduce(
            (sum, transfer) => sum + toNumber(getStockValues(transfer.values)[fieldName]), 0
          );
          const transferOut = transferOutRows.reduce(
            (sum, transfer) => sum + toNumber(getStockValues(transfer.values)[fieldName]), 0
          );
          const transfer = transferIn - transferOut;
          const transferDetails = [
            ...transferInRows.map((item) => ({
              location: getLocationName(item.fromLocation),
              quantity: getStockValues(item.values)[fieldName],
            })),
            ...transferOutRows.map((item) => ({
              location: getLocationName(item.toLocation),
              quantity: getStockValues(item.values)[fieldName],
            })),
          ];

          const dispatch = getActiveDispatchQuantity(dayHistory, fieldName);
          const dispatchDetails = dispatch > 0
            ? [{ location: getLocationName(stock.locationId || stock.location), quantity: dispatch }]
            : [];

          return {
            fieldName,
            opening: toNumber(openingSnapshot[fieldName]),
            production,
            transferIn,
            transferOut,
            transfer,
            transferDetails,
            dispatch,
            dispatchDetails,
            closing: lastDay ? toNumber(closingSnapshot[fieldName]) : toNumber(openingSnapshot[fieldName]),
          };
        });

        // Category can be populated directly, nested under productId, or
        // exposed through a company/category label depending on the API response.
        const companyValue =
          stock.categoryId?.name ||
          stock.category?.name ||
          stock.productId?.categoryId?.name ||
          stock.product?.categoryId?.name ||
          stock.companyName ||
          stock.productId?.companyName ||
          stock.company ||
          stock.productId?.company ||
          "";

        return {
          id: stock._id,
          company: typeof companyValue === "string"
            ? companyValue
            : companyValue?.name || "",
          product: stock.productId?.name || stock.product?.name || "-",
          location: getLocationName(stock.locationId || stock.location),
          fields,
        };
      });
}

/* ========================================================= */
/* SMALL UI PIECES                                            */
/* ========================================================= */

function ValueChips({ data }) {
  const items = getValueItems(data);

  if (items.length === 0) return <span className="dh-muted">-</span>;

  return (
    <div className="dh-chips">
      {items.map((item, index) => (
        <span className="dh-chip" key={`${item.label}-${index}`}>
          <em>{item.label}</em>
          <b>{item.value}</b>
        </span>
      ))}
    </div>
  );
}

function Section({ tone, Icon, title, count, children }) {
  return (
    <section className={`dh-section dh-tone-${tone}`}>
      <div className="dh-section-head">
        <div className="dh-section-title">
          <span className="dh-section-icon">
            <Icon size={20} />
          </span>

          <h3>{title}</h3>
        </div>

        <span className="dh-count">{count}</span>
      </div>

      {children}
    </section>
  );
}

function EmptyState({ text }) {
  return <div className="dh-empty">{text}</div>;
}

// One production / consumption / delivery record
function RecordCard({ record, tone, title, subtitle, badge }) {
  const data = record.data || {};
  const remark = getRemark(data);

  return (
    <article className={`dh-record dh-tone-${tone}`}>
      <div className="dh-record-top">
        <div className="dh-record-name">
          <h4>{title || "-"}</h4>

          <div className="dh-record-meta">
            {badge && <span className="dh-badge">{badge}</span>}
            {subtitle && <span className="dh-sub">{subtitle}</span>}
          </div>
        </div>

        <span className="dh-time">
          <Clock size={13} />
          {formatTime(record.updatedAt)}
        </span>
      </div>

      <ValueChips data={data} />

      {remark && <p className="dh-remark">{remark}</p>}

      <div className="dh-record-foot">
        <span className="dh-loc">
          <MapPin size={13} />
          {getLocationName(record.locationId)}
        </span>

        <span>by {getUserName(record.updatedBy)}</span>
      </div>
    </article>
  );
}

/* ========================================================= */
/* PAGE                                                       */
/* ========================================================= */

function DailyHistoryPage() {
  const [dailyHistories, setDailyHistories] = useState([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [locations, setLocations] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState("all");
  const [attendanceWeeks, setAttendanceWeeks] = useState([]);
  const [customerDeliveries, setCustomerDeliveries] = useState([]);
  const [openingStocks, setOpeningStocks] = useState([]);
  const [finishedMaterialStocks, setFinishedMaterialStocks] = useState([]);
  const [stockTransfers, setStockTransfers] = useState([]);
  const [stockReportLoading, setStockReportLoading] = useState(false);
  const [stockReportError, setStockReportError] = useState("");
  const [activeStockTab, setActiveStockTab] = useState("finished_material");
  const [activeFinishedCompany, setActiveFinishedCompany] = useState("mcity");
  const [activeOverallType, setActiveOverallType] = useState("item");
  const [activeItemCategory, setActiveItemCategory] = useState("new");
  const [moduleLoading, setModuleLoading] = useState(false);
  const [moduleError, setModuleError] = useState("");

  // Month filter and multiple date selection for PDF
  const [selectedMonth, setSelectedMonth] = useState("all");
  const [multiSelect, setMultiSelect] = useState(false);
  const [pickedDates, setPickedDates] = useState([]);

  const stripRef = useRef(null);

  // =========================================
  // GET DAILY HISTORY
  // (shared axios instance handles base URL, token and cookies)
  // =========================================

  useEffect(() => {
    const fetchDailyHistories = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get("/daily-history");

        const histories = response.data?.data || [];

        setDailyHistories(histories);

        if (histories.length > 0) {
          const latest = formatDateKey(histories[0].date);
          setSelectedDate(latest);
          setSelectedMonth(latest.slice(0, 7));
        }
      } catch (err) {
        console.error("Daily history fetch error:", err);

        setError(
          err.response?.data?.message ||
            err.message ||
            "Failed to load daily history"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchDailyHistories();
  }, []);

  // =========================================
  // GET LOCATIONS, ATTENDANCE & CUSTOMER DELIVERY
  // =========================================

  useEffect(() => {
    const fetchHistoryModules = async () => {
      try {
        setModuleLoading(true);
        setModuleError("");

        const [locationResponse, attendanceResponse, deliveryResponse] =
          await Promise.all([
            api.get("/locations"),
            api.get("/employee-attendance"),
            api.get("/customer-delivery"),
          ]);

        setLocations(locationResponse.data?.data || []);
        setAttendanceWeeks(attendanceResponse.data?.data || []);
        setCustomerDeliveries(deliveryResponse.data?.data || []);
      } catch (err) {
        console.error("Daily history module fetch error:", err);

        setModuleError(
          err.response?.data?.message ||
            err.message ||
            "Failed to load attendance and delivery history"
        );
      } finally {
        setModuleLoading(false);
      }
    };

    fetchHistoryModules();
  }, []);

  // =========================================
  // GET STOCK DATA FOR DATE-WISE OVERALL STOCK
  // =========================================
  useEffect(() => {
    const fetchStockReportData = async () => {
      try {
        setStockReportLoading(true);
        setStockReportError("");

        const [openingResponse, finishedResponse, transferResponse] = await Promise.all([
          api.get("/opening-stock"),
          api.get("/finished-material-product-stock"),
          api.get("/stock-transfers"),
        ]);

        const openingStockData = openingResponse.data?.data || [];

        // DEBUG: Verify API values for Opening Stock report.
        console.group("[DailyHistory] Opening Stock API Debug");
        console.log("API response:", openingResponse.data);
        console.table(
          openingStockData.map((stock) => ({
            id: stock._id,
            type: stock.type || stock.itemType,
            name: getStockReferenceName(stock),
            category: getName(stock.category || stock.categoryId),
            location: getLocationName(stock.locationId || stock.location),
            currentStock: stock.currentStock,
            stockHistoryCount: Array.isArray(stock.stockHistory) ? stock.stockHistory.length : 0,
            hasStockHistory: Array.isArray(stock.stockHistory) && stock.stockHistory.length > 0,
          }))
        );
        console.groupEnd();

        setOpeningStocks(openingStockData);
        setFinishedMaterialStocks(finishedResponse.data?.data || []);
        setStockTransfers(transferResponse.data?.data || []);
      } catch (err) {
        console.error("Overall stock report fetch error:", err);
        setStockReportError(
          err.response?.data?.message ||
            err.message ||
            "Failed to load overall stock report"
        );
      } finally {
        setStockReportLoading(false);
      }
    };

    fetchStockReportData();
  }, []);

  // =========================================
  // SELECTED DAY
  // =========================================

  const selectedHistory = useMemo(() => {
    if (!selectedDate) return null;

    return dailyHistories.find(
      (history) => formatDateKey(history.date) === selectedDate
    );
  }, [dailyHistories, selectedDate]);

  const attendanceRecords = useMemo(
    () =>
      selectedDate
        ? getAttendanceRecords(attendanceWeeks, selectedDate, selectedLocationId)
        : [],
    [attendanceWeeks, selectedDate, selectedLocationId]
  );

  const attendanceGroups = useMemo(() => ([
    { status: "Working", records: attendanceRecords.filter((record) => record.status === "Working") },
    { status: "Leave", records: attendanceRecords.filter((record) => record.status === "Leave") },
    { status: "Permission", records: attendanceRecords.filter((record) => record.status === "Permission") },
  ]), [attendanceRecords]);

  const attendanceCount = attendanceRecords.length;

  // Production and consumption must follow the selected location.
  // "all" keeps records from every location for the selected date.
  const productionRecords = useMemo(
    () =>
      (selectedHistory?.updates || []).filter((update) => {
        if (update.type !== "production") return false;
        if (selectedLocationId === "all") return true;
        return getId(update.locationId) === selectedLocationId;
      }),
    [selectedHistory, selectedLocationId]
  );

  const consumptionRecords = useMemo(
    () =>
      (selectedHistory?.updates || []).filter((update) => {
        if (update.type !== "consumption") return false;
        if (selectedLocationId === "all") return true;
        return getId(update.locationId) === selectedLocationId;
      }),
    [selectedHistory, selectedLocationId]
  );

  const deliveryRecords = useMemo(
    () =>
      selectedDate
        ? getDeliveryRecords(customerDeliveries, selectedDate, selectedLocationId)
        : [],
    [customerDeliveries, selectedDate, selectedLocationId]
  );

  // Update history: newest first
  const historyEntries = useMemo(() => {
    return (selectedHistory?.updatesHistory || [])
      .filter((entry) =>
        selectedLocationId === "all" ||
        getId(entry.locationId) === selectedLocationId
      )
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }, [selectedHistory, selectedLocationId]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === "all") return historyEntries;

    return historyEntries.filter((entry) => entry.type === historyFilter);
  }, [historyEntries, historyFilter]);

  const filterCounts = useMemo(() => {
    const counts = { all: historyEntries.length };

    historyEntries.forEach((entry) => {
      counts[entry.type] = (counts[entry.type] || 0) + 1;
    });

    return counts;
  }, [historyEntries]);

  // Date-wise stock reports. Historical opening/closing balances use stockHistory
  // snapshots; movement columns are calculated from the selected day's movements.
  const openingStockReport = useMemo(() => {
    if (!selectedDate) return [];

    return openingStocks
      .filter((stock) => selectedLocationId === "all" ||
        getId(stock.locationId || stock.location) === selectedLocationId)
      .filter((stock) => stock.type !== "finished_material")
      .map((stock) => {
        const stockHistory = [...(stock.stockHistory || [])]
          .filter((entry) => getStockHistoryDate(entry))
          .sort((a, b) => new Date(a.movementDate || a.date || a.createdAt) - new Date(b.movementDate || b.date || b.createdAt));
        const dayHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) === selectedDate);
        const priorHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) < selectedDate);
        const nextHistory = stockHistory.find((entry) => getStockHistoryDate(entry) > selectedDate);
        const openingSource = priorHistory.length
          ? "priorHistory"
          : dayHistory.length
            ? "dayHistory"
            : nextHistory
              ? "nextHistory"
              : "currentStock";
        const opening = priorHistory.length
          ? toNumber(priorHistory[priorHistory.length - 1].newStock ?? priorHistory[priorHistory.length - 1].afterStock?.quantity)
          : dayHistory.length
            ? toNumber(dayHistory[0].oldStock ?? dayHistory[0].beforeStock?.quantity)
            : nextHistory
              ? toNumber(nextHistory.oldStock ?? nextHistory.beforeStock?.quantity)
              : toNumber(stock.currentStock);

        if (
          String(getStockReferenceName(stock)).toLowerCase().includes("plywood") ||
          String(getStockReferenceName(stock)).toLowerCase().includes("pinewood")
        ) {
          console.log("[DailyHistory] Opening Stock calculation:", {
            id: stock._id,
            name: getStockReferenceName(stock),
            type: stock.type || stock.itemType,
            location: getLocationName(stock.locationId || stock.location),
            selectedDate,
            currentStock: stock.currentStock,
            openingSource,
            opening,
            stockHistoryCount: stockHistory.length,
            priorHistoryCount: priorHistory.length,
            dayHistoryCount: dayHistory.length,
            hasNextHistory: Boolean(nextHistory),
            stockHistory,
          });
        }

        const sumBy = (predicate) => dayHistory.reduce((sum, entry) => {
          if (!predicate(entry)) return sum;
          const before = toNumber(entry.oldStock ?? entry.beforeStock?.quantity);
          const after = toNumber(entry.newStock ?? entry.afterStock?.quantity);
          return sum + Math.abs(toNumber(entry.quantity) || (after - before));
        }, 0);

        const purchase = sumBy((entry) =>
          ["PURCHASE", "OPENING_STOCK", "STOCK_IN", "ADD"].includes(String(entry.movementType || "").toUpperCase()) &&
          String(entry.referenceType || "").toLowerCase() !== "stocktransfer"
        );
        const used = sumBy((entry) =>
          ["CONSUMPTION", "USED", "STOCK_OUT", "REMOVE"].includes(String(entry.movementType || "").toUpperCase())
        );
        const closing = dayHistory.length
          ? toNumber(dayHistory[dayHistory.length - 1].newStock ?? dayHistory[dayHistory.length - 1].afterStock?.quantity)
          : opening;

        const transferRows = stockTransfers.filter((transfer) =>
          String(transfer.itemType) === String(stock.type) &&
          getId(transfer.referenceId) === getId(stock.referenceId) &&
          (stock.type !== "item" || getId(transfer.category) === getId(stock.category)) &&
          formatDateKey(transfer.transferDate || transfer.createdAt) === selectedDate
        );
        const locationId = getId(stock.locationId || stock.location);
        const transferIn = transferRows.filter((t) => getId(t.toLocation) === locationId)
          .reduce((sum, t) => sum + toNumber(t.quantity) + (t.pieces || []).reduce((n, piece) => n + toNumber(piece.count), 0), 0);
        const transferOut = transferRows.filter((t) => getId(t.fromLocation) === locationId)
          .reduce((sum, t) => sum + toNumber(t.quantity) + (t.pieces || []).reduce((n, piece) => n + toNumber(piece.count), 0), 0);

        return {
          id: stock._id,
          type: stock.type || stock.itemType || "-",
          category: stock.category || stock.categoryId || null,
          name: getStockReferenceName(stock),
          location: getLocationName(stock.locationId || stock.location),
          unit: stock.unit || "",
          opening, purchase, transferIn, transferOut, used, closing,
          pieces: stock.pieces || [],
        };
      });
  }, [openingStocks, stockTransfers, selectedDate, selectedLocationId]);

  const finishedMaterialStockReport = useMemo(() => {
    if (!selectedDate) return [];

    return finishedMaterialStocks
      .filter((stock) => selectedLocationId === "all" ||
        getId(stock.locationId || stock.location) === selectedLocationId)
      .map((stock) => {
        const stockHistory = [...(stock.stockHistory || [])]
          .filter((entry) => getStockHistoryDate(entry))
          .sort((a, b) => new Date(a.date || a.createdAt) - new Date(b.date || b.createdAt));
        const dayHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) === selectedDate);
        const priorHistory = stockHistory.filter((entry) => getStockHistoryDate(entry) < selectedDate);
        const nextHistory = stockHistory.find((entry) => getStockHistoryDate(entry) > selectedDate);
        const firstDay = dayHistory[0];
        const lastDay = dayHistory[dayHistory.length - 1];
        const openingSnapshot = priorHistory.length
          ? getSnapshotValues(priorHistory[priorHistory.length - 1].afterStock)
          : firstDay ? getSnapshotValues(firstDay.beforeStock)
            : nextHistory ? getSnapshotValues(nextHistory.beforeStock) : {};
        const closingSnapshot = lastDay ? getSnapshotValues(lastDay.afterStock) : openingSnapshot;
        const currentValues = getStockValues(stock.values);
        const allFieldNames = new Set([
          ...Object.keys(currentValues),
          ...Object.keys(openingSnapshot),
          ...Object.keys(closingSnapshot),
          ...stockTransfers
            .filter((transfer) =>
              transfer.itemType === "finished_material" &&
              formatDateKey(transfer.transferDate || transfer.createdAt) === selectedDate &&
              getId(transfer.productId) === getId(stock.productId || stock.product) &&
              getId(transfer.categoryId) === getId(stock.categoryId || stock.category)
            )
            .flatMap((transfer) => Object.keys(getStockValues(transfer.values))),
          ...stockHistory.flatMap((entry) => [
            ...Object.keys(getStockValues(entry.values)),
            ...Object.keys(getSnapshotValues(entry.beforeStock)),
            ...Object.keys(getSnapshotValues(entry.afterStock)),
          ]),
        ]);

        const fields = [...allFieldNames].map((fieldName) => {
          const movement = (types, direction) => dayHistory.reduce((sum, entry) => {
            const type = String(entry.movementType || "").toUpperCase();
            const entryDirection = String(entry.movementDirection || "").toUpperCase();
            if (!types.includes(type) || (direction && entryDirection !== direction)) return sum;
            return sum + toNumber(getStockValues(entry.values)[fieldName]);
          }, 0);
          // Production report must show the final saved production quantity
          // from DailyHistory.updates, not the stockHistory audit deltas.
          // Edit audit entries can contain REMOVE values (e.g. -5) even when
          // the final production value is zero.
          const stockLocationId = getId(stock.locationId || stock.location);
          const stockProductId = getId(stock.productId || stock.product);
          const stockCategoryId = getId(stock.categoryId || stock.category);
          const production = (selectedHistory?.updates || []).reduce((sum, update) => {
            if (update.type !== "production") return sum;
            if (getId(update.locationId) !== stockLocationId) return sum;
            const data = update.data || {};
            if (getId(data.productId) !== stockProductId) return sum;
            if (stockCategoryId && getId(data.categoryId) !== stockCategoryId) return sum;
            return sum + toNumber(getStockValues(data.values)[fieldName]);
          }, 0);
          // Calculate finished-material transfers from Stock Transfer API.
          // This captures transfers by their actual source/destination locations,
          // even when the destination stockHistory has no TRANSFER_IN entry.
          const matchingTransfers = stockTransfers.filter((transfer) =>
            transfer.itemType === "finished_material" &&
            formatDateKey(transfer.transferDate || transfer.createdAt) === selectedDate &&
            getId(transfer.productId) === stockProductId &&
            (!stockCategoryId || getId(transfer.categoryId) === stockCategoryId)
          );
          const transferInRows = matchingTransfers.filter(
            (transfer) => getId(transfer.toLocation) === stockLocationId
          );
          const transferOutRows = matchingTransfers.filter(
            (transfer) => getId(transfer.fromLocation) === stockLocationId
          );
          const transferIn = transferInRows.reduce(
            (sum, transfer) => sum + toNumber(getStockValues(transfer.values)[fieldName]), 0
          );
          const transferOut = transferOutRows.reduce(
            (sum, transfer) => sum + toNumber(getStockValues(transfer.values)[fieldName]), 0
          );
          const transfer = transferIn - transferOut;
          const transferDetails = [
            ...transferInRows.map((item) => ({
              location: getLocationName(item.fromLocation),
              quantity: getStockValues(item.values)[fieldName],
            })),
            ...transferOutRows.map((item) => ({
              location: getLocationName(item.toLocation),
              quantity: getStockValues(item.values)[fieldName],
            })),
          ];

          // Reconcile dispatch and return movements per delivery and field.
          const dispatch = getActiveDispatchQuantity(dayHistory, fieldName);

          const dispatchDetails = dispatch > 0
            ? [{ location: getLocationName(stock.locationId || stock.location), quantity: dispatch }]
            : [];

          return {
            fieldName,
            opening: toNumber(openingSnapshot[fieldName]),
            production,
            transferIn,
            transferOut,
            transfer,
            transferDetails,
            dispatch,
            dispatchDetails,
            closing: lastDay ? toNumber(closingSnapshot[fieldName]) : toNumber(openingSnapshot[fieldName]),
          };
        });

        // Category can be populated directly, nested under productId, or
        // exposed through a company/category label depending on the API response.
        const companyValue =
          stock.categoryId?.name ||
          stock.category?.name ||
          stock.productId?.categoryId?.name ||
          stock.product?.categoryId?.name ||
          stock.companyName ||
          stock.productId?.companyName ||
          stock.company ||
          stock.productId?.company ||
          "";

        return {
          id: stock._id,
          company: typeof companyValue === "string"
            ? companyValue
            : companyValue?.name || "",
          product: stock.productId?.name || stock.product?.name || "-",
          location: getLocationName(stock.locationId || stock.location),
          fields,
        };
      });
  }, [finishedMaterialStocks, stockTransfers, selectedDate, selectedLocationId, selectedHistory]);

  const scrollStrip = (direction) => {
    stripRef.current?.scrollBy({
      left: direction * 320,
      behavior: "smooth",
    });
  };

  // =========================================
  // MONTH FILTER
  // =========================================

  const monthOptions = [
    ...new Set(dailyHistories.map((history) => formatDateKey(history.date).slice(0, 7))),
  ]
    .sort()
    .reverse();

  const visibleHistories = dailyHistories.filter(
    (history) =>
      selectedMonth === "all" ||
      formatDateKey(history.date).startsWith(selectedMonth)
  );

  const handleMonthChange = (month) => {
    setSelectedMonth(month);

    if (month !== "all" && !selectedDate.startsWith(month)) {
      const first = dailyHistories.find((history) =>
        formatDateKey(history.date).startsWith(month)
      );
      setSelectedDate(first ? formatDateKey(first.date) : "");
    }

    stripRef.current?.scrollTo({ left: 0 });
  };

  // =========================================
  // DATE SELECTION
  // =========================================

  const handleDateClick = (key) => {
    setSelectedDate(key);

    if (multiSelect) {
      setPickedDates((current) =>
        current.includes(key)
          ? current.filter((item) => item !== key)
          : [...current, key]
      );
    }
  };

  const toggleMultiSelect = () => {
    setMultiSelect((current) => !current);
    setPickedDates([]);
  };

  const selectAllVisible = () => {
    setPickedDates((current) => [
      ...new Set([
        ...current,
        ...visibleHistories.map((history) => formatDateKey(history.date)),
      ]),
    ]);
  };

  // =========================================
  // DOWNLOAD PDF
  // =========================================

  const pdfDates = multiSelect ? pickedDates : selectedDate ? [selectedDate] : [];

  // forcedLocationId is used only by the Excel export (location wise).
  // When it is not passed, the PDF behaves exactly as before.
  const buildPdfDay = (dateKey, forcedLocationId) => {
    const activeLocationId = forcedLocationId || selectedLocationId;
    const matchesLocation = (value) =>
      activeLocationId === "all" || getId(value) === activeLocationId;

    const history = dailyHistories.find(
      (item) => formatDateKey(item.date) === dateKey
    );
    const updates = (history?.updates || []).filter((update) =>
      matchesLocation(update.locationId)
    );
    const locationOf = (id) =>
      locations.find((item) => item._id === id)?.name || "-";

    return {
      dateKey,
      title: formatFullDate(history?.date || dateKey),
      openingStockRows: buildOpeningStockReportForDate({
        openingStocks, stockTransfers, dateKey, locationId: activeLocationId,
      }),
      finishedMaterialRows: buildFinishedMaterialStockReportForDate({
        finishedMaterialStocks, stockTransfers, dateKey, locationId: activeLocationId, history,
      }),

      attendance: getAttendanceRecords(attendanceWeeks, dateKey, activeLocationId).map(
        (record) => [
          record.employeeName,
          record.status,
          record.workCategory,
          locationOf(record.workLocationId),
          formatTime(record.punchIn),
          formatTime(record.punchOut),
          record.workingHours,
          record.remark,
        ]
      ),

      production: updates
        .filter((update) => update.type === "production")
        .map((record) => [
          record.data?.product?.name,
          getCompanyName(record.data),
          getValueText(record.data),
          getLocationName(record.locationId),
          getRemark(record.data),
          getUserName(record.updatedBy),
        ]),

      consumption: updates
        .filter((update) => update.type === "consumption")
        .map((record) => [
          record.data?.reference?.name,
          getTypeLabel(record.data?.type),
          getValueText(record.data),
          getLocationName(record.locationId),
          getRemark(record.data),
          getUserName(record.updatedBy),
        ]),

      deliveries: getDeliveryRecords(customerDeliveries, dateKey, activeLocationId).map(
        (delivery) => [
          delivery.deliveryNo,
          [delivery.customerName, delivery.companyId?.companyName].filter(Boolean).join("\n"),
          getLocationName(delivery.orderId?.assignedLocation),
          delivery.deliveryStatus,
          (delivery.products || []).map(getProductText).join("\n\n"),
          delivery.taxAmount ?? 0,
          delivery.remarks,
        ]
      ),

      history: [...(history?.updatesHistory || [])]
        .filter((entry) => matchesLocation(entry.locationId))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
        .map((entry) => {
          const data = entry.newData || entry.oldData || {};
          const valueWithRemark = (value) =>
            [getValueText(value), getRemark(value)].filter(Boolean).join("\n");

          return [
            formatDateTime(entry.updatedAt),
            getTypeLabel(entry.type),
            getActionLabel(entry.action),
            getLocationName(entry.locationId),
            [data.product?.name || data.reference?.name, getCompanyName(data)]
              .filter(Boolean)
              .join("\n"),
            entry.action === "created" ? "-" : valueWithRemark(entry.oldData),
            entry.action === "deleted" ? "-" : valueWithRemark(entry.newData),
            getUserName(entry.updatedBy),
          ];
        }),
    };
  };

  const handleDownloadPdf = () => {
    if (pdfDates.length === 0) return;

    try {
      downloadDailyHistoryPdf({
        days: [...pdfDates].sort().map((dateKey) => buildPdfDay(dateKey)),
        locationName:
          selectedLocationId === "all"
            ? "All Locations"
            : locations.find((item) => item._id === selectedLocationId)?.name || "-",
      });
    } catch (err) {
      console.error("Daily history PDF error:", err);
      window.alert("Unable to download PDF.");
    }
  };

  // =========================================
  // DOWNLOAD EXCEL (DATE WISE + LOCATION WISE)
  // Summary sheet: one block per location
  // Date sheets: one sheet per date, one block per location
  // (V1 details first, then V2, then V3 ...)
  // =========================================

  const handleDownloadExcel = () => {
    if (pdfDates.length === 0) return;

    try {
      const sortedDates = [...pdfDates].sort();

      const locationName =
        selectedLocationId === "all"
          ? "All Locations"
          : locations.find((item) => item._id === selectedLocationId)?.name || "-";

      const sectionKeys = [
        "attendance",
        "production",
        "consumption",
        "deliveries",
        "history",
      ];

      const sections = [
        {
          key: "attendance",
          title: "Attendance",
          headers: [
            "Employee",
            "Status",
            "Work Category",
            "Location",
            "Punch In",
            "Punch Out",
            "Working Hours",
            "Remark",
          ],
        },
        {
          key: "production",
          title: "Production",
          headers: [
            "Product",
            "Company",
            "Values",
            "Location",
            "Remark",
            "Updated By",
          ],
        },
        {
          key: "consumption",
          title: "Consumption",
          headers: [
            "Reference",
            "Type",
            "Values",
            "Location",
            "Remark",
            "Updated By",
          ],
        },
        {
          key: "deliveries",
          title: "Customer Delivery",
          headers: [
            "Delivery No",
            "Customer / Company",
            "Location",
            "Status",
            "Products",
            "Tax Amount",
            "Remarks",
          ],
        },
        {
          key: "history",
          title: "Update History",
          headers: [
            "Time",
            "Type",
            "Action",
            "Location",
            "Details",
            "Old Value",
            "New Value",
            "Updated By",
          ],
        },
      ];

      // multi-line text -> single line for Excel cells
      const cleanCell = (value) =>
        typeof value === "string"
          ? value.replace(/\n+/g, " | ")
          : value === undefined || value === null || value === ""
            ? "-"
            : value;

      const cleanRows = (rows) =>
        rows.map((row) => row.map((cell) => cleanCell(cell)));

      // ---------- LOCATION BLOCKS ----------
      // For every location -> data of every selected date

      const targetLocations =
        selectedLocationId === "all"
          ? locations
          : locations.filter((item) => item._id === selectedLocationId);

      const locationBlocks = targetLocations
        .map((location) => ({
          location,
          days: sortedDates.map((dateKey) => buildPdfDay(dateKey, location._id)),
        }))
        .filter(
          (block) =>
            selectedLocationId !== "all" ||
            block.days.some((day) =>
              sectionKeys.some((key) => day[key].length > 0)
            )
        );

      // ---------- SUMMARY SHEET (location wise) ----------

      const summaryData = [
        ["Daily History Report"],
        [`Location: ${locationName}`],
        [`Total Dates: ${sortedDates.length}`],
      ];

      if (locationBlocks.length === 0) {
        summaryData.push([], ["No records found"]);
      }

      locationBlocks.forEach((block) => {
        summaryData.push([]);
        summaryData.push([`LOCATION: ${block.location.name}`]);
        summaryData.push([
          "Date",
          "Attendance",
          "Production",
          "Consumption",
          "Customer Delivery",
          "Update History",
        ]);

        const totals = [0, 0, 0, 0, 0];

        block.days.forEach((day) => {
          const counts = sectionKeys.map((key) => day[key].length);

          counts.forEach((count, index) => {
            totals[index] += count;
          });

          summaryData.push([day.title, ...counts]);
        });

        summaryData.push(["Total", ...totals]);
      });

      const summarySheet = XLSX.utils.aoa_to_sheet(summaryData);

      summarySheet["!cols"] = [
        { wch: 34 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 16 },
      ];
      summarySheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

      // ---------- ONE SHEET PER DATE (location wise blocks) ----------

      sortedDates.forEach((dateKey, dayIndex) => {
        const dayTitle =
          locationBlocks[0]?.days[dayIndex]?.title || formatFullDate(dateKey);

        const sheetData = [[dayTitle], [`Location: ${locationName}`]];

        let hasAnyData = false;

        locationBlocks.forEach((block) => {
          const day = block.days[dayIndex];

          const dayHasData = sectionKeys.some((key) => day[key].length > 0);

          // skip locations that have nothing on this date
          if (!dayHasData) return;

          hasAnyData = true;

          sheetData.push([]);
          sheetData.push([`LOCATION: ${block.location.name}`]);

          sections.forEach((section) => {
            const rows = day[section.key] || [];

            if (rows.length === 0) return;

            sheetData.push([]);
            sheetData.push([`${section.title} (${rows.length})`]);
            sheetData.push(section.headers);
            sheetData.push(...cleanRows(rows));
          });
        });

        if (!hasAnyData) {
          sheetData.push([], ["No records for this date"]);
        }

        const sheet = XLSX.utils.aoa_to_sheet(sheetData);

        sheet["!cols"] = [
          { wch: 24 },
          { wch: 22 },
          { wch: 28 },
          { wch: 20 },
          { wch: 40 },
          { wch: 30 },
          { wch: 30 },
          { wch: 20 },
        ];

        // Excel sheet names: max 31 chars, no special characters
        const sheetName = String(dateKey)
          .replace(/[\\/?*[\]:]/g, "-")
          .slice(0, 31);

        XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
      });

      const firstDate = sortedDates[0];
      const lastDate = sortedDates[sortedDates.length - 1];

      XLSX.writeFile(
        workbook,
        sortedDates.length === 1
          ? `daily-history_${firstDate}.xlsx`
          : `daily-history_${firstDate}_to_${lastDate}.xlsx`
      );
    } catch (err) {
      console.error("Daily history Excel error:", err);
      window.alert("Unable to download Excel.");
    }
  };

  // =========================================
  // SHELL (sidebar + header stay as they are)
  // =========================================

  const renderShell = (children) => (
    <div className="daily-history-layout">
      <Sidebar />

      <div className="daily-history-main">
        <Header />

        <main className="daily-history-content">
          <div className="dh-page">{children}</div>
        </main>
      </div>
    </div>
  );

  if (loading) {
    return renderShell(
      <div className="dh-state">Loading daily history...</div>
    );
  }

  if (error) {
    return renderShell(<div className="dh-state dh-state-error">{error}</div>);
  }

  return renderShell(
    <>
      {/* ======================================
          PAGE HEADER
      ======================================= */}

      <div className="dh-header">
        <div>
          <h1>Daily History</h1>

          <p>
            View attendance, production, consumption and daily activities.
          </p>
        </div>

        <span className="dh-days-badge">
          <CalendarDays size={16} />
          {dailyHistories.length} {dailyHistories.length === 1 ? "Day" : "Days"}
        </span>
      </div>

      {dailyHistories.length === 0 ? (
        <EmptyState text="No daily history available." />
      ) : (
        <>
          {/* ======================================
              DATE STRIP (horizontal)
          ======================================= */}

          <div className="dh-strip-card">
            <div className="dh-strip-top">
              <div className="dh-strip-title">
                <CalendarDays size={18} />
                <h2>Date Wise History</h2>
              </div>

              <div className="dh-strip-nav">
                <button
                  type="button"
                  aria-label="Scroll left"
                  onClick={() => scrollStrip(-1)}
                >
                  <ChevronLeft size={18} />
                </button>

                <button
                  type="button"
                  aria-label="Scroll right"
                  onClick={() => scrollStrip(1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
                margin: "12px 0",
              }}
            >
              <label htmlFor="daily-history-month" style={{ fontWeight: 600 }}>
                Month
              </label>
              <select
                id="daily-history-month"
                value={selectedMonth}
                onChange={(event) => handleMonthChange(event.target.value)}
                style={{ minWidth: 180, padding: "9px 12px", borderRadius: 8, border: "1px solid #d1d5db" }}
              >
                <option value="all">All Months</option>
                {monthOptions.map((month) => (
                  <option key={month} value={month}>{formatMonthLabel(month)}</option>
                ))}
              </select>

              <button type="button" className="dh-filter" onClick={toggleMultiSelect}>
                {multiSelect ? "Cancel Multiple" : "Select Multiple Dates"}
              </button>

              {multiSelect && (
                <>
                  <button type="button" className="dh-filter" onClick={selectAllVisible}>
                    Select All Shown
                  </button>
                  <button type="button" className="dh-filter" onClick={() => setPickedDates([])}>
                    Clear
                  </button>
                </>
              )}

              <div
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={pdfDates.length === 0 || moduleLoading || Boolean(moduleError)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 16px",
                  border: "none",
                  borderRadius: 8,
                  background: "#3f5a54",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: "pointer",
                  opacity: pdfDates.length === 0 || moduleLoading || moduleError ? 0.5 : 1,
                }}
              >
                <Download size={16} />
                Download PDF
                {multiSelect ? ` (${pickedDates.length} ${pickedDates.length === 1 ? "date" : "dates"})` : ""}
              </button>

              <button
                type="button"
                onClick={handleDownloadExcel}
                disabled={pdfDates.length === 0 || moduleLoading || Boolean(moduleError)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 16px",
                  border: "none",
                  borderRadius: 8,
                  background: "#16a34a",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: "pointer",
                  opacity: pdfDates.length === 0 || moduleLoading || moduleError ? 0.5 : 1,
                }}
              >
                <FileSpreadsheet size={16} />
                Download Excel
                {multiSelect ? ` (${pickedDates.length} ${pickedDates.length === 1 ? "date" : "dates"})` : ""}
              </button>
              </div>
            </div>

            <div className="dh-strip" ref={stripRef}>
              {visibleHistories.map((history) => {
                const key = formatDateKey(history.date);
                const date = new Date(history.date);

                return (
                  <button
                    key={history._id}
                    type="button"
                    className={`dh-date ${
                      (multiSelect ? pickedDates.includes(key) : selectedDate === key)
                        ? "selected"
                        : ""
                    }`}
                    aria-pressed={multiSelect ? pickedDates.includes(key) : selectedDate === key}
                    onClick={() => handleDateClick(key)}
                  >
                    <span className="dh-date-week">
                      {date.toLocaleDateString("en-IN", { weekday: "short" })}
                    </span>

                    <span className="dh-date-day">
                      {String(date.getDate()).padStart(2, "0")}
                    </span>

                    <span className="dh-date-month">
                      {date.toLocaleDateString("en-IN", {
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedHistory && (
            <>
              {/* ======================================
                  DAY TITLE + SUMMARY
              ======================================= */}

              <div className="dh-day-title">
                <h2>{formatFullDate(selectedHistory.date)}</h2>
                <span>Daily activity summary</span>
              </div>

              <div className="dh-location-filter" style={{ display: "flex", alignItems: "center", gap: 10, margin: "12px 0 18px" }}>
                <label htmlFor="daily-history-location" style={{ fontWeight: 600 }}>View on Location</label>
                <select
                  id="daily-history-location"
                  value={selectedLocationId}
                  onChange={(event) => setSelectedLocationId(event.target.value)}
                  style={{ minWidth: 180, padding: "9px 12px", borderRadius: 8, border: "1px solid #d1d5db" }}
                >
                  <option value="all">All Locations</option>
                  {locations.map((location) => (
                    <option key={location._id} value={location._id}>{location.name}</option>
                  ))}
                </select>
                {moduleLoading && <span className="dh-muted">Loading attendance & delivery...</span>}
                {moduleError && <span className="dh-state-error">{moduleError}</span>}
              </div>

              <div className="dh-summary-grid">
                <div className="dh-summary dh-tone-green">
                  <span className="dh-summary-icon">
                    <Users size={22} />
                  </span>

                  <div>
                    <span>Attendance</span>
                    <strong>{attendanceCount} Workers</strong>
                  </div>
                </div>

                <div className="dh-summary dh-tone-blue">
                  <span className="dh-summary-icon">
                    <Factory size={22} />
                  </span>

                  <div>
                    <span>Production</span>
                    <strong>{productionRecords.length} Records</strong>
                  </div>
                </div>

                <div className="dh-summary dh-tone-orange">
                  <span className="dh-summary-icon">
                    <Boxes size={22} />
                  </span>

                  <div>
                    <span>Consumption</span>
                    <strong>{consumptionRecords.length} Records</strong>
                  </div>
                </div>

                <div className="dh-summary dh-tone-purple">
                  <span className="dh-summary-icon">
                    <Truck size={22} />
                  </span>

                  <div>
                    <span>Customer Delivery</span>
                    <strong>{deliveryRecords.length} Records</strong>
                  </div>
                </div>
              </div>

              {/* ======================================
                  ATTENDANCE
              ======================================= */}

              <Section
                tone="green"
                Icon={Users}
                title="Attendance"
                count={`${attendanceRecords.length} Workers`}
              >
                {attendanceRecords.length === 0 ? (
                  <EmptyState text="No attendance records for this date and location" />
                ) : (
                  <div className="dh-record-grid">
                    {attendanceGroups.map((group) => (
                      <div key={group.status} className="dh-att-card">
                        <div className="dh-section-head">
                          <h4>{group.status}</h4>
                          <span className="dh-count">{group.records.length}</span>
                        </div>
                        {group.records.length === 0 ? (
                          <span className="dh-muted">No employees</span>
                        ) : group.records.map((record, index) => (
                          <div key={`${record.employeeId || record.employeeName}-${index}`} className="dh-old">
                            <div className="dh-record-meta">
                              <strong>{record.employeeName}</strong>
                              {record.workCategory && (
                                <span className="dh-sub">{record.workCategory}</span>
                              )}
                            </div>
                            <span className="dh-loc">
                              <MapPin size={13} />
                              {locations.find((item) => item._id === record.workLocationId)?.name || "-"}
                            </span>
                            {(record.punchIn || record.punchOut) && (
                              <p className="dh-remark">
                                {record.punchIn ? `In: ${formatTime(record.punchIn)}` : ""}
                                {record.punchIn && record.punchOut ? " | " : ""}
                                {record.punchOut ? `Out: ${formatTime(record.punchOut)}` : ""}
                              </p>
                            )}
                            {record.workingHours !== undefined && record.workingHours !== null && (
                              <p className="dh-remark">Working Hours: {record.workingHours}</p>
                            )}
                            {record.remark && <p className="dh-remark">{record.remark}</p>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              {/* ======================================
                  PRODUCTION
              ======================================= */}

              <Section
                tone="blue"
                Icon={Factory}
                title="Production"
                count={`${productionRecords.length} Records`}
              >
                {productionRecords.length === 0 ? (
                  <EmptyState text="No production records for this date and location" />
                ) : (
                  <div className="dh-record-grid">
                    {productionRecords.map((record) => (
                      <RecordCard
                        key={record._id}
                        record={record}
                        tone="blue"
                        title={record.data?.product?.name}
                        subtitle={getCompanyName(record.data)}
                      />
                    ))}
                  </div>
                )}
              </Section>

              {/* ======================================
                  CONSUMPTION
              ======================================= */}

              <Section
                tone="orange"
                Icon={Boxes}
                title="Consumption"
                count={`${consumptionRecords.length} Records`}
              >
                {consumptionRecords.length === 0 ? (
                  <EmptyState text="No consumption records for this date and location" />
                ) : (
                  <div className="dh-record-grid">
                    {consumptionRecords.map((record) => (
                      <RecordCard
                        key={record._id}
                        record={record}
                        tone="orange"
                        title={record.data?.reference?.name}
                        badge={getTypeLabel(record.data?.type)}
                        subtitle={
                          record.data?.type === "item"
                            ? record.data?.categoryDetails?.name
                            : ""
                        }
                      />
                    ))}
                  </div>
                )}
              </Section>

              {/* ======================================
                  DATE-WISE OVERALL STOCK
              ======================================= */}
              <Section
                tone="slate"
                Icon={Boxes}
                title="Overall Stock Report"
                count={`${openingStockReport.length + finishedMaterialStockReport.length} Records`}
              >
                {stockReportLoading ? (
                  <EmptyState text="Loading stock report..." />
                ) : stockReportError ? (
                  <EmptyState text={stockReportError} />
                ) : (
                  <>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "12px 14px 16px" }}>
                      <button type="button" onClick={() => setActiveStockTab("finished_material")} className={`dh-filter ${activeStockTab === "finished_material" ? "active" : ""}`}>
                        Finished Material
                      </button>
                      <button type="button" onClick={() => setActiveStockTab("overall_stock")} className={`dh-filter ${activeStockTab === "overall_stock" ? "active" : ""}`}>
                        Overall Stock
                      </button>
                    </div>

                    {activeStockTab === "finished_material" ? (
                      <div className="dh-table-wrap" style={{ marginBottom: 18 }}>
                        <h4 style={{ padding: "12px 14px 0" }}>Finished Material Daily Report</h4>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "12px 14px" }}>
                          <button
                            type="button"
                            onClick={() => setActiveFinishedCompany("mcity")}
                            className={`dh-filter ${activeFinishedCompany === "mcity" ? "active" : ""}`}
                          >
                            M CITY
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveFinishedCompany("othercompany")}
                            className={`dh-filter ${activeFinishedCompany === "othercompany" ? "active" : ""}`}
                          >
                            OTHERS COMPANY
                          </button>
                        </div>
                        {(() => {
                          const rows = finishedMaterialStockReport.filter((stock) => {
                            const company = String(stock.company || "")
                              .toLowerCase()
                              .replace(/[^a-z0-9]/g, "");
                            const isMcity = company.includes("mcity");
                            const isOtherCompany =
                              company.includes("othercompany") ||
                              company.includes("otherscompany") ||
                              company.includes("other");
                            return activeFinishedCompany === "mcity"
                              ? isMcity
                              : isOtherCompany;
                          });
                          return rows.length === 0 ? (
                          <EmptyState text={`No ${activeFinishedCompany === "mcity" ? "M CITY" : "OTHERS COMPANY"} finished material products found for this date and location`} />
                          ) : (
                           <div style={{ overflowX: "auto" }}>
                             {(() => {
                               // M CITY uses BASE / TOP / REAPER; OTHERS COMPANY uses BOX / PALLET.
                               const fieldNames = activeFinishedCompany === "othercompany"
                                 ? ["box", "pallet"]
                                 : ["base", "top", "reaper"];
                               const groups = [
                                 ["Opening Stock", "opening"],
                                 ["Production", "production"],
                                 ["Stock Transfer", "transfer"],
                                 ["Dispatch", "dispatch"],
                                 ["Closing Stock", "closing"],
                               ];
                               const valueFor = (stock, fieldName, key) => {
                                 const field = stock.fields.find(
                                   (item) => String(item.fieldName).toLowerCase().replace(/[^a-z]/g, "") === fieldName
                                 );
                                 return toNumber(field?.[key]);
                               };
                               const totalFor = (fieldName, key) =>
                                 rows.reduce((sum, stock) => sum + valueFor(stock, fieldName, key), 0);

                               return (
                                 <table className="dh-table">
                                   <thead>
                                     <tr>
                                       {groups.map(([label]) => (
                                         <th key={label} colSpan={fieldNames.length + 1} style={{ textAlign: "center" }}>{label}</th>
                                       ))}
                                     </tr>
                                     <tr>
                                       {groups.map(([label, key]) => (
                                         <React.Fragment key={key}>
                                           <th>Size</th>
                                           {fieldNames.map((field) => (
                                             <th key={`${key}-${field}`}>{formatLabel(field)}</th>
                                           ))}
                                         </React.Fragment>
                                       ))}
                                     </tr>
                                   </thead>
                                   <tbody>
                                     {rows.map((stock) => (
                                       <tr key={stock.id}>
                                         {groups.map(([label, key]) => (
                                           <React.Fragment key={`${stock.id}-${key}`}>
                                             <td>{stock.product}</td>
                                             {fieldNames.map((field) => {
                                               const fieldData = stock.fields.find(
                                                 (item) => String(item.fieldName).toLowerCase().replace(/[^a-z]/g, "") === field
                                               );
                                               const amount = valueFor(stock, field, key);
                                               const details = key === "transfer"
                                                 ? formatLocationBreakdown(fieldData?.transferDetails || [])
                                                 : "";
                                               return (
                                                 <td key={`${stock.id}-${key}-${field}`}>
                                                   <div>{amount}</div>
                                                   {details && (
                                                     <small style={{ display: "block", marginTop: 4, color: "#64748b", fontSize: 11, whiteSpace: "normal", minWidth: 100 }}>
                                                       ({details})
                                                     </small>
                                                   )}
                                                 </td>
                                               );
                                             })}
                                           </React.Fragment>
                                         ))}
                                       </tr>
                                     ))}
                                     <tr>
                                       {groups.map(([label, key]) => (
                                         <React.Fragment key={`total-${key}`}>
                                           <th>TOTAL</th>
                                           {fieldNames.map((field) => (
                                             <th key={`total-${key}-${field}`}>{totalFor(field, key)}</th>
                                           ))}
                                         </React.Fragment>
                                       ))}
                                     </tr>
                                   </tbody>
                                 </table>
                               );
                             })()}
                           </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="dh-table-wrap">
                        <h4 style={{ padding: "12px 14px 0" }}>Overall Stock Daily Report</h4>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "12px 14px" }}>
                          {[{ id: "item", label: "Items" }, { id: "nail", label: "Nails" }, { id: "consumable", label: "Consumables" }].map((tab) => (
                            <button type="button" key={tab.id} onClick={() => setActiveOverallType(tab.id)} className={`dh-filter ${activeOverallType === tab.id ? "active" : ""}`}>{tab.label}</button>
                          ))}
                        </div>
                        {activeOverallType === "item" && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "0 14px 12px" }}>
                            <button type="button" onClick={() => setActiveItemCategory("new")} className={`dh-filter ${activeItemCategory === "new" ? "active" : ""}`}>New Item</button>
                            <button type="button" onClick={() => setActiveItemCategory("used")} className={`dh-filter ${activeItemCategory === "used" ? "active" : ""}`}>Used Item</button>
                          </div>
                        )}
                        {(() => {
                          const rows = openingStockReport.filter((stock) => {
                            const type = String(stock.type || "").toLowerCase().replace(/[\s_-]/g, "");
                            if (type !== activeOverallType) return false;
                            if (activeOverallType !== "item") return true;
                            const category = String(getName(stock.category) || "").toLowerCase().replace(/[\s_-]/g, "");
                            return activeItemCategory === "new" ? category.includes("newitem") : category.includes("useditem");
                          });
                          return rows.length === 0 ? (
                            <EmptyState text={`No ${activeOverallType === "item" ? activeItemCategory === "new" ? "New Item" : "Used Item" : activeOverallType === "nail" ? "Nail" : "Consumable"} stock found for this date and location`} />
                          ) : (
                            <div style={{ overflowX: "auto" }}>
                              <table className="dh-table">
                                <thead>
                                  <tr><th colSpan="4" style={{ textAlign: "center" }}>Stock Details</th><th>Opening Stock</th><th>Purchase / Stock In</th><th colSpan="2" style={{ textAlign: "center" }}>Stock Transfer</th><th>Used / Consumption</th><th>Closing Stock</th></tr>
                                  <tr><th>Type</th><th>Category</th><th>Item</th><th>Location</th><th>Qty</th><th>Qty</th><th>Transfer In</th><th>Transfer Out</th><th>Qty</th><th>Qty</th></tr>
                                </thead>
                                <tbody>
                                  {rows.map((stock) => <tr key={stock.id}><td>{formatLabel(stock.type)}</td><td>{getName(stock.category) === "—" ? (stock.type === "item" ? "Item" : "-") : getName(stock.category)}</td><td>{stock.name}{stock.unit ? ` (${stock.unit})` : ""}</td><td>{stock.location}</td><td>{stock.opening}</td><td>{stock.purchase}</td><td>{stock.transferIn}</td><td>{stock.transferOut}</td><td>{stock.used}</td><td>{stock.closing}</td></tr>)}
                                  <tr><th colSpan="4">TOTAL</th>{["opening", "purchase", "transferIn", "transferOut", "used", "closing"].map((key) => <th key={key}>{rows.reduce((sum, stock) => sum + toNumber(stock[key]), 0)}</th>)}</tr>
                                </tbody>
                              </table>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}
              </Section>

              {/* ======================================
                  CUSTOMER DELIVERY
              ======================================= */}

              <Section
                tone="purple"
                Icon={Truck}
                title="Customer Delivery"
                count={`${deliveryRecords.length} Orders`}
              >
                {deliveryRecords.length === 0 ? (
                  <EmptyState text="No customer delivery records for this date and location" />
                ) : (
                  <div className="dh-record-grid">
                    {deliveryRecords.map((delivery) => {
                      const products = delivery.products || [];
                      const allFieldNames = [
                        ...new Set(
                          products.flatMap((product) =>
                            (product.fields || [])
                              .map((field) => field.fieldName)
                              .filter(Boolean)
                          )
                        ),
                      ];

                      return (
                        <article className="dh-record dh-tone-purple" key={delivery._id}>
                          <div className="dh-record-top">
                            <div className="dh-record-name">
                              <h4>{delivery.deliveryNo || "Customer Delivery"}</h4>
                              <div className="dh-record-meta">
                                <span className="dh-badge">{delivery.deliveryStatus || "-"}</span>
                                <span className="dh-sub">
                                  {formatDateKey(delivery.actualDeliveryDate)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="dh-details">
                            <strong>
                              {delivery.companyId?.companyName || delivery.customerName || "-"}
                            </strong>
                            <span>{getLocationName(delivery.orderId?.assignedLocation)}</span>
                          </div>

                          <div className="dh-table-wrap">
                            <table className="dh-table">
                              <thead>
                                <tr>
                                  <th>Product</th>
                                  <th>Category</th>
                                  <th>Quantity</th>
                                  {allFieldNames.map((fieldName) => (
                                    <th key={fieldName}>{fieldName}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {products.flatMap((product, productIndex) => {
                                  const fields = product.fields || [];
                                  const quantityRows = [
                                    ["Ordered", "orderedQuantity"],
                                    ["Delivered", "deliveredQuantity"],
                                    ["Pending", "pendingQuantity"],
                                  ];

                                  return quantityRows.map(([label, key], rowIndex) => (
                                    <tr key={`${product._id || productIndex}-${key}`}>
                                      {rowIndex === 0 && (
                                        <>
                                          <td rowSpan={3}>
                                            <strong>{product.productName || "-"}</strong>
                                            {product.size ? ` (${product.size})` : ""}
                                          </td>
                                          <td rowSpan={3}>
                                            {product.finishedMaterialCategoryName || "-"}
                                          </td>
                                        </>
                                      )}
                                      <td><strong>{label}</strong></td>
                                      {allFieldNames.map((fieldName) => {
                                        const field = fields.find(
                                          (item) => item.fieldName === fieldName
                                        );
                                        return (
                                          <td key={`${key}-${fieldName}`}>
                                            {field?.[key] ?? "-"}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ));
                                })}
                                {products.length === 0 && (
                                  <tr>
                                    <td colSpan={3 + allFieldNames.length} className="dh-table-empty">
                                      No product details available
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </Section>

              {/* ======================================
                  UPDATE HISTORY
              ======================================= */}

              <Section
                tone="slate"
                Icon={History}
                title="Update History"
                count={`${historyEntries.length} Records`}
              >
                <div className="dh-filters">
                  {HISTORY_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      className={`dh-filter ${
                        historyFilter === filter.id ? "active" : ""
                      }`}
                      onClick={() => setHistoryFilter(filter.id)}
                    >
                      {filter.label}
                      <span>{filterCounts[filter.id] || 0}</span>
                    </button>
                  ))}
                </div>

                <div className="dh-table-wrap">
                  <table className="dh-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Type</th>
                        <th>Action</th>
                        <th>Location</th>
                        <th>Details</th>
                        <th>Old Value</th>
                        <th>New Value</th>
                        <th>Updated By</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredHistory.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="dh-table-empty">
                            No update history available
                          </td>
                        </tr>
                      ) : (
                        filteredHistory.map((entry, index) => {
                          const data = entry.newData || entry.oldData || {};
                          const name =
                            data.product?.name || data.reference?.name || "";
                          const sub = getCompanyName(data);

                          return (
                            <tr key={entry._id || index}>
                              <td className="dh-nowrap">
                                {formatDateTime(entry.updatedAt)}
                              </td>

                              <td>
                                <span className="dh-type-pill">
                                  {getTypeLabel(entry.type)}
                                </span>
                              </td>

                              <td>
                                <span className={`dh-action ${entry.action}`}>
                                  {getActionLabel(entry.action)}
                                </span>
                              </td>

                              <td className="dh-nowrap">
                                {getLocationName(entry.locationId)}
                              </td>

                              <td>
                                {name ? (
                                  <div className="dh-details">
                                    <strong>{name}</strong>
                                    {sub && <span>{sub}</span>}
                                  </div>
                                ) : (
                                  <span className="dh-muted">-</span>
                                )}
                              </td>

                              <td>
                                {entry.action === "created" ? (
                                  <span className="dh-muted">-</span>
                                ) : (
                                  <div className="dh-old">
                                    <ValueChips data={entry.oldData} />
                                    {getRemark(entry.oldData) && (
                                      <p className="dh-remark">
                                        {getRemark(entry.oldData)}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>

                              <td>
                                {entry.action === "deleted" ? (
                                  <span className="dh-muted">-</span>
                                ) : (
                                  <div>
                                    <ValueChips data={entry.newData} />
                                    {getRemark(entry.newData) && (
                                      <p className="dh-remark">
                                        {getRemark(entry.newData)}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>

                              <td className="dh-nowrap">
                                {getUserName(entry.updatedBy)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Section>
            </>
          )}
        </>
      )}
    </>
  );
}

export default DailyHistoryPage;
