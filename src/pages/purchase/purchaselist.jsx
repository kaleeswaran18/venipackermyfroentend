import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Edit, Eye, Trash2, FileDown, RotateCcw, Wallet, X, History, Save } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import api from "../../api/axios";

const formatMoney = (value) => Number(value || 0).toLocaleString("en-IN");

// PDF-la ₹ symbol default font-la varaadhu, so "Rs." use panrom
const pdfMoney = (value) => `Rs. ${formatMoney(value)}`;

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-GB");
};

// "YYYY-MM" format (month filter-kku)
const getMonthKey = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const getName = (value, fallback = "-") =>
  value?.name || value?.itemName || value?.title || fallback;

function PurchaseList() {
  const navigate = useNavigate();

  const [purchases, setPurchases] = useState([]);
  const [items, setItems] = useState([]);
  const [nails, setNails] = useState([]);
  const [consumables, setConsumables] = useState([]);
  const [locations, setLocations] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // FILTERS
  const [filterLocation, setFilterLocation] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [filterSupplier, setFilterSupplier] = useState("");

  // BULK PAYMENT
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showBulkHistory, setShowBulkHistory] = useState(false);
  const [bulkPayments, setBulkPayments] = useState([]);
  const [pendingPurchases, setPendingPurchases] = useState([]);
  const [bulkSupplier, setBulkSupplier] = useState("");
  const [bulkAmount, setBulkAmount] = useState("");
  const [bulkPaymentDate, setBulkPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [bulkPaymentMode, setBulkPaymentMode] = useState("Cash");
  const [bulkReferenceNumber, setBulkReferenceNumber] = useState("");
  const [bulkRemarks, setBulkRemarks] = useState("");
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [editingBulkPaymentId, setEditingBulkPaymentId] = useState(null);

  // =====================================================
  // GET PURCHASES
  // =====================================================

  const loadPurchases = async () => {
    try {
      setLoading(true);
      setError("");

      const [
        purchaseResponse,
        itemsResponse,
        nailsResponse,
        consumablesResponse,
        locationsResponse,
      ] = await Promise.all([
        api.get("/purchases"),
        api.get("/items"),
        api.get("/nails"),
        api.get("/consumables"),
        api.get("/locations"),
      ]);

      setLocations(locationsResponse.data?.data || []);
      setPurchases(purchaseResponse.data?.data || []);
      setItems(itemsResponse.data?.data || []);
      setNails(nailsResponse.data?.data || []);
      setConsumables(consumablesResponse.data?.data || []);
    } catch (err) {
      console.error("Load purchases error:", err);
      setError(err.response?.data?.message || "Failed to load purchases.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPurchases();
  }, []);

  // =====================================================
  // GET ITEM NAME
  // =====================================================

  const getReferenceName = (purchase) => {
    let list = items;
    if (purchase.type === "nail") list = nails;
    else if (purchase.type === "consumable") list = consumables;

    const found = list.find(
      (item) => String(item._id) === String(purchase.referenceId)
    );

    return getName(found, purchase.referenceId || "-");
  };

  // =====================================================
  // FILTER OPTIONS (data-la irundhu automatic)
  // =====================================================

  // /locations API-la irundhu varum
  const locationOptions = useMemo(() => {
    const names = locations
      .map((loc) => getName(loc, ""))
      .filter(Boolean);
    return [...new Set(names)].sort();
  }, [locations]);

  const supplierOptions = useMemo(() => {
    const set = new Set();
    purchases.forEach((p) => {
      if (p.supplierName) set.add(p.supplierName);
    });
    return [...set].sort();
  }, [purchases]);

  // =====================================================
  // FILTERED DATA
  // =====================================================

  const filteredPurchases = useMemo(() => {
    return purchases.filter((p) => {
      if (filterLocation && getName(p.location, "") !== filterLocation)
        return false;
      if (filterMonth && getMonthKey(p.purchaseDate) !== filterMonth)
        return false;
      if (filterSupplier && p.supplierName !== filterSupplier) return false;
      return true;
    });
  }, [purchases, filterLocation, filterMonth, filterSupplier]);

  const resetFilters = () => {
    setFilterLocation("");
    setFilterMonth("");
    setFilterSupplier("");
  };

  // =====================================================
  // BULK PAYMENT HELPERS
  // =====================================================

  const resetBulkForm = () => {
    setBulkSupplier("");
    setBulkAmount("");
    setBulkPaymentDate(new Date().toISOString().slice(0, 10));
    setBulkPaymentMode("Cash");
    setBulkReferenceNumber("");
    setBulkRemarks("");
    setPendingPurchases([]);
    setBulkPreview(null);
    setBulkError("");
    setEditingBulkPaymentId(null);
  };

  const openBulkPayment = () => {
    resetBulkForm();
    setShowBulkHistory(false);
    setShowBulkModal(true);
  };

  const closeBulkPayment = () => {
    setShowBulkModal(false);
    resetBulkForm();
  };

  const loadPendingPurchases = async (supplierName) => {
    if (!supplierName) {
      setPendingPurchases([]);
      setBulkPreview(null);
      return;
    }

    try {
      setBulkLoading(true);
      setBulkError("");
      const response = await api.get(
        `/purchases/bulk-payment/pending/${encodeURIComponent(supplierName)}`
      );
      const rows = response.data?.data || [];
      setPendingPurchases(Array.isArray(rows) ? rows : []);
      setBulkPreview(null);
    } catch (err) {
      setBulkError(err.response?.data?.message || "Failed to load pending purchases.");
      setPendingPurchases([]);
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkSupplierChange = (value) => {
    setBulkSupplier(value);
    loadPendingPurchases(value);
  };

  const handlePreviewBulkPayment = async () => {
    if (!bulkSupplier || !Number(bulkAmount) || Number(bulkAmount) <= 0) {
      setBulkError("Select supplier and enter a valid payment amount.");
      return;
    }

    try {
      setBulkLoading(true);
      setBulkError("");
      const response = await api.post("/purchases/bulk-payment/preview", {
        supplierName: bulkSupplier,
        amount: Number(bulkAmount),
      });
      setBulkPreview(response.data?.data || null);
    } catch (err) {
      setBulkError(err.response?.data?.message || "Unable to preview FIFO allocation.");
      setBulkPreview(null);
    } finally {
      setBulkLoading(false);
    }
  };

  const handleSaveBulkPayment = async () => {
    if (!bulkSupplier || !Number(bulkAmount) || Number(bulkAmount) <= 0) {
      setBulkError("Select supplier and enter a valid payment amount.");
      return;
    }

    if (!editingBulkPaymentId && !bulkPreview) {
      setBulkError("Please preview the FIFO allocation before saving.");
      return;
    }

    const payload = {
      supplierName: bulkSupplier,
      amount: Number(bulkAmount),
      paymentDate: bulkPaymentDate,
      paymentMode: bulkPaymentMode,
      referenceNumber: bulkReferenceNumber,
      remarks: bulkRemarks,
    };

    try {
      setBulkLoading(true);
      setBulkError("");

      if (editingBulkPaymentId) {
        await api.patch(`/purchases/bulk-payment/${editingBulkPaymentId}`, payload);
        window.alert("Bulk payment updated successfully.");
      } else {
        await api.post("/purchases/bulk-payment", payload);
        window.alert("Bulk payment saved successfully.");
      }

      closeBulkPayment();
      setShowBulkHistory(false);
      await loadPurchases();
    } catch (err) {
      setBulkError(err.response?.data?.message || "Failed to save bulk payment.");
    } finally {
      setBulkLoading(false);
    }
  };

  const loadBulkPaymentHistory = async () => {
    try {
      setBulkLoading(true);
      setBulkError("");
      const response = await api.get("/purchases/bulk-payment");
      setBulkPayments(response.data?.data || []);
      setShowBulkHistory(true);
      setShowBulkModal(false);
    } catch (err) {
      setBulkError(err.response?.data?.message || "Failed to load bulk payment history.");
    } finally {
      setBulkLoading(false);
    }
  };

  const handleEditBulkPayment = async (payment) => {
    try {
      setBulkLoading(true);
      setBulkError("");
      const response = await api.get(`/purchases/bulk-payment/${payment._id}`);
      const data = response.data?.data || payment;

      setEditingBulkPaymentId(data._id);
      setBulkSupplier(data.supplierName || "");
      setBulkAmount(String(data.amount ?? ""));
      setBulkPaymentDate(data.paymentDate ? new Date(data.paymentDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
      setBulkPaymentMode(data.paymentMode || "Cash");
      setBulkReferenceNumber(data.referenceNumber || "");
      setBulkRemarks(data.remarks || "");
      setBulkPreview(null);
      setPendingPurchases([]);
      setShowBulkHistory(false);
      setShowBulkModal(true);
    } catch (err) {
      setBulkError(err.response?.data?.message || "Failed to open bulk payment.");
    } finally {
      setBulkLoading(false);
    }
  };

  // =====================================================
  // PDF (supplier wise, full details)
  // =====================================================

  const handleDownloadPdf = () => {
    if (filteredPurchases.length === 0) {
      window.alert("No purchases to export.");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    let y = 14;

    const idOf = (v) => String((v && typeof v === "object" ? v._id : v) || "");
    const masters = [...items, ...nails, ...consumables];
    const itemName = (ref) =>
      getName(ref, "") ||
      getName(masters.find((m) => String(m._id) === idOf(ref)), "-");

    const newPageIfNeeded = (limit) => {
      if (y > limit) {
        doc.addPage();
        y = 14;
      }
    };

    const table = (options) => {
      autoTable(doc, {
        startY: y,
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [30, 64, 175] },
        footStyles: { fillColor: [219, 234, 254], textColor: 20 },
        margin: { left: 14, right: 14 },
        showFoot: "lastPage",
        ...options,
      });
      y = doc.lastAutoTable.finalY + 3;
    };

    const heading = (text, size) => {
      doc.setFontSize(size);
      doc.setFont(undefined, "bold");
      doc.text(text, 14, y + 3);
      doc.setFont(undefined, "normal");
      y += 6;
    };

    const totalsOf = (rows) =>
      ["totalAmount", "paidAmount", "pendingAmount"].map((key) =>
        pdfMoney(rows.reduce((sum, p) => sum + Number(p[key] || 0), 0))
      );

    heading("Supplier Purchase Report", 16);
    heading(
      `Supplier: ${filterSupplier || "All"}  |  Location: ${filterLocation || "All"}  |  Month: ${filterMonth || "All"}`,
      10
    );

    const groups = {};
    filteredPurchases.forEach((p) => {
      const key = p.supplierName || "Unknown Supplier";
      (groups[key] = groups[key] || []).push(p);
    });

    Object.keys(groups).sort().forEach((supplier) => {
      const rows = groups[supplier];
      newPageIfNeeded(160);
      heading(`Supplier: ${supplier}`, 13);

      rows.forEach((p) => {
        const remarks = String(p.remarks || "").replace(/\r\n?/g, "\n");
        const [main, ...extra] = remarks.split("Additional Remarks:");
        const additional = extra.length
          ? extra.join("").trim()
          : /Stock Details:|Amount Breakup:/.test(main) ? "" : main.trim();

        const charge = (label) => {
          const m = main.match(
            new RegExp(`^${label}: Amount ₹([\\d.]+) \\| Tax ([\\d.]+)% ₹([\\d.]+) \\| Total ₹([\\d.]+)`, "m")
          );
          return m
            ? [label, pdfMoney(m[1]), `${m[2]}%`, pdfMoney(m[3]), pdfMoney(m[4])]
            : [label, "-", "-", "-", "-"];
        };

        newPageIfNeeded(160);
        heading(
          `${p.purchaseNo || "-"}  |  ${formatDate(p.purchaseDate)}  |  ${getName(p.location)}  |  Phone: ${p.supplierPhone || "-"}`,
          10
        );
        if (p.supplierAddress) {
          doc.setFontSize(9);
          const lines = doc.splitTextToSize(`Address: ${p.supplierAddress}`, 268);
          doc.text(lines, 14, y + 2);
          y += lines.length * 4 + 2;
        }

        // PRODUCTS
        const stocks = p.stockItems?.length ? p.stockItems : [p];
        table({
          head: [["#", "Product", "Type", "Size (W x H x Inch : Count)", "Qty", "CFT", "CBM", "Rate", "Amount"]],
          body: stocks.map((s, i) => {
            const line = main.match(
              new RegExp(`^${i + 1}\\. (New Item|Used Item|Nail|Consumable) .*₹([\\d.]+)$`, "m")
            );
            const rate = s.rate ?? line?.[2];
            const amount =
              s.amount ?? (rate != null ? Number(rate) * Number(s.quantity || 0) : null);
            const pieces = s.pieces || [];

            return [
              i + 1,
              itemName(s.referenceId),
              line?.[1] || s.type || "-",
              pieces.map((x) => `${x.width} x ${x.height} x ${x.inch} : ${x.count}`).join("\n") || "-",
              `${s.quantity ?? "-"} ${s.unit || ""}`,
              pieces.length ? Number(s.cft || 0).toFixed(4) : "-",
              pieces.length ? Number(s.cubicMeter || 0).toFixed(6) : "-",
              rate != null ? pdfMoney(rate) : "-",
              amount != null ? pdfMoney(amount) : "-",
            ];
          }),
        });

        // PRODUCT + TRANSPORT + LOADING / UNLOADING
        table({
          head: [["Charges", "Amount", "Tax %", "Tax Amount", "Total"]],
          body: [charge("Product"), charge("Transport"), charge("Loading/Unloading")],
          foot: [["Overall", pdfMoney(p.amount), "", pdfMoney(p.taxAmount), pdfMoney(p.totalAmount)]],
        });

        // PAYMENTS
        if (p.paymentHistory?.length) {
          table({
            head: [["Payment Date", "Amount", "Mode", "Reference", "Remarks"]],
            body: p.paymentHistory.map((x) => [
              formatDate(x.paymentDate),
              pdfMoney(x.amount),
              x.paymentMode || "-",
              x.referenceNo || "-",
              x.remarks || "-",
            ]),
          });
        }

        // PAID / PENDING / REMARKS
        table({
          body: [
            ["Paid", pdfMoney(p.paidAmount)],
            ["Pending", pdfMoney(p.pendingAmount)],
            ["Status", p.paymentStatus || "-"],
            ["Remarks", additional.replace(/₹/g, "Rs. ") || "-"],
          ],
          columnStyles: { 0: { cellWidth: 40, fontStyle: "bold" } },
        });
        y += 6;
      });

      newPageIfNeeded(175);
      table({
        head: [["Supplier Summary", "Total", "Paid", "Pending"]],
        body: [[supplier, ...totalsOf(rows)]],
      });
      y += 8;
    });

    if (Object.keys(groups).length > 1) {
      newPageIfNeeded(175);
      table({
        head: [["Grand Summary", "Total", "Paid", "Pending"]],
        body: [["All suppliers", ...totalsOf(filteredPurchases)]],
      });
    }

    const fileName = `purchase-report-${filterSupplier || "all"}-${filterMonth || "all"}.pdf`;
    doc.save(fileName.replace(/\s+/g, "-").toLowerCase());
  };

  // =====================================================
  // DELETE
  // =====================================================

  const handleDelete = async (purchase) => {
    const confirmed = window.confirm(`Delete purchase ${purchase.purchaseNo || ""}?`);
    if (!confirmed) return;

    try {
      await api.delete(`/purchases/${purchase._id}`);
      setPurchases((current) => current.filter((item) => item._id !== purchase._id));
    } catch (err) {
      console.error("Delete purchase error:", err);
      window.alert(err.response?.data?.message || "Failed to delete purchase.");
    }
  };

  // =====================================================
  // RENDER
  // =====================================================

  const filterStyle = {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    alignItems: "flex-end",
    marginBottom: "16px",
  };

  const fieldStyle = { display: "flex", flexDirection: "column", gap: "4px", minWidth: "160px" };

  const inputStyle = {
    height: "38px",
    padding: "0 10px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    background: "#fff",
    fontSize: "14px",
  };

  const btnStyle = {
    height: "38px",
    padding: "0 14px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontWeight: 600,
  };

  const overlayStyle = {
    position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)",
    zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center",
    padding: "20px",
  };
  const modalStyle = {
    width: "100%", maxWidth: "850px", maxHeight: "90vh", overflowY: "auto",
    background: "#fff", borderRadius: "12px", padding: "20px",
    boxShadow: "0 20px 50px rgba(0,0,0,0.2)",
  };
  const modalHeaderStyle = {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    marginBottom: "18px", paddingBottom: "12px", borderBottom: "1px solid #e2e8f0",
  };
  const closeButtonStyle = {
    border: "none", background: "transparent", cursor: "pointer", padding: "5px",
  };
  const formGridStyle = {
    display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px",
  };
  const modalFieldStyle = { display: "flex", flexDirection: "column", gap: "5px" };
  const tableScrollStyle = { width: "100%", overflowX: "auto" };
  const summaryStyle = {
    display: "flex", justifyContent: "flex-end", gap: "24px", flexWrap: "wrap",
    padding: "12px", background: "#f8fafc", marginTop: "8px", borderRadius: "8px",
  };
  const modalActionsStyle = {
    display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "10px",
    flexWrap: "wrap", marginTop: "20px", paddingTop: "14px", borderTop: "1px solid #e2e8f0",
  };

  return (
    <section className="purchase-section">
      <div className="purchase-section-head">Purchase List</div>

      <div className="purchase-section-body">
        {error && (
          <div className="purchase-toast purchase-toast-error">{error}</div>
        )}

        {/* FILTERS */}
        <div style={filterStyle}>
          <div style={fieldStyle}>
            <label>Location</label>
            <select
              style={inputStyle}
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
            >
              <option value="">All Locations</option>
              {locationOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>

          <div style={fieldStyle}>
            <label>Month</label>
            <input
              type="month"
              style={inputStyle}
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
            />
          </div>

          <div style={fieldStyle}>
            <label>Supplier</label>
            <select
              style={inputStyle}
              value={filterSupplier}
              onChange={(e) => setFilterSupplier(e.target.value)}
            >
              <option value="">All Suppliers</option>
              {supplierOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>

          <button type="button" style={btnStyle} onClick={resetFilters}>
            <RotateCcw size={16} /> Clear
          </button>

          <button
            type="button"
            style={{ ...btnStyle, background: "#0f766e", color: "#fff", border: "none" }}
            onClick={openBulkPayment}
          >
            <Wallet size={16} /> Bulk Payment
          </button>

          <button
            type="button"
            style={btnStyle}
            onClick={loadBulkPaymentHistory}
          >
            <History size={16} /> Bulk History
          </button>

          <button
            type="button"
            style={{ ...btnStyle, background: "#1d4ed8", color: "#fff", border: "none" }}
            onClick={handleDownloadPdf}
          >
            <FileDown size={16} /> Download PDF
          </button>
        </div>

        {/* BULK PAYMENT MODAL */}
        {showBulkModal && (
          <div style={overlayStyle}>
            <div style={modalStyle}>
              <div style={modalHeaderStyle}>
                <h3 style={{ margin: 0 }}>{editingBulkPaymentId ? "Edit Bulk Payment" : "Create Bulk Payment"}</h3>
                <button type="button" style={closeButtonStyle} onClick={closeBulkPayment}>
                  <X size={18} />
                </button>
              </div>

              {bulkError && <div className="purchase-toast purchase-toast-error">{bulkError}</div>}

              <div style={formGridStyle}>
                <div style={modalFieldStyle}>
                  <label>Supplier</label>
                  <select
                    style={inputStyle}
                    value={bulkSupplier}
                    disabled={Boolean(editingBulkPaymentId)}
                    onChange={(e) => handleBulkSupplierChange(e.target.value)}
                  >
                    <option value="">Select Supplier</option>
                    {supplierOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </div>

                <div style={modalFieldStyle}>
                  <label>Payment Amount</label>
                  <input style={inputStyle} type="number" min="0.01" step="0.01" value={bulkAmount} onChange={(e) => { setBulkAmount(e.target.value); setBulkPreview(null); }} placeholder="Enter amount" />
                </div>

                <div style={modalFieldStyle}>
                  <label>Payment Date</label>
                  <input style={inputStyle} type="date" value={bulkPaymentDate} onChange={(e) => setBulkPaymentDate(e.target.value)} />
                </div>

                <div style={modalFieldStyle}>
                  <label>Payment Mode</label>
                  <select style={inputStyle} value={bulkPaymentMode} onChange={(e) => setBulkPaymentMode(e.target.value)}>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>

                <div style={modalFieldStyle}>
                  <label>Reference Number</label>
                  <input style={inputStyle} value={bulkReferenceNumber} onChange={(e) => setBulkReferenceNumber(e.target.value)} placeholder="Optional" />
                </div>

                <div style={modalFieldStyle}>
                  <label>Remarks</label>
                  <input style={inputStyle} value={bulkRemarks} onChange={(e) => setBulkRemarks(e.target.value)} placeholder="Optional" />
                </div>
              </div>

              {bulkSupplier && (
                <div style={{ marginTop: 18 }}>
                  <h4 style={{ margin: "0 0 10px" }}>Pending Purchases</h4>
                  <div style={tableScrollStyle}>
                    <table className="purchase-table">
                      <thead><tr><th>Purchase No</th><th>Date</th><th>Total</th><th>Paid</th><th>Pending</th></tr></thead>
                      <tbody>
                        {bulkLoading && <tr><td colSpan="5" className="purchase-empty">Loading...</td></tr>}
                        {!bulkLoading && pendingPurchases.length === 0 && <tr><td colSpan="5" className="purchase-empty">No pending purchases found.</td></tr>}
                        {!bulkLoading && pendingPurchases.map((purchase) => (
                          <tr key={purchase._id}>
                            <td>{purchase.purchaseNo || "-"}</td>
                            <td>{formatDate(purchase.purchaseDate)}</td>
                            <td>₹{formatMoney(purchase.totalAmount)}</td>
                            <td>₹{formatMoney(purchase.paidAmount)}</td>
                            <td>₹{formatMoney(purchase.pendingAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {bulkPreview && (
                <div style={{ marginTop: 18 }}>
                  <h4 style={{ margin: "0 0 10px" }}>FIFO Allocation Preview</h4>
                  <div style={tableScrollStyle}>
                    <table className="purchase-table">
                      <thead><tr><th>Purchase No</th><th>Allocated Amount</th></tr></thead>
                      <tbody>
                        {(bulkPreview.allocations || []).map((allocation, index) => (
                          <tr key={allocation.purchaseId || allocation._id || index}>
                            <td>{allocation.purchaseNo || allocation.purchaseId || "-"}</td>
                            <td>₹{formatMoney(allocation.allocatedAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={summaryStyle}>
                    <span>Allocated: <strong>₹{formatMoney(bulkPreview.totalAllocated)}</strong></span>
                    <span>Unallocated: <strong>₹{formatMoney(bulkPreview.unallocatedAmount)}</strong></span>
                  </div>
                </div>
              )}

              <div style={modalActionsStyle}>
                {!editingBulkPaymentId && (
                  <button type="button" style={btnStyle} disabled={bulkLoading} onClick={handlePreviewBulkPayment}>
                    Preview FIFO
                  </button>
                )}
                {editingBulkPaymentId && <span style={{ color: "#64748b", fontSize: 13 }}>Saving will reverse this payment's previous allocations and recalculate FIFO.</span>}
                <button type="button" style={{ ...btnStyle, background: "#0f766e", color: "#fff", border: "none" }} disabled={bulkLoading} onClick={handleSaveBulkPayment}>
                  <Save size={16} /> {bulkLoading ? "Please wait..." : editingBulkPaymentId ? "Update Payment" : "Save Payment"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* BULK PAYMENT HISTORY */}
        {showBulkHistory && (
          <div style={overlayStyle}>
            <div style={{ ...modalStyle, maxWidth: "1000px" }}>
              <div style={modalHeaderStyle}>
                <h3 style={{ margin: 0 }}>Bulk Payment History</h3>
                <button type="button" style={closeButtonStyle} onClick={() => setShowBulkHistory(false)}><X size={18} /></button>
              </div>
              {bulkError && <div className="purchase-toast purchase-toast-error">{bulkError}</div>}
              <div style={tableScrollStyle}>
                <table className="purchase-table">
                  <thead><tr><th>Date</th><th>Supplier</th><th>Amount</th><th>Mode</th><th>Reference</th><th>Action</th></tr></thead>
                  <tbody>
                    {bulkPayments.length === 0 && <tr><td colSpan="6" className="purchase-empty">No bulk payment history found.</td></tr>}
                    {bulkPayments.map((payment) => (
                      <tr key={payment._id}>
                        <td>{formatDate(payment.paymentDate)}</td>
                        <td>{payment.supplierName || "-"}</td>
                        <td>₹{formatMoney(payment.amount)}</td>
                        <td>{payment.paymentMode || "-"}</td>
                        <td>{payment.referenceNumber || "-"}</td>
                        <td>
                          <button type="button" className="purchase-icon-btn" title="Edit Bulk Payment" onClick={() => handleEditBulkPayment(payment)}><Edit size={16} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Purchase No</th>
                <th>Date</th>
                <th>Location</th>
                <th>Type</th>
                <th>Category</th>
                <th>Item</th>
                <th>Supplier</th>
                <th>Amount</th>
                <th>Tax</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Pending</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan="15" className="purchase-empty">Loading purchases...</td>
                </tr>
              )}

              {!loading && filteredPurchases.length === 0 && (
                <tr>
                  <td colSpan="15" className="purchase-empty">No purchases found.</td>
                </tr>
              )}

              {!loading &&
                filteredPurchases.map((purchase, index) => (
                  <tr key={purchase._id}>
                    <td>{index + 1}</td>
                    <td>{purchase.purchaseNo || "-"}</td>
                    <td>{formatDate(purchase.purchaseDate)}</td>
                    <td>{getName(purchase.location)}</td>
                    <td>{purchase.type || "-"}</td>
                    <td>{getName(purchase.category)}</td>
                    <td>{getReferenceName(purchase)}</td>
                    <td>{purchase.supplierName || "-"}</td>
                    <td>₹{formatMoney(purchase.amount)}</td>
                    <td>₹{formatMoney(purchase.taxAmount)}</td>
                    <td>₹{formatMoney(purchase.totalAmount)}</td>
                    <td>₹{formatMoney(purchase.paidAmount)}</td>
                    <td>₹{formatMoney(purchase.pendingAmount)}</td>
                    <td>{purchase.paymentStatus || "-"}</td>
                    <td>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          className="purchase-icon-btn"
                          title="View"
                          onClick={() => navigate(`/master/purchase/${purchase._id}`)}
                        >
                          <Eye size={16} />
                        </button>

                        <button
                          type="button"
                          className="purchase-icon-btn"
                          title="Edit"
                          onClick={() => navigate(`/master/purchase/edit/${purchase._id}`)}
                        >
                          <Edit size={16} />
                        </button>

                        <button
                          type="button"
                          className="purchase-icon-btn danger"
                          title="Delete"
                          onClick={() => handleDelete(purchase)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default PurchaseList;
