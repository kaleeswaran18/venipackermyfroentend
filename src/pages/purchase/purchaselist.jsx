import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Edit, Eye, Trash2, FileDown, RotateCcw } from "lucide-react";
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
  // PDF (supplier wise)
  // =====================================================

  const handleDownloadPdf = () => {
    if (filteredPurchases.length === 0) {
      window.alert("No purchases to export.");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();

    // Title
    doc.setFontSize(16);
    doc.text("Supplier Purchase Report", 14, 14);

    // Applied filters
    doc.setFontSize(10);
    const filterText = [
      `Supplier: ${filterSupplier || "All"}`,
      `Location: ${filterLocation || "All"}`,
      `Month: ${filterMonth || "All"}`,
    ].join("    |    ");
    doc.text(filterText, 14, 21);

    // Group by supplier
    const groups = {};
    filteredPurchases.forEach((p) => {
      const key = p.supplierName || "Unknown Supplier";
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    });

    let startY = 28;
    let grandTotal = 0;
    let grandPaid = 0;
    let grandPending = 0;

    Object.keys(groups)
      .sort()
      .forEach((supplier) => {
        const rows = groups[supplier];

        const total = rows.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
        const paid = rows.reduce((s, p) => s + Number(p.paidAmount || 0), 0);
        const pending = rows.reduce((s, p) => s + Number(p.pendingAmount || 0), 0);

        grandTotal += total;
        grandPaid += paid;
        grandPending += pending;

        // new page venum na
        if (startY > 170) {
          doc.addPage();
          startY = 14;
        }

        doc.setFontSize(12);
        doc.setFont(undefined, "bold");
        doc.text(`Supplier: ${supplier}`, 14, startY);
        doc.setFont(undefined, "normal");

        autoTable(doc, {
          startY: startY + 3,
          head: [[
            "#", "Date", "Purchase No", "Location", "Product",
            "Qty / Kg", "Amount", "Tax", "Total", "Paid", "Pending",
          ]],
          body: rows.map((p, i) => [
            i + 1,
            formatDate(p.purchaseDate),
            p.purchaseNo || "-",
            getName(p.location),
            getReferenceName(p),
            // quantity field name unga schema-padi maathikkonga
            p.quantity ?? p.qty ?? p.weight ?? "-",
            pdfMoney(p.amount),
            pdfMoney(p.taxAmount),
            pdfMoney(p.totalAmount),
            pdfMoney(p.paidAmount),
            pdfMoney(p.pendingAmount),
          ]),
          foot: [[
            "", "", "", "", "", "", "", "Supplier Total",
            pdfMoney(total), pdfMoney(paid), pdfMoney(pending),
          ]],
          theme: "grid",
          styles: { fontSize: 8 },
          headStyles: { fillColor: [30, 64, 175] },
          footStyles: { fillColor: [219, 234, 254], textColor: 20, fontStyle: "bold" },
          margin: { left: 14, right: 14 },
        });

        startY = doc.lastAutoTable.finalY + 10;
      });

    // Grand total (multiple supplier irundha mattum)
    if (Object.keys(groups).length > 1) {
      if (startY > 180) {
        doc.addPage();
        startY = 14;
      }
      autoTable(doc, {
        startY,
        head: [["Grand Total", "Total", "Paid", "Pending"]],
        body: [[
          `${Object.keys(groups).length} suppliers`,
          pdfMoney(grandTotal),
          pdfMoney(grandPaid),
          pdfMoney(grandPending),
        ]],
        theme: "grid",
        styles: { fontSize: 10 },
        headStyles: { fillColor: [15, 23, 42] },
        tableWidth: pageWidth / 2,
        margin: { left: 14 },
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
            style={{ ...btnStyle, background: "#1d4ed8", color: "#fff", border: "none" }}
            onClick={handleDownloadPdf}
          >
            <FileDown size={16} /> Download PDF
          </button>
        </div>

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
