import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import {
  ShoppingCart,
  ArrowLeft,
  Plus,
  Trash2,
  RotateCcw,
  Save,
  X,
  CheckCircle,
  AlertCircle,
  CreditCard,
  Pencil,
  Check,
  Download,
  FileSpreadsheet,
} from "lucide-react";

import api from "../../api/axios";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import PurchaseList from "./purchaselist";
import usePurchaseForm, {
  PURCHASE_TYPES,
  formatMoney,
  formatDateTime,
  getNowLocal,
} from "./usePurchaseForm";
import { downloadPurchasePdf, downloadPurchaseExcel } from "./purchaseExport";
import "./purchase.css";

/* =========================================================
   SMALL UI PIECES
========================================================= */

function SectionCard({ number, title, className = "", children }) {
  return (
    <section className={`purchase-section ${className}`}>
      <div className="purchase-section-head">
        {number !== "" && <span>{number}.</span>}
        {title}
      </div>

      <div className="purchase-section-body">{children}</div>
    </section>
  );
}

function Field({ label, required, className = "", children }) {
  return (
    <div className={`purchase-field ${className}`}>
      <label>
        {label}
        {required && <span> *</span>}
      </label>

      {children}
    </div>
  );
}

/* =========================================================
   PAYMENT DETAILS (card + popup)
========================================================= */

const PAYMENT_MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Card"];
const rupee = (value) => `₹${formatMoney(value)}`;
const today = () => getNowLocal(); // current date + time

