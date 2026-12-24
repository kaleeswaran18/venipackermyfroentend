import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight, RefreshCw, Package, Hammer, Droplets, Pencil,
  X, CheckCircle, AlertCircle, Save, Boxes, Download, FileSpreadsheet,
} from "lucide-react";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import api from "../../api/axios";
import { downloadTransferPdf, downloadTransferExcel } from "./stockTransferExport";
import "./StockTransfer.css";

const STOCK_TYPES = [
  { value: "item", label: "Items", icon: Package },
  { value: "nail", label: "Nails", icon: Hammer },
  { value: "consumable", label: "Consumables", icon: Droplets },
  { value: "finished_material", label: "Finished Materials", icon: Boxes },
];

const OFFICE_LOCATION_ID = "6b0d245a4aa84bd10eb2aabd";

const getTodayInputDate = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getDateInputValue = (value) => {
  if (!value) return getTodayInputDate();

  // Preserve the calendar date from ISO strings without timezone shifting.
  const datePart = String(value).match(/^\d{4}-\d{2}-\d{2}/);
  if (datePart) return datePart[0];

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return getTodayInputDate();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const EMPTY_FORM = {
  fromLocation: OFFICE_LOCATION_ID, toLocation: "", transferDate: getTodayInputDate(),
  itemType: "", category: "", finishedCategory: "", finishedValues: {}, stockId: "", quantity: "", unit: "", pieces: [], remarks: "",
};

const getArray = (response) => {
  // Supports both Axios responses and APIs/interceptors that return JSON directly.
  const candidates = [
    response,
    response?.data,
    response?.data?.data,
    response?.locations,
    response?.data?.locations,
  ];
  return candidates.find(Array.isArray) || [];
};

const getName = (value) =>
  typeof value === "string" ? value : value?.name || "—";

const getId = (value) =>
  typeof value === "string" ? value : value?._id || "";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      });
};

