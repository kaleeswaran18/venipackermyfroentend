import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  CheckCircle,
  AlertCircle,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import api from "../../api/axios";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import "./FinishedMaterialsoverallstock.css";

const OVERALL_STOCK_API = "/finished-material-product-stock";

// populated object (or plain id) -> id
const getId = (value) =>
  (value && typeof value === "object" ? value._id : value) || "";

const EMPTY_FILTERS = {
  categoryId: "",
  productId: "",
  locationId: "",
};

// Category name "M CITY" / "MCITY" ah nu check pannum (spaces ignore)
const isMcityCategory = (name) =>
  (name || "").toLowerCase().replace(/\s+/g, "").includes("mcity");

// Category name-la irukkura parentheses number-ah extract pannum.
// Example: KAMAZ(1) -> 1, FEBI(4) -> 4.
// Number illadha categories last-la varum.
const getCategoryNumber = (name) => {
  const match = String(name || "").match(/\((\d+)\)/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
};

const compareCategoryNames = (a, b) => {
  const numberA = getCategoryNumber(a);
  const numberB = getCategoryNumber(b);

  return numberA - numberB || String(a || "").localeCompare(String(b || ""));
};

// Product name-la irukkura bracket number base panni ascending sort.
// Example: CARRIER(6) -> 6, 1050(7) -> 7.
// Number illadha product names last-la varum.
const getProductNumber = (name) => {
  const match = String(name || "").match(/\\((\\d+)\\)/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
};

const byProductName = (a, b) => {
  const nameA = a.productId?.name || "";
  const nameB = b.productId?.name || "";
  const numberCompare = getProductNumber(nameA) - getProductNumber(nameB);

  return numberCompare || nameA.localeCompare(nameB);
};

const byCompanyThenProduct = (a, b) =>
  (a.productId?.companyName || "").localeCompare(
    b.productId?.companyName || ""
  ) || byProductName(a, b);

// items la irukkura oru value key (base / top / reaper) oda total
const sumValue = (items, key) =>
  items.reduce((total, stock) => total + Number(stock.values?.[key] || 0), 0);

function FinishedMaterialsoverallstock() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [stocks, setStocks] = useState([]);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [formData, setFormData] = useState({
    categoryId: "",
    productId: "",
  });

  const [editValues, setEditValues] = useState({});

  // table filters
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [loading, setLoading] = useState(false);
  const [productsLoading, setProductsLoading] = useState(false);

  const [toast, setToast] = useState({
    show: false,
    type: "",
    title: "",
    message: "",
  });

  const [deleteModal, setDeleteModal] = useState({
    show: false,
    id: null,
    name: "",
  });

  // --------------------------------------------------
  // Toast
  // --------------------------------------------------

  const showToast = (type, title, message) => {
    setToast({ show: true, type, title, message });

    setTimeout(() => {
      setToast({ show: false, type: "", title: "", message: "" });
    }, 3000);
  };

  // --------------------------------------------------
  // Get Categories
  // --------------------------------------------------

  const getCategories = async () => {
    try {
      const response = await api.get("/finished-materials");

      setCategories(response.data.data || []);
    } catch (error) {
      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message || "Failed to load categories."
      );
    }
  };

  // --------------------------------------------------
  // Get Products By Category (form ku)
  // --------------------------------------------------

  const getProductsByCategory = async (categoryId) => {
    if (!categoryId) {
      setProducts([]);
      return;
    }

    try {
      setProductsLoading(true);

      const response = await api.get(
        `/finished-material-products?categoryId=${categoryId}`
      );

      setProducts(response.data.data || []);
    } catch (error) {
      setProducts([]);

      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message || "Failed to load products."
      );
    } finally {
      setProductsLoading(false);
    }
  };

  // --------------------------------------------------
  // Get Overall Stocks
  // --------------------------------------------------

  const getOverallStocks = async () => {
    try {
      setLoading(true);

      const response = await api.get(OVERALL_STOCK_API);

      setStocks(response.data.data || []);
    } catch (error) {
      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message || "Failed to load overall stocks."
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // Initial Load
  // --------------------------------------------------

  useEffect(() => {
    getCategories();
    getOverallStocks();
  }, []);

  // --------------------------------------------------
  // Form: Category / Product Change
  // --------------------------------------------------

  const handleCategoryChange = async (e) => {
    const categoryId = e.target.value;

    setFormData({ categoryId, productId: "" });

    await getProductsByCategory(categoryId);
  };

  const handleProductChange = (e) => {
    setFormData((prev) => ({ ...prev, productId: e.target.value }));
  };

  // --------------------------------------------------
  // Add / Close Form
  // --------------------------------------------------

  const handleAdd = () => {
    setEditingId(null);
    setFormData({ categoryId: "", productId: "" });
    setProducts([]);
    setEditValues({});
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormData({ categoryId: "", productId: "" });
    setProducts([]);
    setEditValues({});
  };

  // --------------------------------------------------
  // Submit
  // --------------------------------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.categoryId) {
      return showToast("error", "Category Required", "Please select a category.");
    }

    if (!formData.productId) {
      return showToast("error", "Product Required", "Please select a product.");
    }

    try {
      setLoading(true);

      if (editingId) {
        await api.patch(`${OVERALL_STOCK_API}/${editingId}`, {
          values: editValues,
        });

        showToast(
          "success",
          "Stock Updated",
          "Overall stock updated successfully."
        );
      } else {
        await api.post(OVERALL_STOCK_API, {
          categoryId: formData.categoryId,
          productId: formData.productId,
        });

        showToast(
          "success",
          "Stock Created",
          "Overall stock created for all active locations."
        );
      }

      closeForm();

      await getOverallStocks();
    } catch (error) {
      showToast(
        "error",
        editingId ? "Update Failed" : "Create Failed",
        error.response?.data?.message || "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // Edit
  // --------------------------------------------------

  const handleEdit = async (stock) => {
    const categoryId = stock.categoryId?._id || stock.categoryId || "";

    setEditingId(stock._id);

    setFormData({
      categoryId,
      productId: stock.productId?._id || stock.productId || "",
    });

    setEditValues(
      stock.values ? Object.fromEntries(Object.entries(stock.values)) : {}
    );

    await getProductsByCategory(categoryId);

    setShowForm(true);
  };

  const handleValueChange = (key, value) => {
    setEditValues((prev) => ({
      ...prev,
      [key]: value === "" ? 0 : Number(value),
    }));
  };

  // --------------------------------------------------
  // Delete
  // --------------------------------------------------

  const openDeleteModal = (stock) => {
    setDeleteModal({
      show: true,
      id: stock._id,
      name: `${stock.productId?.name || "Product"} - ${
        stock.locationId?.name || "Location"
      }`,
    });
  };

  const handleDelete = async () => {
    try {
      setLoading(true);

      await api.delete(`${OVERALL_STOCK_API}/${deleteModal.id}`);

      setStocks((prev) => prev.filter((item) => item._id !== deleteModal.id));

      setDeleteModal({ show: false, id: null, name: "" });

      showToast(
        "success",
        "Stock Deleted",
        "Overall stock deleted successfully."
      );
    } catch (error) {
      setDeleteModal({ show: false, id: null, name: "" });

      showToast(
        "error",
        "Delete Failed",
        error.response?.data?.message || "Failed to delete overall stock."
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // Edit Values
  // --------------------------------------------------

  const normalizedValues = useMemo(
    () => Object.entries(editValues || {}),
    [editValues]
  );

  // ==================================================
  // FILTERS
  // ==================================================

  // Location options (stocks la irukkura locations)
  const locationOptions = useMemo(() => {
    const map = new Map();

    stocks.forEach((stock) => {
      const id = getId(stock.locationId);

      if (id && !map.has(id)) {
        map.set(id, stock.locationId?.name || "-");
      }
    });

    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [stocks]);

  // Product options (selected category ku mattum)
  const productOptions = useMemo(() => {
    const map = new Map();

    stocks.forEach((stock) => {
      if (
        filters.categoryId &&
        getId(stock.categoryId) !== filters.categoryId
      ) {
        return;
      }

      const id = getId(stock.productId);

      if (id && !map.has(id)) {
        map.set(id, stock.productId?.name || "-");
      }
    });

    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [stocks, filters.categoryId]);

  const filteredStocks = useMemo(
    () =>
      stocks.filter(
        (stock) =>
          (!filters.categoryId ||
            getId(stock.categoryId) === filters.categoryId) &&
          (!filters.productId ||
            getId(stock.productId) === filters.productId) &&
          (!filters.locationId ||
            getId(stock.locationId) === filters.locationId)
      ),
    [stocks, filters]
  );

  // Table, PDF, Excel moonrilum ore category-number order use pannuvom.
  const sortedFilteredStocks = useMemo(
    () =>
      [...filteredStocks].sort((a, b) => {
        const categoryCompare = compareCategoryNames(
          a.categoryId?.name || "-",
          b.categoryId?.name || "-"
        );

        return (
          categoryCompare ||
          (a.locationId?.name || "").localeCompare(b.locationId?.name || "") ||
          byProductName(a, b) ||
          (a.productId?.companyName || "").localeCompare(
            b.productId?.companyName || ""
          )
        );
      }),
    [filteredStocks]
  );

  const handleFilterChange = (name, value) => {
    setFilters((prev) => ({
      ...prev,
      [name]: value,
      // category maarina product reset
      ...(name === "categoryId" ? { productId: "" } : {}),
    }));
  };

  const hasActiveFilters = Object.values(filters).some(Boolean);

  // ==================================================
  // REPORT DATA (PDF + XLSX rendu ku common)
  // location -> category -> products (M CITY category mudhala)
  // ==================================================

  const buildReportGroups = () => {
    const byLocation = new Map();

    sortedFilteredStocks.forEach((stock) => {
      const locKey = getId(stock.locationId) || "none";

      if (!byLocation.has(locKey)) {
        byLocation.set(locKey, {
          name: stock.locationId?.name || "-",
          categories: new Map(),
        });
      }

      const loc = byLocation.get(locKey);
      const catKey = getId(stock.categoryId) || "none";

      if (!loc.categories.has(catKey)) {
        loc.categories.set(catKey, {
          name: stock.categoryId?.name || "-",
          items: [],
        });
      }

      loc.categories.get(catKey).items.push(stock);
    });

    return [...byLocation.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((loc) => ({
        name: loc.name,
        categories: [...loc.categories.values()]
          .sort((a, b) => compareCategoryNames(a.name, b.name))
          .map((cat) => ({
            name: cat.name,
            // base / top / reaper mathiri dynamic value keys
            valueKeys: [
              ...new Set(
                cat.items.flatMap((s) => Object.keys(s.values || {}))
              ),
            ],
            items: [...cat.items].sort(byCompanyThenProduct),
          })),
      }));
  };

  const getFilterNames = () => ({
    categoryName:
      categories.find((c) => c._id === filters.categoryId)?.name || "All",
    productName:
      productOptions.find((p) => p.id === filters.productId)?.name || "All",
    locationName:
      locationOptions.find((l) => l.id === filters.locationId)?.name || "All",
  });

  const getGeneratedOn = () =>
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const getFileDate = () => new Date().toLocaleDateString("en-CA");

  // ==================================================
  // PDF DOWNLOAD (location wise -> category wise)
  // ==================================================

  const handleDownloadPdf = () => {
    if (filteredStocks.length === 0) {
      return showToast("error", "No Data", "Download panna data illa.");
    }

    const { categoryName, productName, locationName } = getFilterNames();
    const groups = buildReportGroups();

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "pt",
      format: "a4",
    });

    const pageHeight = doc.internal.pageSize.getHeight();

    doc.setFontSize(16);
    doc.setFont(undefined, "bold");
    doc.text("Finished Materials Overall Stock", 40, 40);

    doc.setFontSize(10);
    doc.setFont(undefined, "normal");
    doc.text(
      `Category: ${categoryName}   |   Product: ${productName}   |   Location: ${locationName}`,
      40,
      60
    );
    doc.text(
      `Generated: ${getGeneratedOn()}   |   Records: ${filteredStocks.length}`,
      40,
      76
    );

    let cursorY = 100;

    const ensureSpace = (needed) => {
      if (cursorY + needed > pageHeight - 40) {
        doc.addPage();
        cursorY = 40;
      }
    };

    groups.forEach((loc, locIndex) => {
      // ovvoru location um puthu page la (first one page 1 la)
      if (locIndex > 0) {
        doc.addPage();
        cursorY = 40;
      }

      ensureSpace(40);
      doc.setFontSize(14);
      doc.setFont(undefined, "bold");
      doc.text(`Location: ${loc.name}`, 40, cursorY);
      cursorY += 16;

      loc.categories.forEach((cat) => {
        const { valueKeys, items } = cat;

        // M CITY category ku Company Name column venam
        const showCompany = !isMcityCategory(cat.name);

        const body = items.map((stock, index) => [
          index + 1,
          ...(showCompany ? [stock.productId?.companyName || "-"] : []),
          stock.productId?.name || "-",
          stock.locationId?.name || "-",
          ...valueKeys.map((key) => stock.values?.[key] ?? 0),
        ]);

        ensureSpace(80);

        doc.setFontSize(11);
        doc.setFont(undefined, "bold");
        doc.text(`Category: ${cat.name}`, 40, cursorY + 12);

        autoTable(doc, {
          startY: cursorY + 20,
          head: [
            [
              "S.No",
              ...(showCompany ? ["Company Name"] : []),
              "Product",
              "Location",
              ...valueKeys.map((key) => key.toUpperCase()),
            ],
          ],
          body,
          // table ku keela ovvoru column oda total
          foot: [
            [
              { content: "", colSpan: showCompany ? 4 : 3 },
              ...valueKeys.map((key) => sumValue(items, key)),
            ],
          ],
          showFoot: "lastPage",
          footStyles: { fillColor: [255, 255, 255], textColor: 20 },
          styles: { fontSize: 9 },
          headStyles: { fillColor: [30, 64, 175] },
          margin: { left: 40, right: 40 },
        });

        cursorY = doc.lastAutoTable.finalY + 24;
      });

      // neraya category irundha mattum location oda overall total
      if (loc.categories.length > 1) {
        const allItems = loc.categories.flatMap((cat) => cat.items);
        const allKeys = [
          ...new Set(loc.categories.flatMap((cat) => cat.valueKeys)),
        ];

        ensureSpace(60);

        autoTable(doc, {
          startY: cursorY,
          head: [["", ...allKeys.map((key) => `OVERALL ${key.toUpperCase()}`)]],
          body: [
            [
              `Overall Total: ${loc.name}`,
              ...allKeys.map((key) => sumValue(allItems, key)),
            ],
          ],
          styles: { fontSize: 10, fontStyle: "bold" },
          headStyles: { fillColor: [30, 64, 175] },
          margin: { left: 40, right: 40 },
        });

        cursorY = doc.lastAutoTable.finalY + 24;
      }
    });

    doc.save(`finished-materials-overall-stock-${getFileDate()}.pdf`);
  };

  // ==================================================
  // XLSX DOWNLOAD (location = oru sheet, category wise tables)
  // ==================================================

  const handleDownloadXlsx = () => {
    if (filteredStocks.length === 0) {
      return showToast("error", "No Data", "Download panna data illa.");
    }

    try {
      const { categoryName, productName, locationName } = getFilterNames();
      const groups = buildReportGroups();

      const workbook = XLSX.utils.book_new();
      const usedSheetNames = new Set();

      // Excel sheet name: max 31 chars, \ / ? * [ ] : not allowed, unique
      const makeSheetName = (name) => {
        const base =
          String(name || "Location")
            .replace(/[\/?*[\]:]/g, " ")
            .trim()
            .slice(0, 31) || "Location";

        let finalName = base;
        let counter = 2;

        while (usedSheetNames.has(finalName.toLowerCase())) {
          const suffix = ` (${counter++})`;
          finalName = base.slice(0, 31 - suffix.length) + suffix;
        }

        usedSheetNames.add(finalName.toLowerCase());
        return finalName;
      };

      groups.forEach((loc) => {
        // Ella categories kum common value columns (columns aligned ah irukka)
        const valueKeys = [
          ...new Set(loc.categories.flatMap((cat) => cat.valueKeys)),
        ];

        const colCount = 4 + valueKeys.length;

        const rows = [];
        const merges = [];

        // full-width merged row (title / heading / section label)
        const pushMerged = (text) => {
          rows.push([text]);
          merges.push({
            s: { r: rows.length - 1, c: 0 },
            e: { r: rows.length - 1, c: colCount - 1 },
          });
        };

        pushMerged("Finished Materials Overall Stock");
        pushMerged(
          `Category: ${categoryName}   |   Product: ${productName}   |   Location: ${locationName}`
        );
        pushMerged(
          `Generated: ${getGeneratedOn()}   |   Records: ${filteredStocks.length}`
        );
        rows.push([]);

        pushMerged(`Location: ${loc.name}`);
        rows.push([]);

        // total row: values adhanadhan column ku keela (A-D empty)
        const pushTotalRow = (items, keys, label = "") => {
          rows.push([
            label,
            "",
            "",
            "",
            ...valueKeys.map((key) =>
              keys.includes(key) ? sumValue(items, key) : ""
            ),
          ]);
        };

        loc.categories.forEach((cat) => {
          pushMerged(`Category: ${cat.name}`);

          // M CITY category ku Company Name column venam.
          // Value columns align aaga Product cell-ah B:C merge panrom.
          const showCompany = !isMcityCategory(cat.name);

          const pushTableRow = (cells) => {
            rows.push(cells);

            if (!showCompany) {
              merges.push({
                s: { r: rows.length - 1, c: 1 },
                e: { r: rows.length - 1, c: 2 },
              });
            }
          };

          pushTableRow([
            "S.No",
            showCompany ? "Company Name" : "Product",
            showCompany ? "Product" : "",
            "Location",
            ...valueKeys.map((key) => key.toUpperCase()),
          ]);

          cat.items.forEach((stock, index) => {
            pushTableRow([
              index + 1,
              showCompany
                ? stock.productId?.companyName || "-"
                : stock.productId?.name || "-",
              showCompany ? stock.productId?.name || "-" : "",
              stock.locationId?.name || "-",
              ...valueKeys.map((key) =>
                cat.valueKeys.includes(key) ? stock.values?.[key] ?? 0 : ""
              ),
            ]);
          });

          // oru blank row vittu column totals
          rows.push([]);
          pushTotalRow(cat.items, cat.valueKeys);

          // categories nadula oru blank row
          rows.push([]);
        });

        // neraya category irundha mattum location oda overall total
        if (loc.categories.length > 1) {
          pushTotalRow(
            loc.categories.flatMap((cat) => cat.items),
            valueKeys,
            `Overall Total: ${loc.name}`
          );
        }

        const sheet = XLSX.utils.aoa_to_sheet(rows);

        sheet["!merges"] = merges;
        sheet["!cols"] = [
          { wch: 8 },
          { wch: 26 },
          { wch: 32 },
          { wch: 22 },
          ...valueKeys.map(() => ({ wch: 14 })),
        ];

        XLSX.utils.book_append_sheet(workbook, sheet, makeSheetName(loc.name));
      });

      XLSX.writeFile(
        workbook,
        `finished-materials-overall-stock-${getFileDate()}.xlsx`
      );
    } catch (error) {
      console.error(error);
      showToast("error", "Download Failed", "Failed to generate Excel file.");
    }
  };

  // --------------------------------------------------
  // JSX
  // --------------------------------------------------

  return (
    <div className="finished-materials-layout">
      {/* Toast */}
      {toast.show && (
        <div className={`location-toast location-toast-${toast.type}`}>
          <div className="location-toast-icon">
            {toast.type === "success" ? (
              <CheckCircle size={21} />
            ) : (
              <AlertCircle size={21} />
            )}
          </div>

          <div className="location-toast-content">
            <strong>{toast.title}</strong>
            <span>{toast.message}</span>
          </div>

          <button
            type="button"
            className="location-toast-close"
            onClick={() =>
              setToast({ show: false, type: "", title: "", message: "" })
            }
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* Sidebar */}
      <Sidebar />

      <div className="finished-materials-main">
        {/* Header */}
        <Header />

        <main className="finished-materials-content">
          {/* Page Header */}
          <div className="page-header">
            <div>
              <h1>Finished Materials Overall Stock</h1>

              <p>Manage overall stock by category, product and location</p>
            </div>

            <button type="button" className="add-btn" onClick={handleAdd}>
              <Plus size={18} />
              Add Overall Stock
            </button>
          </div>

          {/* Form */}
          {showForm && (
            <div className="form-card">
              <div className="form-header">
                <h2>
                  {editingId ? "Edit Overall Stock" : "Add Overall Stock"}
                </h2>

                <button
                  type="button"
                  className="close-btn"
                  onClick={closeForm}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="form-grid">
                  {/* Category */}
                  <div className="form-group">
                    <label>
                      Category <span>*</span>
                    </label>

                    <select
                      value={formData.categoryId}
                      onChange={handleCategoryChange}
                      disabled={!!editingId}
                    >
                      <option value="">Select category</option>

                      {categories.map((category) => (
                        <option key={category._id} value={category._id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Product */}
                  <div className="form-group">
                    <label>
                      Product Name <span>*</span>
                    </label>

                    <select
                      value={formData.productId}
                      onChange={handleProductChange}
                      disabled={
                        !formData.categoryId || productsLoading || !!editingId
                      }
                    >
                      <option value="">
                        {productsLoading
                          ? "Loading products..."
                          : !formData.categoryId
                          ? "Select category first"
                          : "Select product"}
                      </option>

                      {products.map((product) => (
                        <option key={product._id} value={product._id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Edit Values */}
                {editingId && normalizedValues.length > 0 && (
                  <div className="form-grid">
                    {normalizedValues.map(([key, value]) => (
                      <div className="form-group" key={key}>
                        <label>{key}</label>

                        <input
                          type="number"
                          value={value ?? 0}
                          onChange={(e) =>
                            handleValueChange(key, e.target.value)
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Form Actions */}
                <div className="form-actions">
                  <button
                    type="button"
                    className="cancel-btn"
                    onClick={closeForm}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="save-btn"
                    disabled={loading}
                  >
                    {editingId ? "Update Stock" : "Create Stock"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ================= FILTERS ================= */}
          <div className="filter-card">
            <div className="filter-group">
              <label htmlFor="filter-category">Category</label>

              <select
                id="filter-category"
                value={filters.categoryId}
                onChange={(e) =>
                  handleFilterChange("categoryId", e.target.value)
                }
              >
                <option value="">All Categories</option>

                {categories.map((category) => (
                  <option key={category._id} value={category._id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-group">
              <label htmlFor="filter-product">Product Name</label>

              <select
                id="filter-product"
                value={filters.productId}
                onChange={(e) =>
                  handleFilterChange("productId", e.target.value)
                }
              >
                <option value="">All Products</option>

                {productOptions.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-group">
              <label htmlFor="filter-location">Location</label>

              <select
                id="filter-location"
                value={filters.locationId}
                onChange={(e) =>
                  handleFilterChange("locationId", e.target.value)
                }
              >
                <option value="">All Locations</option>

                {locationOptions.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-actions">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => setFilters(EMPTY_FILTERS)}
                >
                  <X size={16} />
                  Clear
                </button>
              )}

              <button
                type="button"
                className="download-btn"
                onClick={handleDownloadPdf}
                disabled={filteredStocks.length === 0}
              >
                <Download size={16} />
                Download PDF
              </button>

              <button
                type="button"
                className="download-btn"
                onClick={handleDownloadXlsx}
                disabled={filteredStocks.length === 0}
              >
                <FileSpreadsheet size={16} />
                Download Excel
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="table-card">
            <div className="table-header">
              <div>
                <h2>Overall Stock</h2>

                <span>
                  {hasActiveFilters
                    ? `${filteredStocks.length} of ${stocks.length} records`
                    : `${stocks.length} records`}
                </span>
              </div>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Category</th>
                    <th>Company Name 55</th>
                    <th>Product</th>
                    <th>Location</th>
                    <th>Values</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {/* Loading */}
                  {loading && stocks.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="empty-row">
                        Loading...
                      </td>
                    </tr>
                  ) : sortedFilteredStocks.length > 0 ? (
                    sortedFilteredStocks.map((stock, index) => (
                      <tr key={stock._id}>
                        <td>{index + 1}</td>

                        <td>{stock.categoryId?.name || "-"}</td>

                        <td>{stock.productId?.companyName || "-"}</td>

                        <td>
                          <strong>{stock.productId?.name || "-"}</strong>
                        </td>

                        <td>{stock.locationId?.name || "-"}</td>

                        <td>
                          {Object.entries(stock.values || {}).map(
                            ([key, value]) => (
                              <div key={key}>
                                <strong>{key}:</strong> {String(value)}
                              </div>
                            )
                          )}
                        </td>

                        <td>
                          <div className="action-buttons">
                            <button
                              type="button"
                              className="edit-btn"
                              onClick={() => handleEdit(stock)}
                              title="Edit"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              className="delete-btn"
                              onClick={() => openDeleteModal(stock)}
                              title="Delete"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="7" className="empty-row">
                        {hasActiveFilters
                          ? "Indha filter ku data illa"
                          : "No overall stock found"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {/* Delete Modal */}
      {deleteModal.show && (
        <div
          className="delete-modal-overlay"
          onClick={() =>
            !loading && setDeleteModal({ show: false, id: null, name: "" })
          }
        >
          <div
            className="delete-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-modal-icon">
              <Trash2 size={25} />
            </div>

            <div className="delete-modal-content">
              <h3>Delete Overall Stock?</h3>

              <p>
                Are you sure you want to delete{" "}
                <strong>{deleteModal.name}</strong>?
              </p>

              <span>This action cannot be undone.</span>
            </div>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="delete-cancel-btn"
                onClick={() =>
                  !loading &&
                  setDeleteModal({ show: false, id: null, name: "" })
                }
              >
                Cancel
              </button>

              <button
                type="button"
                className="delete-confirm-btn"
                onClick={handleDelete}
                disabled={loading}
              >
                <Trash2 size={16} />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default FinishedMaterialsoverallstock;