function PaymentModal({ payment, maxAmount, onClose, onSave }) {
  const isEditing = Boolean(payment);

  const [data, setData] = useState(
    payment
      ? {
          paymentDate: payment.paymentDate || today(),
          amount: payment.amount,
          paymentMode: payment.paymentMode || "Cash",
          referenceNo: payment.referenceNo || "",
          remarks: payment.remarks || "",
        }
      : {
          paymentDate: today(),
          amount: "",
          paymentMode: "Cash",
          referenceNo: "",
          remarks: "",
        }
  );
  const [error, setError] = useState("");

  const change = (event) =>
    setData((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));

  const save = () => {
    const amount = Number(data.amount);

    if (!data.paymentDate) return setError("Payment date is required.");
    if (!amount || amount <= 0)
      return setError("Enter a valid payment amount.");
    if (amount > maxAmount)
      return setError(
        `Amount cannot be more than ${rupee(maxAmount)} (pending amount).`
      );

    onSave({ ...data, amount });
    onClose();
  };

  // portal => modal is outside the <form>, so Enter key never submits the purchase
  return createPortal(
    <div className="pay-overlay" onClick={onClose}>
      <div className="pay-modal" onClick={(event) => event.stopPropagation()}>
        <div className="pay-modal-head">
          <div>
            <h3>{isEditing ? "Edit Payment" : "Add Payment"}</h3>
            <p>
              {isEditing
                ? "Update the payment details for this order."
                : "Record the payment received for this order."}
            </p>
          </div>

          <button type="button" className="pay-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="pay-modal-body">
          <div className="pay-grid">
            <Field label="Payment Date & Time" required>
              <input
                type="datetime-local"
                name="paymentDate"
                value={data.paymentDate}
                onChange={change}
              />
            </Field>

            <Field label="Payment Amount (₹)" required>
              <input
                type="number"
                name="amount"
                value={data.amount}
                onChange={change}
                placeholder="Enter payment amount"
                min="0"
                step="any"
                autoFocus
              />
            </Field>

            <Field label="Payment Mode" required>
              <select
                name="paymentMode"
                value={data.paymentMode}
                onChange={change}
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Reference Number">
              <input
                type="text"
                name="referenceNo"
                value={data.referenceNo}
                onChange={change}
                placeholder="UPI / bank / cheque reference"
              />
            </Field>
          </div>

          <Field label="Remarks">
            <textarea
              name="remarks"
              value={data.remarks}
              onChange={change}
              placeholder="Enter payment remarks"
              rows={3}
            />
          </Field>

          {error && <div className="pay-error">{error}</div>}
        </div>

        <div className="pay-modal-foot">
          <button
            type="button"
            className="purchase-reset-btn"
            onClick={onClose}
          >
            Cancel
          </button>

          <button type="button" className="purchase-save-btn" onClick={save}>
            <Save size={16} />
            {isEditing ? "Update Payment" : "Save Payment"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function PaymentDetails({
  totalAmount,
  paymentHistory,
  paidAmount,
  pendingAmount,
  paymentStatus,
  onAdd,
  onUpdate,
  onRemove,
}) {
  const [open, setOpen] = useState(false); // add popup
  const [editing, setEditing] = useState(null); // payment being edited

  const closeModal = () => {
    setOpen(false);
    setEditing(null);
  };

  const statusClass =
    paymentStatus === "Paid"
      ? "paid"
      : paymentStatus === "Partially Paid"
      ? "partial"
      : "none";

  return (
    <section className="purchase-section">
      <div className="purchase-section-head">
        <CreditCard size={18} />
        Payment Details
      </div>

      <div className="purchase-section-body">
        <div className="pay-total-row">
          <div>
            <small>Total Amount</small>
            <strong>{rupee(totalAmount)}</strong>
          </div>

          <button
            type="button"
            className="pay-add-btn"
            onClick={() => setOpen(true)}
            disabled={totalAmount <= 0 || pendingAmount <= 0}
            title={totalAmount <= 0 ? "Enter the purchase amount first" : ""}
          >
            <Plus size={16} />
            Add Payment
          </button>
        </div>

        <div className="pay-history">
          <div className="pay-history-head">Payment History</div>

          {paymentHistory.length === 0 ? (
            <div className="pay-empty">
              No payment received yet. Click <b>Add Payment</b> to record the
              first payment.
            </div>
          ) : (
            <div
              className="purchase-table-wrap"
              style={{ border: 0, borderRadius: 0 }}
            >
              <table className="purchase-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Mode</th>
                    <th>Reference</th>
                    <th className="pay-action-col">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {paymentHistory.map((payment, index) => (
                    <tr key={payment.id}>
                      <td>{index + 1}</td>
                      <td>{formatDateTime(payment.paymentDate)}</td>
                      <td>{rupee(payment.amount)}</td>
                      <td>{payment.paymentMode}</td>
                      <td>{payment.referenceNo || "-"}</td>
                      <td className="pay-action-col">
                        <div className="pay-actions">
                          {/* EDIT: always */}
                          <button
                            type="button"
                            className="pay-action-btn edit"
                            onClick={() => setEditing(payment)}
                            title="Edit payment"
                            aria-label="Edit payment"
                          >
                            <Pencil size={15} />
                          </button>

                          {/* DELETE: only before it is saved to the database */}
                          {!payment.saved && (
                            <button
                              type="button"
                              className="pay-action-btn delete"
                              onClick={() => onRemove(payment.id)}
                              title="Delete payment"
                              aria-label="Delete payment"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="pay-summary">
          <div className="pay-box">
            <small>Already Paid</small>
            <strong>{rupee(paidAmount)}</strong>
          </div>

          <div className="pay-box pending">
            <small>Pending Amount</small>
            <strong>{rupee(pendingAmount)}</strong>
          </div>

          <div className={`pay-box status ${statusClass}`}>
            <small>Payment Status</small>
            <strong>
              {paymentStatus === "Unpaid" ? "Not Received" : paymentStatus}
            </strong>
          </div>
        </div>
      </div>

      {(open || editing) && (
        <PaymentModal
          key={editing ? editing.id : "new"}
          payment={editing}
          maxAmount={
            editing
              ? pendingAmount + Number(editing.amount || 0)
              : pendingAmount
          }
          onClose={closeModal}
          onSave={(data) =>
            editing ? onUpdate(editing.id, data) : onAdd(data)
          }
        />
      )}
    </section>
  );
}

/* =========================================================
   PIECE CFT / CUBIC METER CALCULATIONS
========================================================= */

const CFT_TO_CUBIC_METER = 0.0283168;

const getPieceCft = (piece) => {
  const width = Number(piece?.width) || 0;
  const height = Number(piece?.height) || 0;
  const inch = Number(piece?.inch) || 0;
  const count = Number(piece?.count) || 0;

  return (width * height * inch * count) / 1728;
};

const getPieceCubicMeter = (piece) =>
  getPieceCft(piece) * CFT_TO_CUBIC_METER;

const getPiecesTotals = (pieceList = []) =>
  pieceList.reduce(
    (totals, piece) => {
      const cft = getPieceCft(piece);
      return {
        cft: totals.cft + cft,
        cubicMeter: totals.cubicMeter + cft * CFT_TO_CUBIC_METER,
      };
    },
    { cft: 0, cubicMeter: 0 }
  );

/* =========================================================
   TAX + AMOUNT BREAKUP
   Backend fields are unchanged:
     amount    = product + transport + loading/unloading
     taxAmount = all three tax amounts
     remarks   = stock details + amount breakup + additional remarks
   On edit, the breakup is read back from remarks.
========================================================= */

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const calcTax = (amount, percent) =>
  round2(((Number(amount) || 0) * (Number(percent) || 0)) / 100);

const getCharge = (amount, percent) => {
  const base = round2(amount);
  const tax = calcTax(base, percent);
  return { amount: base, percent: Number(percent) || 0, tax, total: round2(base + tax) };
};

const sumCharges = (charges) => ({
  amount: round2(charges.reduce((sum, charge) => sum + charge.amount, 0)),
  tax: round2(charges.reduce((sum, charge) => sum + charge.tax, 0)),
  total: round2(charges.reduce((sum, charge) => sum + charge.total, 0)),
});

const chargeLine = (label, charge) =>
  `${label}: Amount ₹${charge.amount.toFixed(2)} | Tax ${charge.percent}% ₹${charge.tax.toFixed(2)} | Total ₹${charge.total.toFixed(2)}`;

const readChargeLine = (remarks, label) => {
  const breakup = remarks.split("Additional Remarks:")[0];
  const match = breakup.match(
    new RegExp(`^${label}: Amount ₹([\\d.]+) \\| Tax ([\\d.]+)%`, "m")
  );
  return match ? { amount: Number(match[1]), percent: Number(match[2]) } : null;
};

const asInput = (value) => (value ? String(value) : "");

/* =========================================================
   AMOUNT BLOCK (one heading + 4 fields)
========================================================= */

const AMOUNT_HEADING_STYLE = { margin: "0 0 12px", fontSize: 15 };

function ChargeBlock({
  title,
  amountLabel,
  taxLabel,
  totalLabel,
  amount,
  percent,
  charge,
  onAmountChange,
  onPercentChange,
}) {
  const autoAmount = !onAmountChange;

  return (
    <div style={{ marginBottom: 20 }}>
      <h3 style={AMOUNT_HEADING_STYLE}>{title}</h3>

      <div className="purchase-grid purchase-grid-2">
        <Field label={amountLabel} required={autoAmount}>
          <input
            type="number"
            value={amount}
            onChange={(event) => onAmountChange?.(event.target.value)}
            readOnly={autoAmount}
            className={autoAmount ? "readonly" : ""}
            placeholder={autoAmount ? "Auto calculated from stock rows" : "Enter amount"}
            min="0"
            step="any"
          />
        </Field>

        <Field label="Tax Percentage (%)">
          <input
            type="number"
            value={percent}
            onChange={(event) => onPercentChange(event.target.value)}
            placeholder="e.g. 18"
            min="0"
            step="any"
          />
        </Field>

        <Field label={taxLabel}>
          <input
            type="number"
            value={charge.tax ? charge.tax.toFixed(2) : ""}
            placeholder="Auto calculated"
            className="readonly"
            readOnly
            tabIndex={-1}
          />
        </Field>

        <Field label={totalLabel}>
          <input
            type="number"
            value={charge.total ? charge.total.toFixed(2) : ""}
            placeholder="Auto calculated"
            className="readonly"
            readOnly
            tabIndex={-1}
          />
        </Field>
      </div>
    </div>
  );
}

/* =========================================================
   SUPPLIER API
   GET /api/suppliers      => all suppliers
   GET /api/suppliers/:id  => one supplier
========================================================= */

const getSupplierName = (supplier) =>
  supplier?.name || supplier?.supplierName || "";

/* =========================================================
   PAGE
========================================================= */

function NewPurchase() {
  const navigate = useNavigate();
  const { id } = useParams(); // present only on /master/purchase/edit/:id

  const {
    locations,
    itemCategories,
    itemOptions,
    pieceSizes,
    form,
    purchaseData,
    pieces,
    paymentHistory,
    loading,
    saving,
    refreshKey,
    toast,
    totalAmount,
    paidAmount,
    pendingAmount,
    paymentStatus,
    isEdit,
    isItem,
    isNewItem,
    showQuantity,
    closeToast,
    handleChange,
    handleTypeChange,
    handleCategoryChange,
    handleItemChange,
    restoreStockDraft,
    handlePieceSizeChange,
    handlePieceChange,
    addPiece,
    removePiece,
    addPayment,
    updatePayment,
    removePayment,
    handleReset,
    handleSubmit,
  } = usePurchaseForm(id);

  // Each tab keeps its own unsaved editor values until the user adds them to the list.
  const [stockTab, setStockTab] = useState("item");
  const [itemMode, setItemMode] = useState("newitem");
  const [draftStockRows, setDraftStockRows] = useState([]);
  const [stockRowsReady, setStockRowsReady] = useState(!id);
  const hydratedPurchaseRef = useRef("");
  const [editingStockRowId, setEditingStockRowId] = useState(null);
  const [stockRate, setStockRate] = useState("");
  const [manualRemarks, setManualRemarks] = useState("");
  const stockDraftsRef = useRef({});

  // Tax / transport / loading inputs
  const [taxPercent, setTaxPercent] = useState("");
  const [transportAmount, setTransportAmount] = useState("");
  const [transportPercent, setTransportPercent] = useState("");
  const [loadingAmount, setLoadingAmount] = useState("");
  const [loadingPercent, setLoadingPercent] = useState("");

  const normalizeCategoryName = (value) =>
    String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  const getEditorKey = (type, mode = itemMode) =>
    type === "item" ? `item_${mode}` : type;

  const getCategoryId = (mode) =>
    itemCategories.find(
      (entry) => normalizeCategoryName(entry.name) === mode
    )?._id || "";

  const saveCurrentStockDraft = () => {
    const key = getEditorKey(stockTab, itemMode);
    stockDraftsRef.current[key] = {
      type: stockTab,
      category: stockTab === "item" ? (form.category || getCategoryId(itemMode)) : "",
      referenceId: form.referenceId,
      quantity: form.quantity,
      unit: form.unit,
      rate: stockRate,
      cft: form.cft,
      cubicMeter: form.cubicMeter,
      pieces: pieces.map((piece) => ({ ...piece })),
    };
  };

  const setPurchaseType = (type) => {
    saveCurrentStockDraft();
    const nextMode = type === "item" ? itemMode : "useditem";
    const key = getEditorKey(type, nextMode);
    const saved = stockDraftsRef.current[key];
    setStockTab(type);
    setStockRate(saved?.rate ?? "");
    restoreStockDraft(saved || {
      type,
      category: type === "item" ? getCategoryId(nextMode) : "",
      referenceId: "",
      quantity: "",
      unit: "kg",
      cft: "",
      cubicMeter: "",
      pieces: [],
    });
  };

  const setItemCategory = (mode) => {
    saveCurrentStockDraft();
    const key = getEditorKey("item", mode);
    const saved = stockDraftsRef.current[key];
    setItemMode(mode);
    setStockTab("item");
    setStockRate(saved?.rate ?? "");
    restoreStockDraft(saved || {
      type: "item",
      category: getCategoryId(mode),
      referenceId: "",
      quantity: "",
      unit: "kg",
      cft: "",
      cubicMeter: "",
      pieces: [],
    });
  };

  useEffect(() => {
    setStockTab(form.type || "item");
    const selected = itemCategories.find(
      (entry) => String(entry._id) === String(form.category)
    );
    if (selected) {
      const key = normalizeCategoryName(selected.name);
      if (key === "newitem" || key === "useditem") setItemMode(key);
    }
  }, [form.type, form.category, itemCategories]);

  // Load all saved stock rows when opening an existing purchase.
  // purchaseData is supplied by usePurchaseForm after GET /purchases/:id.
  useEffect(() => {
    if (!isEdit || !purchaseData?._id) return;
    if (hydratedPurchaseRef.current === String(purchaseData._id)) return;

    const getId = (value) =>
      value && typeof value === "object" ? value._id || value.id || "" : value || "";

    const getName = (value) =>
      value && typeof value === "object" ? value.name || value.itemName || "" : "";

    const savedRemarks = String(purchaseData.remarks || "");
    const savedProduct = readChargeLine(savedRemarks, "Product");
    const savedTransport = readChargeLine(savedRemarks, "Transport");
    const savedLoading = readChargeLine(savedRemarks, "Loading/Unloading");

    const sourceRows = Array.isArray(purchaseData.stockItems) && purchaseData.stockItems.length
      ? purchaseData.stockItems
      : [{
          type: purchaseData.type,
          category: purchaseData.category,
          referenceId: purchaseData.referenceId,
          quantity: purchaseData.quantity,
          unit: purchaseData.unit,
          amount: savedProduct ? savedProduct.amount : purchaseData.amount,
          cft: purchaseData.cft,
          cubicMeter: purchaseData.cubicMeter,
          pieces: purchaseData.pieces || [],
        }];

    const rows = sourceRows.map((stock, index) => {
      const categoryName = getName(stock.category) ||
        itemCategories.find((entry) => String(entry._id) === String(getId(stock.category)))?.name || "";
      const categoryKey = normalizeCategoryName(categoryName);
      const category = stock.type === "item"
        ? categoryKey === "newitem" ? "New Item"
          : categoryKey === "useditem" ? "Used Item"
          : categoryName || "-"
        : "-";

      const rowPieces = (stock.pieces || []).map((piece, pieceIndex) => ({
        id: String(piece._id || `${purchaseData._id}-${index}-piece-${pieceIndex}`),
        pieceSizeId: getId(piece.pieceSizeId),
        width: piece.width ?? "",
        height: piece.height ?? "",
        inch: piece.inch ?? "",
        count: piece.count ?? "",
      }));

      const quantity = Number(stock.quantity ?? 0);
      const amount = Number(stock.amount ?? 0);
      const rate = Number(stock.rate ?? (quantity > 0 ? amount / quantity : 0));
      const sizeLabels = [...new Set(rowPieces
        .filter((piece) => Number(piece.count || 0) > 0)
        .map((piece) => `${Number(piece.width || 0)} × ${Number(piece.height || 0)} × ${Number(piece.inch || 0)}`))];

      const totals = getPiecesTotals(rowPieces);
      const referenceName = getName(stock.referenceId) || "Selected item";

      return {
        id: String(stock._id || `${purchaseData._id}-stock-${index}`),
        type: stock.type || "item",
        category,
        categoryId: getId(stock.category),
        referenceId: getId(stock.referenceId),
        name: referenceName,
        sizeLabel: sizeLabels.join(", "),
        quantity: quantity || (rowPieces.length
          ? rowPieces.reduce((sum, piece) => sum + Number(piece.count || 0), 0)
          : 0),
        unit: stock.unit || (category === "New Item" ? "pcs" : "kg"),
        rate,
        amount: amount || quantity * rate,
        cft: Number(stock.cft ?? totals.cft),
        cubicMeter: Number(stock.cubicMeter ?? totals.cubicMeter),
        pieces: rowPieces,
      };
    });

    setDraftStockRows(rows);
    stockDraftsRef.current = {};
    setEditingStockRowId(null);
    setStockRate("");

    // Old purchases have no breakup in remarks: derive product tax % from saved values.
    const oldPercent = Number(purchaseData.amount) > 0
      ? round2((Number(purchaseData.taxAmount || 0) / Number(purchaseData.amount)) * 100)
      : 0;
    setTaxPercent(asInput(savedProduct ? savedProduct.percent : oldPercent));
    setTransportAmount(asInput(savedTransport?.amount));
    setTransportPercent(asInput(savedTransport?.percent));
    setLoadingAmount(asInput(savedLoading?.amount));
    setLoadingPercent(asInput(savedLoading?.percent));

    const additionalMatch = savedRemarks.match(/Additional Remarks:\s*([\s\S]*)$/i);
    setManualRemarks(additionalMatch ? additionalMatch[1].trim() : "");

    if (rows[0]) {
      setStockTab(rows[0].type || "item");
      setItemMode(rows[0].category === "Used Item" ? "useditem" : "newitem");
    }

    hydratedPurchaseRef.current = String(purchaseData._id);
    setStockRowsReady(true);
  }, [isEdit, purchaseData, itemCategories]);

  const selectedStockItem = itemOptions.find(
    (entry) => String(entry._id) === String(form.referenceId)
  );

  const addStockRow = () => {
    if (!form.referenceId) {
      window.alert("Please select an item.");
      return;
    }

    // Use the currently visible tabs as the source of truth for this editor.
    // The hook-derived isItem/isNewItem values can briefly be stale after tab switches.
    const newItemRow = stockTab === "item" && itemMode === "newitem";
    const activeCategory = stockTab === "item"
      ? (itemMode === "newitem" ? "New Item" : "Used Item")
      : "-";

    // Validate New Item piece counts before checking duplicate dimensions.
    if (newItemRow && !pieces.some((piece) => Number(piece.count || 0) > 0)) {
      window.alert("Please add at least one piece count.");
      return;
    }

    if (!newItemRow && Number(form.quantity || 0) <= 0) {
      window.alert("Please enter a quantity greater than 0.");
      return;
    }

    if (stockRate === "" || !Number.isFinite(Number(stockRate)) || Number(stockRate) < 0) {
      window.alert("Please enter a valid rate.");
      return;
    }

    // A New Item can be selected again for a different dimension.
    // Only the same item + same Width × Height × Inch combination is a duplicate.
    const getNewItemSizeKeys = (rowPieces = []) =>
      rowPieces
        .filter((piece) => Number(piece.count || 0) > 0)
        .map((piece) => [
          Number(piece.width || 0),
          Number(piece.height || 0),
          Number(piece.inch || 0),
        ].join("x"));

    const currentSizeKeys = newItemRow ? getNewItemSizeKeys(pieces) : [];

    const duplicateStockItem = draftStockRows.some((entry) => {
      if (
        entry.type !== stockTab ||
        entry.category !== activeCategory ||
        String(entry.referenceId) !== String(form.referenceId) ||
        entry.id === editingStockRowId
      ) {
        return false;
      }

      if (newItemRow) {
        const existingSizeKeys = getNewItemSizeKeys(entry.pieces);
        return currentSizeKeys.some((sizeKey) => existingSizeKeys.includes(sizeKey));
      }

      // Used Item, Nail and Consumable retain same-item duplicate protection.
      return true;
    });

    if (duplicateStockItem) {
      const duplicateMessage = newItemRow
        ? `${selectedStockItem?.name || "This item"} with this Width × Height × Inch is already added.`
        : `${selectedStockItem?.name || "This item"} is already added.`;
      window.alert(duplicateMessage);
      return;
    }

    const row = {
      id: editingStockRowId || `${Date.now()}-${Math.random()}`,
      type: stockTab,
      category: activeCategory,
      categoryId: stockTab === "item" ? form.category : "",
      referenceId: form.referenceId,
      name: selectedStockItem?.name || "Selected item",
      sizeLabel: newItemRow
        ? [...new Set(
            pieces
              .filter((piece) => Number(piece.count || 0) > 0)
              .map((piece) => `${Number(piece.width || 0)} × ${Number(piece.height || 0)} × ${Number(piece.inch || 0)}`)
          )].join(", ")
        : "",
      quantity: newItemRow
        ? pieces.reduce((sum, piece) => sum + Number(piece.count || 0), 0)
        : Number(form.quantity || 0),
      unit: newItemRow ? "pcs" : form.unit,
      rate: Number(stockRate || 0),
      amount: (newItemRow
        ? pieces.reduce((sum, piece) => sum + Number(piece.count || 0), 0)
        : Number(form.quantity || 0)) * Number(stockRate || 0),
      cft: newItemRow ? pieceTotals.cft : 0,
      cubicMeter: newItemRow ? pieceTotals.cubicMeter : 0,
      pieces: newItemRow ? pieces.map((piece) => ({ ...piece })) : [],
    };

    setDraftStockRows((current) =>
      editingStockRowId
        ? current.map((entry) => entry.id === editingStockRowId ? row : entry)
        : [...current, row]
    );
    setEditingStockRowId(null);
    const activeKey = getEditorKey(stockTab, itemMode);
    stockDraftsRef.current[activeKey] = {
      type: stockTab,
      category: stockTab === "item" ? getCategoryId(itemMode) : "",
      referenceId: "",
      quantity: "",
      unit: "kg",
      rate: "",
      cft: "",
      cubicMeter: "",
      pieces: [],
    };
    setStockRate("");
    restoreStockDraft(stockDraftsRef.current[activeKey]);
  };

  const editStockRow = (row) => {
    saveCurrentStockDraft();
    const mode = row.type === "item"
      ? (row.category === "New Item" ? "newitem" : "useditem")
      : itemMode;
    setStockTab(row.type);
    setItemMode(mode);
    setEditingStockRowId(row.id);
    setStockRate(String(row.rate ?? ""));
    restoreStockDraft({
      type: row.type,
      category: row.type === "item" ? getCategoryId(mode) : "",
      referenceId: row.referenceId,
      quantity: row.quantity,
      unit: row.unit || "kg",
      cft: row.cft || "",
      cubicMeter: row.cubicMeter || "",
      pieces: row.pieces || [],
    });
  };

  const removeStockRow = (rowId) => {
    setDraftStockRows((current) => current.filter((entry) => entry.id !== rowId));
    if (editingStockRowId === rowId) setEditingStockRowId(null);
  };

  /* ---------- PRODUCT + TRANSPORT + LOADING => OVERALL ---------- */

  const stockRowsTotal = draftStockRows.reduce(
    (sum, row) => sum + Number(row.amount || 0),
    0
  );

  const product = getCharge(stockRowsTotal, taxPercent);
  const transport = getCharge(transportAmount, transportPercent);
  const loadingCharge = getCharge(loadingAmount, loadingPercent);
  const overall = sumCharges([product, transport, loadingCharge]);

  const buildStockRemarks = (rows) => {
    if (!rows.length) return "";
    return rows.map((row, index) => {
      const typeLabel =
        row.type === "item"
          ? row.category === "New Item" ? "New Item" : "Used Item"
          : row.type === "nail" ? "Nail" : "Consumable";
      const size =
        row.category === "New Item" && row.sizeLabel
          ? ` (${row.sizeLabel})`
          : "";
      const rateUnit =
        row.category === "New Item" || row.unit === "pcs"
          ? "piece"
          : row.unit || "unit";

      return `${index + 1}. ${typeLabel} ${row.name}${size} rate of ${rateUnit} ₹${Number(row.rate || 0).toFixed(2)}`;
    }).join("\n");
  };

  const buildAmountRemarks = () => {
    if (!overall.total) return "";
    return [
      chargeLine("Product", product),
      chargeLine("Transport", transport),
      chargeLine("Loading/Unloading", loadingCharge),
      `Overall: Amount ₹${overall.amount.toFixed(2)} | Tax ₹${overall.tax.toFixed(2)} | Full Amount ₹${overall.total.toFixed(2)}`,
    ].join("\n");
  };

  // Send the overall values through the existing backend fields.
  useEffect(() => {
    if (!stockRowsReady) return;

    handleChange({ target: { name: "amount", value: overall.amount.toFixed(2) } });
    handleChange({
      target: { name: "taxAmount", value: overall.tax ? overall.tax.toFixed(2) : "" },
    });

    const generatedRemarks = buildStockRemarks(draftStockRows);
    const amountRemarks = buildAmountRemarks();
    const combinedRemarks = [
      generatedRemarks ? `Stock Details:\n${generatedRemarks}` : "",
      amountRemarks ? `Amount Breakup:\n${amountRemarks}` : "",
      manualRemarks.trim() ? `Additional Remarks:\n${manualRemarks.trim()}` : "",
    ].filter(Boolean).join("\n\n");
    handleChange({ target: { name: "remarks", value: combinedRemarks } });
  }, [
    draftStockRows,
    taxPercent,
    transportAmount,
    transportPercent,
    loadingAmount,
    loadingPercent,
    manualRemarks,
    stockRowsReady,
  ]);

  const onReset = () => {
    setTaxPercent("");
    setTransportAmount("");
    setTransportPercent("");
    setLoadingAmount("");
    setLoadingPercent("");
    stockDraftsRef.current = {};
    setDraftStockRows([]);
    setStockRowsReady(true);
    hydratedPurchaseRef.current = "";
    setEditingStockRowId(null);
    setStockRate("");
    setManualRemarks("");
    setStockTab("item");
    setItemMode("newitem");
    handleReset();
  };

  /* ---------- SUPPLIER (list => select => phone + address) ---------- */

  const [suppliers, setSuppliers] = useState([]);
  const [supplierId, setSupplierId] = useState("");
  const [supplierError, setSupplierError] = useState("");
  const latestSupplierRef = useRef("");

  useEffect(() => {
    api
      .get("/suppliers")
      .then(({ data: result }) => {
        const list = [
          result,
          result?.data,
          result?.suppliers,
          result?.data?.suppliers,
          result?.data?.data,
        ].find(Array.isArray);
        if (!list) {
          console.error("Supplier list response:", result);
          throw new Error("Unexpected response format");
        }
        setSuppliers(list);
      })
      .catch((error) => {
        console.error("Supplier list error:", error);
        const url = `${error.config?.baseURL || ""}${error.config?.url || ""}`;
        setSupplierError(
          `Unable to load suppliers. ${error.response?.status || ""} ${
            error.response?.data?.message || error.message
          } ${url}`
        );
      });
  }, []);

  // Also selects the saved supplier in edit mode (matched by name).
  const selectedSupplier =
    suppliers.find(
      (entry) =>
        String(entry._id) === supplierId &&
        getSupplierName(entry) === form.supplierName
    ) || suppliers.find((entry) => getSupplierName(entry) === form.supplierName);

  const setSupplierField = (name, value) =>
    handleChange({ target: { name, value } });

  const onSupplierChange = async (event) => {
    const nextId = event.target.value;
    const listed = suppliers.find((entry) => String(entry._id) === nextId);

    latestSupplierRef.current = nextId;
    setSupplierId(nextId);
    setSupplierError("");
    setSupplierField("supplierName", getSupplierName(listed));
    setSupplierField("supplierPhone", "");
    setSupplierField("supplierAddress", "");
    if (!listed) return;

    try {
      const { data: result } = await api.get(`/suppliers/${nextId}`);
      if (latestSupplierRef.current !== nextId) return; // another one was picked
      const supplier = result.data || result.supplier || result;
      setSupplierField(
        "supplierPhone",
        supplier.phone || supplier.phoneNumber || supplier.mobile || ""
      );
      setSupplierField("supplierAddress", supplier.address || "");
    } catch {
      if (latestSupplierRef.current === nextId) {
        setSupplierError("Unable to load supplier details.");
      }
    }
  };

  /* ---------- REFRESH PAGE AFTER SAVE ---------- */

  useEffect(() => {
    if (!toast.show || toast.type !== "success") return;

    // Small delay so the success message can be seen.
    const timer = setTimeout(() => window.location.reload(), 1500);
    return () => clearTimeout(timer);
  }, [toast.show, toast.type]);

  /* ---------- PIECE TOTALS ---------- */

  // Synchronize calculated piece totals with the purchase form payload.
  const syncPieceTotals = (nextPieces) => {
    const totals = getPiecesTotals(nextPieces);
    handleChange({
      target: { name: "cft", value: totals.cft.toFixed(4) },
    });
    handleChange({
      target: { name: "cubicMeter", value: totals.cubicMeter.toFixed(6) },
    });
  };

  const onPieceSizeChange = (pieceId, pieceSizeId) => {
    const selectedSize = pieceSizes.find(
      (item) => String(item._id) === String(pieceSizeId)
    );
    const nextPieces = pieces.map((piece) =>
      piece.id === pieceId
        ? {
            ...piece,
            pieceSizeId,
            width: selectedSize ? Number(selectedSize.width) : "",
            height: selectedSize ? Number(selectedSize.height) : "",
            inch: selectedSize ? Number(selectedSize.inch) : "",
          }
        : piece
    );
    handlePieceSizeChange(pieceId, pieceSizeId);
    syncPieceTotals(nextPieces);
  };

  const onPieceCountChange = (pieceId, value) => {
    const nextPieces = pieces.map((piece) =>
      piece.id === pieceId ? { ...piece, count: value } : piece
    );
    handlePieceChange(pieceId, "count", value);
    syncPieceTotals(nextPieces);
  };

  const onAddPiece = () => {
    addPiece();
    syncPieceTotals(pieces);
  };

  const onRemovePiece = (pieceId) => {
    const nextPieces = pieces.filter((piece) => piece.id !== pieceId);
    removePiece(pieceId);
    syncPieceTotals(nextPieces);
  };

  useEffect(() => {
    if (isNewItem) syncPieceTotals(pieces);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces, isNewItem]);

  const pieceTotals = getPiecesTotals(pieces);

  /* ---------- DOWNLOAD PDF / EXCEL ---------- */
  // Exports what is currently on the page (new or edit mode):
  // purchase info, supplier, stock rows, amount breakup, payments, remarks.

  const buildExportPurchase = () => {
    const amountRemarks = buildAmountRemarks();

    return {
      purchaseNo: form.purchaseNo,
      purchaseDate: form.purchaseDate,
      locationId: {
        name:
          locations.find(
            (entry) => String(entry._id) === String(form.locationId)
          )?.name || "",
      },
      supplierName: form.supplierName,
      supplierPhone: form.supplierPhone,
      supplierAddress: form.supplierAddress,
      stockItems: draftStockRows.map((row) => ({
        type: row.type,
        category:
          row.category && row.category !== "-"
            ? { name: row.category }
            : undefined,
        referenceId: { name: row.name },
        quantity: row.quantity,
        unit: row.unit,
        rate: row.rate,
        amount: row.amount,
        cft: row.cft,
        cubicMeter: row.cubicMeter,
        pieces: (row.pieces || []).map((piece) => ({
          width: piece.width,
          height: piece.height,
          inch: piece.inch,
          count: piece.count,
        })),
      })),
      amount: overall.amount,
      taxAmount: overall.tax,
      remarks: [
        amountRemarks ? `Amount Breakup:\n${amountRemarks}` : "",
        manualRemarks.trim() ? `Additional Remarks:\n${manualRemarks.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      paymentHistory,
    };
  };

  const canDownload = draftStockRows.length > 0;

  const onDownloadPdf = () => {
    if (!canDownload) {
      window.alert("Add at least one stock item before downloading.");
      return;
    }

    try {
      downloadPurchasePdf(buildExportPurchase());
    } catch (error) {
      console.error("Purchase PDF error:", error);
      window.alert("Failed to generate the PDF.");
    }
  };

  const onDownloadExcel = () => {
    if (!canDownload) {
      window.alert("Add at least one stock item before downloading.");
      return;
    }

    try {
      downloadPurchaseExcel(buildExportPurchase());
    } catch (error) {
      console.error("Purchase Excel error:", error);
      window.alert("Failed to generate the Excel file.");
    }
  };

  return (
    <div className="purchase-layout">
      {/* TOAST */}
      {toast.show && (
        <div className={`purchase-toast purchase-toast-${toast.type}`}>
          <div className="purchase-toast-icon">
            {toast.type === "success" ? (
              <CheckCircle size={21} />
            ) : (
              <AlertCircle size={21} />
            )}
          </div>

          <div className="purchase-toast-content">
            <strong>{toast.title}</strong>
            <span>{toast.message}</span>
          </div>

          <button
            type="button"
            className="purchase-toast-close"
            onClick={closeToast}
            aria-label="Close notification"
          >
            <X size={17} />
          </button>
        </div>
      )}

      <Sidebar />

      <div className="purchase-main">
        <Header />

        <main className="purchase-content">
          {/* PAGE TITLE */}
          <div className="purchase-page-header">
            <div className="purchase-title">
              <ShoppingCart size={34} />
              <h1>{isEdit ? "Edit Purchase" : "New Purchase"}</h1>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="purchase-back-btn"
                onClick={onDownloadPdf}
                disabled={!canDownload}
                title={canDownload ? "Download PDF" : "Add a stock item first"}
              >
                <Download size={17} />
                Download PDF
              </button>

              <button
                type="button"
                className="purchase-back-btn"
                onClick={onDownloadExcel}
                disabled={!canDownload}
                title={canDownload ? "Download Excel" : "Add a stock item first"}
              >
                <FileSpreadsheet size={17} />
                Download Excel
              </button>

              <button
                type="button"
                className="purchase-back-btn"
                onClick={() => navigate(-1)}
              >
                <ArrowLeft size={17} />
                Back
              </button>
            </div>
          </div>

          <form
            onSubmit={(event) => handleSubmit(event, draftStockRows)}
            className="purchase-form"
          >
            {/* 1. PURCHASE DETAILS */}
            <SectionCard number={1} title="Purchase Details">
              <div className="purchase-grid purchase-grid-3">
                <Field label="Purchase No" required>
                  <input
                    type="text"
                    name="purchaseNo"
                    value={form.purchaseNo}
                    onChange={handleChange}
                    placeholder="Enter purchase no"
                    required
                  />
                </Field>

                <Field label="Purchase Date" required>
                  <input
                    type="date"
                    name="purchaseDate"
                    value={form.purchaseDate}
                    onChange={handleChange}
                    required
                  />
                </Field>

                <Field label="Location" required>
                  <select
                    name="locationId"
                    value={form.locationId}
                    onChange={handleChange}
                    required
                  >
                    <option value="">Select Location</option>
                    {locations.map((location) => (
                      <option key={location._id} value={location._id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </SectionCard>

            {/* 2. STOCK DETAILS */}
            <SectionCard number={2} title="Stock Details">
              <div className="stock-editor">
                <div className="stock-tabs" role="tablist" aria-label="Stock type">
                  {[
                    { value: "item", label: "Items" },
                    { value: "nail", label: "Nail" },
                    { value: "consumable", label: "Consumable" },
                  ].map((tab) => (
                    <button
                      key={tab.value}
                      type="button"
                      className={`stock-tab ${stockTab === tab.value ? "active" : ""}`}
                      onClick={() => setPurchaseType(tab.value)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {stockTab === "item" && (
                  <div className="stock-tabs stock-subtabs">
                    <button
                      type="button"
                      className={`stock-tab ${itemMode === "newitem" ? "active" : ""}`}
                      onClick={() => setItemCategory("newitem")}
                    >
                      New Item
                    </button>
                    <button
                      type="button"
                      className={`stock-tab ${itemMode === "useditem" ? "active" : ""}`}
                      onClick={() => setItemCategory("useditem")}
                    >
                      Used Item
                    </button>
                  </div>
                )}

                <div className="stock-input-grid">
                  <Field label={stockTab === "item" ? "Items" : stockTab === "nail" ? "Nail" : "Consumable"} required>
                    <select
                      name="referenceId"
                      value={form.referenceId}
                      onChange={handleItemChange}
                    >
                      <option value="">Select {stockTab === "item" ? "Item" : stockTab === "nail" ? "Nail" : "Consumable"}</option>
                      {itemOptions.map((item) => {
                        const alreadyAdded = stockTab === "item" && itemMode === "newitem"
                          ? false
                          : draftStockRows.some((row) =>
                              row.type === stockTab &&
                              row.category === (stockTab === "item" ? (itemMode === "newitem" ? "New Item" : "Used Item") : "-") &&
                              String(row.referenceId) === String(item._id) &&
                              row.id !== editingStockRowId
                            );
                        return (
                          <option key={item._id} value={item._id} disabled={alreadyAdded}>
                            {item.name}{alreadyAdded ? " (Already added)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </Field>

                  {stockTab === "item" && itemMode === "newitem" ? (
                    <>
                      <Field label="CFT">
                        <input type="number" value={pieceTotals.cft.toFixed(4)} readOnly className="readonly" />
                      </Field>
                      <Field label="Cubic Meter">
                        <input type="number" value={pieceTotals.cubicMeter.toFixed(6)} readOnly className="readonly" />
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field label="Quantity" required>
                        <input
                          type="number"
                          name="quantity"
                          value={form.quantity}
                          onChange={handleChange}
                          min="0"
                          step="any"
                          placeholder="Enter quantity"
                        />
                      </Field>
                      <Field label="Unit" required>
                        <select name="unit" value={form.unit} onChange={handleChange}>
                          <option value="kg">Kilogram (kg)</option>
                          <option value="pcs">Pieces (pcs)</option>
                          <option value="pkt">Packet (pkt)</option>
                          <option value="roll">Roll (roll)</option>
                        </select>
                      </Field>
                    </>
                  )}

                  <Field label="Rate (₹)" required>
                    <input
                      type="number"
                      value={stockRate}
                      onChange={(event) => setStockRate(event.target.value)}
                      min="0"
                      step="any"
                      placeholder="Enter rate"
                    />
                  </Field>
                </div>

                {stockTab === "item" && itemMode === "newitem" && (
                  <div className="purchase-pieces stock-piece-panel">
                    <div className="purchase-pieces-head">
                      <h3>Pieces Details</h3>
                      <button type="button" className="purchase-link-btn" onClick={onAddPiece}>
                        <Plus size={15} /> Add Piece
                      </button>
                    </div>

                    <div className="purchase-pieces-table stock-piece-table">
                      <div className="purchase-pieces-row purchase-pieces-labels stock-piece-row">
                        <span>Piece Size</span><span>Width</span><span>Height</span>
                        <span>Inch</span><span>Count</span><span>CFT</span><span>CBM</span><span />
                      </div>
                      {pieces.map((piece, pieceIndex) => (
                        <div className="purchase-pieces-row stock-piece-row" key={piece.id}>
                          <select value={piece.pieceSizeId} onChange={(event) => onPieceSizeChange(piece.id, event.target.value)}>
                            <option value="">Select Size</option>
                            {pieceSizes.map((size) => (
                              <option key={size._id} value={size._id}>{size.width} x {size.height} x {size.inch}</option>
                            ))}
                          </select>
                          <input type="number" value={piece.width} readOnly className="readonly" />
                          <input type="number" value={piece.height} readOnly className="readonly" />
                          <input type="number" value={piece.inch} readOnly className="readonly" />
                          <input type="number" value={piece.count} onChange={(event) => onPieceCountChange(piece.id, event.target.value)} min="0" step="1" />
                          <input type="number" value={getPieceCft(piece).toFixed(4)} readOnly className="readonly" />
                          <input type="number" value={getPieceCubicMeter(piece).toFixed(4)} readOnly className="readonly" />
                          <div className="stock-piece-actions">
                            {pieceIndex === pieces.length - 1 && (
                              <button
                                type="button"
                                className="purchase-icon-btn stock-piece-confirm"
                                onClick={addStockRow}
                                title="Add this stock item to the table"
                                aria-label="Add stock item to table"
                              >
                                <Check size={16} />
                              </button>
                            )}
                            <button type="button" className="purchase-icon-btn danger" onClick={() => onRemovePiece(piece.id)} aria-label="Remove piece">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(stockTab !== "item" || itemMode !== "newitem") && (
                  <div className="stock-add-row">
                    <button type="button" className="stock-add-item-btn" onClick={addStockRow}>
                      <Plus size={16} /> {editingStockRowId ? "Update Item" : "Add Item"}
                    </button>
                  </div>
                )}

                <div className="stock-list-wrap">
                  <table className="stock-list-table">
                    <thead>
                      <tr><th>S.No</th><th>Type</th><th>Category</th><th>Name</th><th>Qty</th><th>CFT</th><th>CBM</th><th>Rate (₹)</th><th>Amount (₹)</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {draftStockRows.length === 0 ? (
                        <tr><td colSpan="10" className="stock-empty">Added stock items will appear here.</td></tr>
                      ) : draftStockRows.map((row, index) => (
                        <tr key={row.id}>
                          <td>{index + 1}</td>
                          <td>{row.type === "item" ? "Items" : row.type === "nail" ? "Nail" : "Consumable"}</td>
                          <td>{row.category}</td>
                          <td>
                            {row.name}
                            {row.category === "New Item" && row.sizeLabel && (
                              <span className="stock-size-label"> ({row.sizeLabel})</span>
                            )}
                          </td>
                          <td>{row.quantity} {row.unit}</td>
                          <td>{row.type === "item" && row.category === "New Item" ? Number(row.cft).toFixed(4) : "-"}</td>
                          <td>{row.type === "item" && row.category === "New Item" ? Number(row.cubicMeter).toFixed(4) : "-"}</td>
                          <td>{Number(row.rate || 0).toFixed(2)}</td>
                          <td>{Number(row.amount || 0).toFixed(2)}</td>
                          <td className="stock-row-actions">
                            <button type="button" className="pay-action-btn edit" onClick={() => editStockRow(row)} aria-label="Edit stock item"><Pencil size={15} /></button>
                            <button type="button" className="pay-action-btn delete" onClick={() => removeStockRow(row.id)} aria-label="Delete stock item"><Trash2 size={15} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="stock-ui-note">Saved stock rows are loaded here when editing. Add, update, or remove rows before saving.</p>
              </div>
            </SectionCard>

            {/* Used Item / Nail / Consumable is handled by the tabs above. */}

            {/* 3. SUPPLIER DETAILS */}
            <SectionCard number={3} title="Supplier Details">
              <div className="purchase-grid purchase-grid-supplier">
                <Field label="Supplier Name" required>
                  <select
                    value={
                      selectedSupplier
                        ? String(selectedSupplier._id)
                        : form.supplierName
                        ? "saved"
                        : ""
                    }
                    onChange={onSupplierChange}
                  >
                    <option value="">Select Supplier</option>
                    {!selectedSupplier && form.supplierName && (
                      <option value="saved">{form.supplierName}</option>
                    )}
                    {suppliers.map((supplier) => (
                      <option key={supplier._id} value={supplier._id}>
                        {getSupplierName(supplier)}
                      </option>
                    ))}
                  </select>
                  {supplierError && <div className="pay-error">{supplierError}</div>}
                </Field>

                <Field label="Phone">
                  <input
                    type="text"
                    name="supplierPhone"
                    value={form.supplierPhone}
                    onChange={handleChange}
                    placeholder="Enter phone number"
                  />
                </Field>

                <Field label="Address">
                  <textarea
                    name="supplierAddress"
                    value={form.supplierAddress}
                    onChange={handleChange}
                    placeholder="Enter address"
                    rows={2}
                  />
                </Field>
              </div>
            </SectionCard>

            {/* 4 + 5 : AMOUNT / PAYMENT */}
            <div className="purchase-two-col">
              {/* 4. AMOUNT DETAILS */}
              <SectionCard number={4} title="Amount Details">
                <ChargeBlock
                  title="Product Amount Details"
                  amountLabel="Product Amount (₹)"
                  taxLabel="Product Tax Amount (₹)"
                  totalLabel="Overall Product Amount (₹)"
                  amount={product.amount.toFixed(2)}
                  percent={taxPercent}
                  charge={product}
                  onPercentChange={setTaxPercent}
                />

                <ChargeBlock
                  title="Transport Details"
                  amountLabel="Transport Amount (₹)"
                  taxLabel="Transport Tax Amount (₹)"
                  totalLabel="Overall Transport Amount (₹)"
                  amount={transportAmount}
                  percent={transportPercent}
                  charge={transport}
                  onAmountChange={setTransportAmount}
                  onPercentChange={setTransportPercent}
                />

                <ChargeBlock
                  title="Loading / Unloading"
                  amountLabel="Loading/Unloading Amount (₹)"
                  taxLabel="Loading/Unloading Tax Amount (₹)"
                  totalLabel="Overall Loading/Unloading Amount (₹)"
                  amount={loadingAmount}
                  percent={loadingPercent}
                  charge={loadingCharge}
                  onAmountChange={setLoadingAmount}
                  onPercentChange={setLoadingPercent}
                />

                <h3 style={AMOUNT_HEADING_STYLE}>Overall Amount Details</h3>
                <div className="purchase-grid purchase-grid-3">
                  <Field label="Total Amount (₹)">
                    <input type="number" value={overall.amount.toFixed(2)} className="readonly" readOnly tabIndex={-1} />
                  </Field>
                  <Field label="Total Tax Amount (₹)">
                    <input type="number" value={overall.tax.toFixed(2)} className="readonly" readOnly tabIndex={-1} />
                  </Field>
                  <Field label="Full Amount (₹)">
                    <input type="number" value={overall.total.toFixed(2)} className="readonly" readOnly tabIndex={-1} />
                  </Field>
                </div>
              </SectionCard>

              {/* 5. PAYMENT DETAILS */}
              <PaymentDetails
                totalAmount={totalAmount}
                paymentHistory={paymentHistory}
                paidAmount={paidAmount}
                pendingAmount={pendingAmount}
                paymentStatus={paymentStatus}
                onAdd={addPayment}
                onUpdate={updatePayment}
                onRemove={removePayment}
              />
            </div>

            {/* 6. REMARKS + ACTIONS */}
            <SectionCard number={6} title="Purchase Remarks">
              <div className="purchase-remarks-layout">
                <div className="purchase-remarks-fields">
                  <div className="purchase-remarks-stock-section">
                    <div className="purchase-remarks-heading">
                      <span className="purchase-remarks-heading-dot" />
                      <span>Auto Stock Details</span>
                      <span className="purchase-remarks-count">
                        {draftStockRows.length} {draftStockRows.length === 1 ? "Item" : "Items"}
                      </span>
                    </div>

                    {draftStockRows.length === 0 ? (
                      <div className="purchase-remarks-empty">
                        Added stock details will appear here automatically.
                      </div>
                    ) : (
                      <div className="purchase-remarks-stock-grid">
                        {draftStockRows.map((row, index) => {
                          const typeLabel =
                            row.type === "item"
                              ? row.category === "New Item" ? "New Item" : "Used Item"
                              : row.type === "nail" ? "Nail" : "Consumable";
                          const rateUnit =
                            row.category === "New Item" || row.unit === "pcs"
                              ? "piece"
                              : row.unit || "unit";

                          return (
                            <article className="purchase-remarks-stock-card" key={row.id}>
                              <div className="purchase-remarks-card-top">
                                <span className="purchase-remarks-index">{String(index + 1).padStart(2, "0")}</span>
                                <span className="purchase-remarks-type">{typeLabel}</span>
                              </div>

                              <h4 className="purchase-remarks-item-name">{row.name || "Selected item"}</h4>

                              {row.category === "New Item" && row.sizeLabel && (
                                <div className="purchase-remarks-size">
                                  Size: {row.sizeLabel}
                                </div>
                              )}

                              <div className="purchase-remarks-card-details">
                                <div>
                                  <span>Quantity</span>
                                  <strong>{row.quantity} {row.unit || ""}</strong>
                                </div>
                                <div>
                                  <span>Rate / {rateUnit}</span>
                                  <strong>{rupee(row.rate)}</strong>
                                </div>
                                <div className="purchase-remarks-line-total">
                                  <span>Amount</span>
                                  <strong>{rupee(row.amount)}</strong>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {overall.total > 0 && (
                    <div className="purchase-remarks-stock-section">
                      <div className="purchase-remarks-heading">
                        <span className="purchase-remarks-heading-dot" />
                        <span>Auto Amount Details</span>
                        <span className="purchase-remarks-count">
                          Full Amount {rupee(overall.total)}
                        </span>
                      </div>

                      <div className="purchase-remarks-stock-grid">
                        {[
                          { label: "Product", charge: product },
                          { label: "Transport", charge: transport },
                          { label: "Loading/Unloading", charge: loadingCharge },
                        ].map(({ label, charge }) => (
                          <article className="purchase-remarks-stock-card" key={label}>
                            <h4 className="purchase-remarks-item-name">{label}</h4>
                            <div className="purchase-remarks-card-details">
                              <div>
                                <span>Amount</span>
                                <strong>{rupee(charge.amount)}</strong>
                              </div>
                              <div>
                                <span>Tax ({charge.percent}%)</span>
                                <strong>{rupee(charge.tax)}</strong>
                              </div>
                              <div className="purchase-remarks-line-total">
                                <span>Total</span>
                                <strong>{rupee(charge.total)}</strong>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="purchase-remarks-additional">
                    <label className="stock-remarks-label" htmlFor="purchaseAdditionalRemarks">
                      Additional Remarks
                    </label>
                    <textarea
                      id="purchaseAdditionalRemarks"
                      value={manualRemarks}
                      onChange={(event) => setManualRemarks(event.target.value)}
                      placeholder="Enter additional purchase remarks"
                      rows={3}
                    />
                  </div>
                </div>

                <div className="purchase-actions">
                  <button
                    type="button"
                    className="purchase-reset-btn"
                    onClick={onReset}
                    disabled={saving}
                  >
                    <RotateCcw size={16} />
                    Reset
                  </button>

                  <button
                    type="submit"
                    className="purchase-save-btn"
                    disabled={saving || loading}
                  >
                    <Save size={16} />
                    {saving
                      ? "Saving..."
                      : isEdit
                      ? "Update Purchase"
                      : "Save Purchase"}
                  </button>
                </div>
              </div>
            </SectionCard>
          </form>

          {/* PURCHASE LIST (only on the new-purchase page) */}
          {!isEdit && <PurchaseList key={refreshKey} />}
        </main>
      </div>
    </div>
  );
}

export default NewPurchase;