function StockTransfer() {
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [openingStock, setOpeningStock] = useState([]);
  const [finishedMaterialStock, setFinishedMaterialStock] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState(null);
  const [editForm, setEditForm] = useState({
    quantity: "", unit: "", pieces: [], transferDate: getTodayInputDate(),
    fromLocation: "", toLocation: "", remarks: "", isNewItem: false,
  });
  const [historyDateFilter, setHistoryDateFilter] = useState("");
  const [historyTypeFilter, setHistoryTypeFilter] = useState("all");
  const [historyLocationFilter, setHistoryLocationFilter] = useState("all");
  const [toast, setToast] = useState({ show: false, type: "", message: "" });
  const toastTimer = useRef(null);

  const closeToast = useCallback(() => {
    setToast({ show: false, type: "", message: "" });
  }, []);

  const showToast = useCallback((type, message) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ show: true, type, message });
    toastTimer.current = setTimeout(closeToast, 3500);
  }, [closeToast]);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const loadMasterData = useCallback(async () => {
    try {
      setLoading(true);
      const [locationRes, categoryRes, stockRes, finishedStockRes] = await Promise.all([
        api.get("/locations"),
        api.get("/item-categories"),
        api.get("/opening-stock"),
        api.get("/finished-material-product-stock"),
      ]);
      const allLocations = getArray(locationRes);
      const activeLocations = allLocations.filter((item) => item.isActive);
      // Keep OFFICE available as the fixed source even if its isActive flag
      // is missing or false in the locations API response.
      const officeLocation = allLocations.find(
        (location) =>
          String(location.name || "").trim().toUpperCase() === "OFFICE" ||
          location._id === OFFICE_LOCATION_ID
      );
      const selectableLocations = [...activeLocations];
      if (
        officeLocation &&
        !selectableLocations.some((location) => location._id === officeLocation._id)
      ) {
        selectableLocations.push(officeLocation);
      }

      setLocations(selectableLocations);
      setForm((previous) => ({
        ...previous,
        fromLocation: officeLocation?._id || OFFICE_LOCATION_ID,
        toLocation:
          officeLocation && previous.toLocation === officeLocation._id
            ? ""
            : previous.toLocation,
      }));
      setCategories(getArray(categoryRes).filter((item) => item.isActive));
      setOpeningStock(getArray(stockRes));
      setFinishedMaterialStock(getArray(finishedStockRes));
    } catch (error) {
      console.error("Load stock transfer data:", error);
      showToast("error", error.response?.data?.message || "Unable to load master data.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadTransfers = useCallback(async () => {
    try {
      setHistoryLoading(true);
      const response = await api.get("/stock-transfers");
      setTransfers(getArray(response));
    } catch (error) {
      console.error("Load stock transfers:", error);
      showToast("error", error.response?.data?.message || "Unable to load transfer history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadMasterData();
    loadTransfers();
  }, [loadMasterData, loadTransfers]);

  const finishedCategories = useMemo(() => {
    const unique = new Map();
    finishedMaterialStock.forEach((stock) => {
      const category = stock.categoryId;
      const id = getId(category);
      if (id) unique.set(id, category);
    });
    return Array.from(unique.values());
  }, [finishedMaterialStock]);

  const finishedProducts = useMemo(() => {
    if (!form.fromLocation || !form.finishedCategory) return [];
    const byProduct = new Map();
    finishedMaterialStock
      .filter((stock) =>
        getId(stock.locationId) === form.fromLocation &&
        getId(stock.categoryId) === form.finishedCategory
      )
      .forEach((stock) => {
        const productId = getId(stock.productId);
        if (productId && !byProduct.has(productId)) byProduct.set(productId, stock);
      });
    return Array.from(byProduct.values());
  }, [finishedMaterialStock, form.fromLocation, form.finishedCategory]);

  const finishedFieldNames = useMemo(() => {
    const fields = new Set();
    finishedProducts.forEach((stock) => {
      const values = stock.values || {};
      Object.keys(values instanceof Map ? Object.fromEntries(values) : values).forEach((key) => fields.add(key));
    });
    return Array.from(fields);
  }, [finishedProducts]);

  const selectedStock = useMemo(
    () => openingStock.find((stock) => stock._id === form.stockId),
    [openingStock, form.stockId]
  );

  const filteredStock = useMemo(() => {
    if (!form.fromLocation || !form.itemType) return [];
    return openingStock.filter((stock) => {
      if (getId(stock.location) !== form.fromLocation) return false;
      if (stock.type !== form.itemType) return false;
      if (form.itemType === "item") {
        return form.category && getId(stock.category) === form.category;
      }
      return true;
    });
  }, [openingStock, form.fromLocation, form.itemType, form.category]);

  const setField = (field, value) =>
    setForm((previous) => ({ ...previous, [field]: value }));

  const handleFromLocation = (value) => {
    setForm((previous) => ({
      ...EMPTY_FORM,
      fromLocation: value,
      toLocation: previous.toLocation === value ? "" : previous.toLocation,
    }));
  };

  const resetForm = () => {
    const officeLocation = locations.find(
      (location) =>
        String(location.name || "").trim().toUpperCase() === "OFFICE" ||
        location._id === OFFICE_LOCATION_ID
    );
    setForm({
      ...EMPTY_FORM,
      fromLocation: officeLocation?._id || OFFICE_LOCATION_ID,
    });
  };

  const handleTypeSelect = (value) => {
    setForm((previous) => ({
      ...previous, itemType: value, category: "", finishedCategory: "",
      finishedValues: {}, stockId: "", quantity: "", unit: "", pieces: [],
    }));
  };

  const handleCategorySelect = (value) => {
    setForm((previous) => ({
      ...previous, category: value, stockId: "",
      quantity: "", unit: "", pieces: [],
    }));
  };

  const handleStockSelect = (stockId) => {
    const stock = openingStock.find((item) => item._id === stockId);
    setForm((previous) => ({
      ...previous,
      stockId,
      quantity: "",
      unit: stock?.unit || "",
      pieces: (stock?.pieces || []).map((piece) => ({
        pieceSizeId: getId(piece.pieceSizeId),
        width: piece.width,
        inch: piece.inch,
        feet: piece.feet,
        availableCount: Number(piece.count || 0),
        count: "",
      })),
    }));
  };

  const handlePieceCount = (pieceSizeId, value) => {
    setForm((previous) => ({
      ...previous,
      pieces: previous.pieces.map((piece) =>
        piece.pieceSizeId === pieceSizeId ? { ...piece, count: value } : piece
      ),
    }));
  };

  const isNewItem =
    form.itemType === "item" &&
    getName(selectedStock?.category).toLowerCase() === "newitem";

  const handleCreateTransfer = async (event) => {
    event.preventDefault();

    if (!form.fromLocation || !form.toLocation) {
      showToast("error", "Please select From and To locations.");
      return;
    }
    if (form.fromLocation === form.toLocation) {
      showToast("error", "From and To locations cannot be the same.");
      return;
    }
    if (!form.itemType) {
      showToast("error", "Please select a stock type.");
      return;
    }

    if (form.itemType === "finished_material") {
      if (!form.finishedCategory) {
        showToast("error", "Please select a finished material category.");
        return;
      }

      const products = finishedProducts.map((stock) => {
        const productId = getId(stock.productId);
        const values = form.finishedValues[productId] || {};
        const transferValues = Object.fromEntries(
          Object.entries(values)
            .map(([field, value]) => [field, Number(value)])
            .filter(([, value]) => Number.isFinite(value) && value > 0)
        );
        return { productId, values: transferValues };
      }).filter((product) => Object.keys(product.values).length > 0);

      if (!products.length) {
        showToast("error", "Enter transfer quantity for at least one product field.");
        return;
      }

      for (const product of products) {
        const stock = finishedProducts.find((item) => getId(item.productId) === product.productId);
        const currentValues = stock?.values || {};
        for (const [field, quantity] of Object.entries(product.values)) {
          const available = Number(currentValues[field] || 0);
          if (quantity > available) {
            showToast("error", `${getName(stock?.productId)} - ${field}: transfer exceeds available stock.`);
            return;
          }
        }
      }

      const payload = {
        fromLocation: form.fromLocation,
        toLocation: form.toLocation,
        transferDate: form.transferDate,
        itemType: "finished_material",
        categoryId: form.finishedCategory,
        products,
        remarks: form.remarks.trim(),
      };

      try {
        setSaving(true);
        await api.post("/stock-transfers", payload);
        showToast("success", "Finished material stock transferred successfully.");
        resetForm();
        await Promise.all([loadMasterData(), loadTransfers()]);
      } catch (error) {
        console.error("Create finished material transfer:", error);
        showToast("error", error.response?.data?.message || "Unable to complete finished material transfer.");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!selectedStock) {
      showToast("error", "Please select an item.");
      return;
    }

    const payload = {
      fromLocation: form.fromLocation,
      toLocation: form.toLocation,
      transferDate: form.transferDate,
      itemType: form.itemType,
      referenceId: getId(selectedStock.referenceId),
      remarks: form.remarks.trim(),
    };

    if (form.itemType === "item") payload.category = getId(selectedStock.category);

    if (isNewItem) {
      const invalid = form.pieces.some(
        (piece) => Number(piece.count || 0) > piece.availableCount
      );
      if (invalid) {
        showToast("error", "Transfer count cannot exceed available count.");
        return;
      }
      payload.pieces = form.pieces
        .filter((piece) => Number(piece.count) > 0)
        .map((piece) => ({
          pieceSizeId: piece.pieceSizeId,
          count: Number(piece.count),
        }));
      if (!payload.pieces.length) {
        showToast("error", "Enter count for at least one piece size.");
        return;
      }
    } else {
      const quantity = Number(form.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        showToast("error", "Enter a valid transfer quantity.");
        return;
      }
      if (quantity > Number(selectedStock.currentStock || 0)) {
        showToast("error", "Transfer quantity exceeds available stock.");
        return;
      }
      payload.quantity = quantity;
      payload.unit = form.unit || selectedStock.unit;
    }

    try {
      setSaving(true);
      await api.post("/stock-transfers", payload);
      showToast("success", "Stock transferred successfully.");
      resetForm();
      await Promise.all([loadMasterData(), loadTransfers()]);
    } catch (error) {
      console.error("Create stock transfer:", error);
      showToast("error", error.response?.data?.message || "Unable to complete stock transfer.");
    } finally {
      setSaving(false);
    }
  };

  const getTransferIsNewItem = (transfer) =>
    transfer.itemType === "item" &&
    getName(transfer.category).toLowerCase() === "newitem";

  const filteredTransfers = useMemo(() => {
    return transfers.filter((transfer) => {
      const transferDate = getDateInputValue(transfer.transferDate);
      if (historyDateFilter && transferDate !== historyDateFilter) return false;
      if (historyTypeFilter !== "all" && transfer.itemType !== historyTypeFilter) return false;
      if (historyLocationFilter !== "all" &&
        getId(transfer.fromLocation) !== historyLocationFilter &&
        getId(transfer.toLocation) !== historyLocationFilter) return false;
      return true;
    });
  }, [transfers, historyDateFilter, historyTypeFilter, historyLocationFilter]);

  const openEdit = (transfer) => {
    setEditingTransfer(transfer);
    setEditForm({
      quantity: transfer.quantity ?? "",
      unit: transfer.unit || "",
      pieces: (transfer.pieces || []).map((piece) => ({
        pieceSizeId: getId(piece.pieceSizeId),
        count: String(piece.count ?? ""),
      })),
      transferDate: getDateInputValue(transfer.transferDate),
      fromLocation: getId(transfer.fromLocation),
      toLocation: getId(transfer.toLocation),
      remarks: transfer.remarks || "",
      isNewItem: getTransferIsNewItem(transfer),
    });
  };

  const handleEditSave = async (event) => {
    event.preventDefault();
    if (!editingTransfer) return;

    if (!editForm.fromLocation || !editForm.toLocation) {
      showToast("error", "Please select From and To locations.");
      return;
    }
    if (editForm.fromLocation === editForm.toLocation) {
      showToast("error", "From and To locations cannot be the same.");
      return;
    }

    const payload = {
      remarks: editForm.remarks,
      transferDate: editForm.transferDate,
      fromLocation: editForm.fromLocation,
      toLocation: editForm.toLocation,
    };
    if (editingTransfer.itemType === "finished_material") {
      // Finished-material quantity editing remains unchanged; only date/location/remarks are corrected here.
    } else if (editForm.isNewItem) {
      payload.pieces = editForm.pieces
        .filter((piece) => Number(piece.count) > 0)
        .map((piece) => ({
          pieceSizeId: piece.pieceSizeId,
          count: Number(piece.count),
        }));
      if (!payload.pieces.length) {
        showToast("error", "Enter at least one piece count.");
        return;
      }
    } else {
      const quantity = Number(editForm.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        showToast("error", "Enter a valid quantity.");
        return;
      }
      payload.quantity = quantity;
      payload.unit = editForm.unit;
    }

    try {
      setSaving(true);
      await api.patch(`/stock-transfers/${editingTransfer._id}`, payload);
      showToast("success", "Stock transfer updated successfully.");
      setEditingTransfer(null);
      await Promise.all([loadMasterData(), loadTransfers()]);
    } catch (error) {
      console.error("Update stock transfer:", error);
      showToast("error", error.response?.data?.message || "Unable to update transfer.");
    } finally {
      setSaving(false);
    }
  };

  const getTransferItemName = (transfer) => {
    if (transfer.itemType === "finished_material") {
      return getName(transfer.productId);
    }
    const referenceId = getId(transfer.referenceId);
    const stock = openingStock.find(
      (item) => getId(item.referenceId) === referenceId
    );
    return getName(transfer.referenceId) !== "—"
      ? getName(transfer.referenceId)
      : getName(stock?.referenceId);
  };

  // Resolve the dimensions for each transferred piece size.
  // The transfer record stores pieceSizeId + count; dimensions are read
  // from the populated pieceSizeId or the source location's opening stock.
  const getTransferPieceSize = (transfer, piece) => {
    const populatedSize =
      piece.pieceSizeId && typeof piece.pieceSizeId === "object"
        ? piece.pieceSizeId
        : null;

    if (
      populatedSize &&
      populatedSize.width !== undefined &&
      populatedSize.inch !== undefined &&
      populatedSize.feet !== undefined
    ) {
      return populatedSize;
    }

    if (
      piece.width !== undefined &&
      piece.inch !== undefined &&
      piece.feet !== undefined
    ) {
      return piece;
    }

    const sourceStock = openingStock.find(
      (stock) =>
        getId(stock.referenceId) === getId(transfer.referenceId) &&
        getId(stock.location) === getId(transfer.fromLocation) &&
        getId(stock.category) === getId(transfer.category)
    );

    return (
      sourceStock?.pieces?.find(
        (stockPiece) =>
          getId(stockPiece.pieceSizeId) === getId(piece.pieceSizeId)
      ) || null
    );
  };

  // Helpers shared with the PDF / Excel export
  const exportHelpers = {
    getItemName: getTransferItemName,
    getPieceSize: getTransferPieceSize,
    isNewItem: getTransferIsNewItem,
  };

  return (
    <div className="stock-transfer-layout">
      {toast.show && (
        <div className={`st-toast ${toast.type}`}>
          <span className="st-toast-icon">
            {toast.type === "success" ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
          </span>
          <div>
            <strong>{toast.type === "success" ? "Success" : "Error"}</strong>
            <p>{toast.message}</p>
          </div>
          <button type="button" onClick={closeToast} aria-label="Close notification">
            <X size={17} />
          </button>
        </div>
      )}

      <Sidebar />
      <div className="stock-transfer-main">
        <Header />
        <main className="stock-transfer-content">
          <section className="st-page-header">
            <div>
              <h1>Stock Transfer</h1>
              <p>Transfer available stock between locations.</p>
            </div>
            <button
              type="button"
              className="st-secondary-btn"
              onClick={() => { loadMasterData(); loadTransfers(); }}
              disabled={loading || historyLoading}
            >
              <RefreshCw size={16} /> Refresh
            </button>
          </section>

          <form className="st-card" onSubmit={handleCreateTransfer}>
            <div className="st-card-heading">
              <div>
                <h2>Transfer Details</h2>
                <p>Select locations and the stock you want to transfer.</p>
              </div>
              <span className="st-heading-icon"><ArrowLeftRight size={20} /></span>
            </div>

            <div className="st-form-grid">
              <div className="st-field">
                <label htmlFor="st-from">From Location *</label>
                <select
                  id="st-from"
                  value={form.fromLocation}
                  onChange={(event) => handleFromLocation(event.target.value)}
                  required
                >
                  <option value="">Select From Location</option>
                  {locations.map((location) => (
                    <option key={location._id} value={location._id}>
                      {location.name.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="st-field">
                <label htmlFor="st-to">To Location *</label>
                <select
                  id="st-to"
                  value={form.toLocation}
                  onChange={(event) => setField("toLocation", event.target.value)}
                  required
                >
                  <option value="">Select To Location</option>
                  {locations
                    .filter((location) => location._id !== form.fromLocation)
                    .map((location) => (
                      <option key={location._id} value={location._id}>
                        {location.name.toUpperCase()}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="st-field st-select-field">
              <label htmlFor="st-transfer-date">Stock Transfer Date *</label>
              <input
                id="st-transfer-date"
                type="date"
                value={form.transferDate}
                max={getTodayInputDate()}
                onChange={(event) => setField("transferDate", event.target.value)}
                required
              />
              <small className="st-hint">
                Select the date on which the stock was actually transferred.
              </small>
            </div>

            <div className="st-divider" />
            <div className="st-section-title">
              <h3>Select Stock Type</h3>
              <span>Choose one option</span>
            </div>
            <div className="st-type-grid">
              {STOCK_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  type="button"
                  key={value}
                  className={`st-type-card ${form.itemType === value ? "active" : ""}`}
                  onClick={() => handleTypeSelect(value)}
                  disabled={!form.fromLocation}
                >
                  <span className="st-type-icon"><Icon size={21} /></span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {!form.fromLocation && (
              <p className="st-hint">Select From Location to view stock types.</p>
            )}

            {form.itemType === "finished_material" && (
              <>
                <div className="st-field st-select-field">
                  <label htmlFor="st-finished-category">Finished Material Category *</label>
                  <select
                    id="st-finished-category"
                    value={form.finishedCategory}
                    onChange={(event) => setForm((previous) => ({
                      ...previous,
                      finishedCategory: event.target.value,
                      finishedValues: {},
                    }))}
                    required
                  >
                    <option value="">Select Category</option>
                    {finishedCategories.map((category) => (
                      <option key={getId(category)} value={getId(category)}>
                        {getName(category)}
                      </option>
                    ))}
                  </select>
                </div>

                {form.finishedCategory && (
                  <div className="st-stock-panel">
                    <div className="st-stock-panel-heading">
                      <div>
                        <span className="st-eyebrow">Finished Material Stock</span>
                        <h3>{getName(finishedCategories.find((item) => getId(item) === form.finishedCategory))}</h3>
                        <p>Enter quantities for one or more products.</p>
                      </div>
                      <span className="st-stock-badge">Multiple Products</span>
                    </div>
                    {finishedProducts.length ? (
                      <div className="st-table-scroll">
                        <table className="st-piece-table">
                          <thead>
                            <tr>
                              <th>Product</th>
                              {finishedFieldNames.map((field) => <th key={field}>{field}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {finishedProducts.map((stock) => {
                              const productId = getId(stock.productId);
                              const currentValues = stock.values || {};
                              return (
                                <tr key={stock._id}>
                                  <td>
                                    <strong>{getName(stock.productId)}</strong>
                                    <small style={{ display: "block" }}>
                                      {Object.entries(currentValues).map(([field, value]) => `${field}: ${value ?? 0}`).join(" | ")}
                                    </small>
                                  </td>
                                  {finishedFieldNames.map((field) => (
                                    <td key={field}>
                                      <input
                                        type="number"
                                        min="0"
                                        max={Number(currentValues[field] || 0)}
                                        step="any"
                                        value={form.finishedValues[productId]?.[field] ?? ""}
                                        placeholder="0"
                                        onChange={(event) => setForm((previous) => ({
                                          ...previous,
                                          finishedValues: {
                                            ...previous.finishedValues,
                                            [productId]: {
                                              ...(previous.finishedValues[productId] || {}),
                                              [field]: event.target.value,
                                            },
                                          },
                                        }))}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="st-no-stock">No finished material stock found in this location.</p>
                    )}
                  </div>
                )}
              </>
            )}

            {form.itemType === "item" && (
              <div className="st-field st-select-field">
                <label htmlFor="st-category">Item Category *</label>
                <select
                  id="st-category"
                  value={form.category}
                  onChange={(event) => handleCategorySelect(event.target.value)}
                  required
                >
                  <option value="">Select Item Category</option>
                  {categories.map((category) => (
                    <option key={category._id} value={category._id}>
                      {category.name === "newitem" ? "New Items" : "Used Items"}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {form.itemType && form.itemType !== "finished_material" && (
              <div className="st-field st-select-field">
                <label htmlFor="st-item">Select Item *</label>
                <select
                  id="st-item"
                  value={form.stockId}
                  onChange={(event) => handleStockSelect(event.target.value)}
                  disabled={form.itemType === "item" && !form.category}
                  required
                >
                  <option value="">Select Item</option>
                  {filteredStock.map((stock) => (
                    <option key={stock._id} value={stock._id}>
                      {getName(stock.referenceId)}
                    </option>
                  ))}
                </select>
                {form.fromLocation &&
                  (form.itemType !== "item" || form.category) &&
                  filteredStock.length === 0 && (
                    <small className="st-no-stock">No matching stock found in this location.</small>
                  )}
              </div>
            )}

            {selectedStock && (
              <div className="st-stock-panel">
                <div className="st-stock-panel-heading">
                  <div>
                    <span className="st-eyebrow">Selected Item</span>
                    <h3>{getName(selectedStock.referenceId)}</h3>
                    <p>{form.itemType === "item" ? getName(selectedStock.category) : form.itemType}</p>
                  </div>
                  <span className="st-stock-badge">Stock Available</span>
                </div>

                {isNewItem ? (
                  <div className="st-table-scroll">
                    <table className="st-piece-table">
                      <thead>
                        <tr><th>Piece Size</th><th>Current Stock</th><th>Transfer Count</th></tr>
                      </thead>
                      <tbody>
                        {form.pieces.map((piece) => (
                          <tr key={piece.pieceSizeId}>
                            <td>{piece.width} × {piece.inch} × {piece.feet}</td>
                            <td>{piece.availableCount}</td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                max={piece.availableCount}
                                step="1"
                                value={piece.count}
                                placeholder="0"
                                onChange={(event) => handlePieceCount(piece.pieceSizeId, event.target.value)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <>
                    <div className="st-current-stock">
                      <span>Current Stock</span>
                      <strong>
                        {Number(selectedStock.currentStock ?? 0).toLocaleString("en-IN")} {selectedStock.unit || ""}
                      </strong>
                    </div>
                    <div className="st-field st-quantity-field">
                      <label htmlFor="st-quantity">Transfer Quantity *</label>
                      <div className="st-quantity-input">
                        <input
                          id="st-quantity"
                          type="number"
                          min="0"
                          max={selectedStock.currentStock}
                          step="any"
                          value={form.quantity}
                          onChange={(event) => setField("quantity", event.target.value)}
                          placeholder="Enter quantity"
                          required
                        />
                        <select
                          aria-label="Transfer unit"
                          value={form.unit || selectedStock.unit || "kg"}
                          onChange={(event) => setField("unit", event.target.value)}
                        >
                          <option value="kg">Kilogram (kg)</option>
                          <option value="pcs">Pieces (pcs)</option>
                          <option value="pkt">Packet (pkt)</option>
                          <option value="roll">Roll (roll)</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="st-field st-remarks-field">
              <label htmlFor="st-remarks">Remarks</label>
              <textarea
                id="st-remarks"
                rows="3"
                value={form.remarks}
                onChange={(event) => setField("remarks", event.target.value)}
                placeholder="Enter remarks (optional)"
              />
            </div>
            <div className="st-form-actions">
              <button type="button" className="st-cancel-btn" onClick={resetForm} disabled={saving}>
                Clear
              </button>
              <button type="submit" className="st-primary-btn" disabled={saving || loading || (form.itemType !== "finished_material" && !selectedStock) || (form.itemType === "finished_material" && !form.finishedCategory)}>
                <ArrowLeftRight size={17} /> {saving ? "Transferring..." : "Transfer Stock"}
              </button>
            </div>
          </form>

          <section className="st-card st-history-card">
            <div className="st-card-heading">
              <div>
                <h2>Transfer History</h2>
                <p>Recent transfers between locations.</p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="st-secondary-btn"
                  onClick={() => downloadTransferPdf(filteredTransfers, exportHelpers)}
                  disabled={historyLoading || loading || !filteredTransfers.length}
                >
                  <Download size={15} /> PDF
                </button>
                <button
                  type="button"
                  className="st-secondary-btn"
                  onClick={() => downloadTransferExcel(filteredTransfers, exportHelpers)}
                  disabled={historyLoading || loading || !filteredTransfers.length}
                >
                  <FileSpreadsheet size={15} /> Excel
                </button>
                <button type="button" className="st-secondary-btn" onClick={loadTransfers} disabled={historyLoading}>
                  <RefreshCw size={15} /> Refresh
                </button>
              </div>
            </div>
            <div className="st-form-grid" style={{ margin: "16px 0", alignItems: "end" }}>
              <div className="st-field">
                <label htmlFor="st-history-date">Transfer Date</label>
                <input id="st-history-date" type="date" value={historyDateFilter}
                  onChange={(event) => setHistoryDateFilter(event.target.value)} />
              </div>
              <div className="st-field">
                <label htmlFor="st-history-type">Stock Type</label>
                <select id="st-history-type" value={historyTypeFilter}
                  onChange={(event) => setHistoryTypeFilter(event.target.value)}>
                  <option value="all">All Stock Types</option>
                  {STOCK_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </div>
              <div className="st-field">
                <label htmlFor="st-history-location">Location</label>
                <select id="st-history-location" value={historyLocationFilter}
                  onChange={(event) => setHistoryLocationFilter(event.target.value)}>
                  <option value="all">All Locations</option>
                  {locations.map((location) => <option key={location._id} value={location._id}>{location.name}</option>)}
                </select>
              </div>
              <button type="button" className="st-secondary-btn" onClick={() => {
                setHistoryDateFilter(""); setHistoryTypeFilter("all"); setHistoryLocationFilter("all");
              }}>Clear Filters</button>
            </div>
            <p className="st-hint">Showing {filteredTransfers.length} of {transfers.length} transfers</p>
            {historyLoading ? (
              <div className="st-empty-state">Loading transfer history...</div>
            ) : filteredTransfers.length === 0 ? (
              <div className="st-empty-state">No stock transfers found for the selected filters.</div>
            ) : (
              <div className="st-table-scroll">
                <table className="st-history-table">
                  <thead>
                    <tr>
                      <th>Date</th><th>From</th><th>To</th><th>Type</th>
                      <th>Item</th><th>Transferred</th><th>Remarks</th><th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransfers.map((transfer) => {
                      const newItem = getTransferIsNewItem(transfer);
                      const transferred = transfer.itemType === "finished_material"
                        ? Object.entries(transfer.values || {}).map(([field, value]) => `${field}: ${value}`).join(" | ")
                        : newItem
                        ? (transfer.pieces || []).map((piece, index) => {
                            const size = getTransferPieceSize(transfer, piece);
                            const sizeLabel = size
                              ? `${size.width} × ${size.inch} × ${size.feet}`
                              : `Piece ${index + 1}`;

                            return (
                              <div
                                className="st-transfer-piece-detail"
                                key={piece.pieceSizeId?._id || piece.pieceSizeId || index}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  whiteSpace: "nowrap",
                                  marginBottom: "3px",
                                }}
                              >
                                <span>{sizeLabel}</span>
                                <span aria-hidden="true">→</span>
                                <strong>{piece.count} pcs</strong>
                              </div>
                            );
                          })
                        : `${transfer.quantity ?? "—"} ${transfer.unit || ""}`;
                      return (
                        <tr key={transfer._id}>
                          <td>{formatDate(transfer.transferDate)}</td>
                          <td>{getName(transfer.fromLocation).toUpperCase()}</td>
                          <td>{getName(transfer.toLocation).toUpperCase()}</td>
                          <td><span className="st-table-chip">{getName(transfer.category) === "—" ? transfer.itemType : getName(transfer.category)}</span></td>
                          <td>{getTransferItemName(transfer)}</td>
                          <td>{transferred}</td>
                          <td>{transfer.remarks || "—"}</td>
                          <td>
                            <button type="button" className="st-edit-btn" onClick={() => openEdit(transfer)}>
                              <Pencil size={14} /> Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>

      {editingTransfer && (
        <div className="st-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setEditingTransfer(null);
        }}>
          <form className="st-edit-modal" onSubmit={handleEditSave}>
            <div className="st-modal-header">
              <div><h2>Correct Transfer</h2><p>{getTransferItemName(editingTransfer)}</p></div>
              <button type="button" onClick={() => setEditingTransfer(null)} aria-label="Close">
                <X size={19} />
              </button>
            </div>

            <div className="st-field">
              <label htmlFor="st-edit-transfer-date">Stock Transfer Date *</label>
              <input
                id="st-edit-transfer-date"
                type="date"
                value={editForm.transferDate}
                max={getTodayInputDate()}
                onChange={(event) => setEditForm((previous) => ({
                  ...previous,
                  transferDate: event.target.value,
                }))}
                required
              />
            </div>

            <div className="st-form-grid">
              <div className="st-field">
                <label htmlFor="st-edit-from-location">From Location *</label>
                <select id="st-edit-from-location" value={editForm.fromLocation}
                  onChange={(event) => setEditForm((previous) => ({ ...previous, fromLocation: event.target.value }))} required>
                  <option value="">Select From Location</option>
                  {locations.map((location) => <option key={location._id} value={location._id}>{location.name}</option>)}
                </select>
              </div>
              <div className="st-field">
                <label htmlFor="st-edit-to-location">To Location *</label>
                <select id="st-edit-to-location" value={editForm.toLocation}
                  onChange={(event) => setEditForm((previous) => ({ ...previous, toLocation: event.target.value }))} required>
                  <option value="">Select To Location</option>
                  {locations.filter((location) => location._id !== editForm.fromLocation)
                    .map((location) => <option key={location._id} value={location._id}>{location.name}</option>)}
                </select>
              </div>
            </div>

            {editingTransfer.itemType === "finished_material" ? (
              <p className="st-hint">Finished material quantities are unchanged. You can correct the date and locations.</p>
            ) : editForm.isNewItem ? (
              <div className="st-edit-piece-list">
                <label>Piece Size Counts</label>
                {editForm.pieces.map((piece, index) => (
                  <div className="st-edit-piece-row" key={piece.pieceSizeId}>
                    <span>
                      {(() => {
                        const size = getTransferPieceSize(editingTransfer, piece);
                        return size
                          ? `${size.width} × ${size.inch} × ${size.feet}`
                          : `Piece ${index + 1}`;
                      })()}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={piece.count}
                      onChange={(event) => setEditForm((previous) => ({
                        ...previous,
                        pieces: previous.pieces.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, count: event.target.value } : item
                        ),
                      }))}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="st-field">
                <label>Transfer Quantity</label>
                <div className="st-quantity-input">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editForm.quantity}
                    onChange={(event) => setEditForm((previous) => ({ ...previous, quantity: event.target.value }))}
                    required
                  />
                  <select
                    aria-label="Transfer unit"
                    value={editForm.unit || "kg"}
                    onChange={(event) => setEditForm((previous) => ({
                      ...previous,
                      unit: event.target.value,
                    }))}
                  >
                    <option value="kg">Kilogram (kg)</option>
                    <option value="pcs">Pieces (pcs)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="st-field">
              <label>Remarks</label>
              <textarea
                rows="3"
                value={editForm.remarks}
                onChange={(event) => setEditForm((previous) => ({ ...previous, remarks: event.target.value }))}
              />
            </div>
            <div className="st-form-actions">
              <button type="button" className="st-cancel-btn" onClick={() => setEditingTransfer(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="st-primary-btn" disabled={saving}>
                <Save size={16} /> {saving ? "Saving..." : "Save Correction"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default StockTransfer;
