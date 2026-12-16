import { useEffect, useState } from "react";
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

import "./FinishedMaterialsFiled.css";

function FinishedMaterialsFiled() {
  const [showForm, setShowForm] = useState(false);
  const [categoryFields, setCategoryFields] = useState([]);
  const [categories, setCategories] = useState([]);
  const [finishedMaterialProducts, setFinishedMaterialProducts] = useState([]);

  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    categoryId: "",
    fieldName: "",
  });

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

  // AMOUNT MANAGEMENT
  const [activeTab, setActiveTab] = useState("amountDetails");
  const [amounts, setAmounts] = useState([]);
  const [amountCategoryFilter, setAmountCategoryFilter] = useState("all");
  const [showAmountForm, setShowAmountForm] = useState(false);
  const [amountEditingId, setAmountEditingId] = useState(null);
  const [amountFormData, setAmountFormData] = useState({
    mainCategoryId: "",
    categoryId: "",
    fieldNameId: "",
    amount: "",
  });
  const [categorySearch, setCategorySearch] = useState("");
  const [showCategoryOptions, setShowCategoryOptions] = useState(false);
  const [amountDeleteModal, setAmountDeleteModal] = useState({
    show: false,
    id: null,
    name: "",
  });

  const showToast = (type, title, message) => {
    setToast({
      show: true,
      type,
      title,
      message,
    });

    setTimeout(() => {
      setToast({
        show: false,
        type: "",
        title: "",
        message: "",
      });
    }, 3000);
  };

  const closeToast = () => {
    setToast({
      show: false,
      type: "",
      title: "",
      message: "",
    });
  };

  // GET FINISHED MATERIAL CATEGORIES
  const getCategories = async () => {
    try {
      // Same GET API used by the Finished Materials Field page.
      // This API returns the configured categories such as KAMAZ and JB/KB.
      const response = await api.get("/finished-materials");
      const categoryList = Array.isArray(response.data?.data)
        ? response.data.data
        : Array.isArray(response.data)
          ? response.data
          : [];
      setCategories(categoryList);
    } catch (error) {
      console.error("Get finished material categories error:", error);

      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message ||
          "Failed to load finished material categories."
      );
    }
  };

  // GET FINISHED MATERIAL PRODUCTS (used by Amount Category dropdown)
  const getFinishedMaterialProducts = async () => {
    try {
      const response = await api.get("/finished-material-products");
      const productList = Array.isArray(response.data?.data)
        ? response.data.data
        : [];
      setFinishedMaterialProducts(productList.filter((item) => item.isActive !== false));
    } catch (error) {
      console.error("Get finished material products error:", error);
      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message ||
          "Failed to load finished material products."
      );
    }
  };

  // GET ALL CATEGORY FIELDS
  const getCategoryFields = async () => {
    try {
      setLoading(true);

      const response = await api.get("/category-fields");

      setCategoryFields(response.data.data || []);
    } catch (error) {
      console.error("Get category fields error:", error);

      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message ||
          "Failed to load category fields."
      );
    } finally {
      setLoading(false);
    }
  };

  // GET ALL AMOUNTS
  const getAmounts = async () => {
    try {
      setLoading(true);
      const response = await api.get("/amounts");
      setAmounts(response.data.data || []);
    } catch (error) {
      console.error("Get amounts error:", error);
      showToast(
        "error",
        "Load Failed",
        error.response?.data?.message || "Failed to load amounts."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getCategories();
    getFinishedMaterialProducts();
    getCategoryFields();
    getAmounts();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // CREATE / UPDATE
  const handleSubmit = async (e) => {
    e.preventDefault();

    const categoryId = formData.categoryId.trim();
    const fieldName = formData.fieldName.trim();

    if (!categoryId) {
      showToast(
        "error",
        "Category Required",
        "Please select a category."
      );
      return;
    }

    if (!fieldName) {
      showToast(
        "error",
        "Field Name Required",
        "Please enter a field name."
      );
      return;
    }

    try {
      setLoading(true);

      if (editingId) {
        const currentField = categoryFields.find(
          (item) => item._id === editingId
        );

        const response = await api.patch(
          `/category-fields/${editingId}`,
          {
            key: fieldName.toLowerCase(),
            label: fieldName,
            type: currentField?.type || "number",
            order: currentField?.order || 1,
          }
        );

        setCategoryFields((prev) =>
          prev.map((item) =>
            item._id === editingId
              ? response.data.data
              : item
          )
        );

        showToast(
          "success",
          "Field Updated",
          "Category field updated successfully."
        );
      } else {
        const categoryFieldCount = categoryFields.filter(
          (item) =>
            String(item.categoryId?._id || item.categoryId || item.category?._id || item.category) ===
            String(categoryId)
        ).length;

        const response = await api.post(
          "/category-fields",
          {
            categoryId,
            key: fieldName.toLowerCase(),
            label: fieldName,
            type: "number",
            order: categoryFieldCount + 1,
          }
        );

        setCategoryFields((prev) => [
          ...prev,
          response.data.data,
        ]);

        showToast(
          "success",
          "Field Created",
          "Category field created successfully."
        );
      }

      setFormData({
        categoryId: "",
        fieldName: "",
      });

      setEditingId(null);
      setShowForm(false);
    } catch (error) {
      console.error("Save category field error:", error);

      showToast(
        "error",
        "Save Failed",
        error.response?.data?.message ||
          "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAddField = () => {
    setFormData({
      categoryId: "",
      fieldName: "",
    });

    setEditingId(null);
    setShowForm(true);
  };

  const handleEdit = (item) => {
    setFormData({
      categoryId:
        item.categoryId?._id ||
        item.categoryId ||
        item.category?._id ||
        item.category ||
        "",
      fieldName: item.key || item.fieldName || "",
    });

    setEditingId(item._id);
    setShowForm(true);
  };

  const openDeleteModal = (item) => {
    setDeleteModal({
      show: true,
      id: item._id,
      name: item.key || item.fieldName || "",
    });
  };

  // DELETE
  const handleDelete = async () => {
    try {
      setLoading(true);

      await api.delete(
        `/category-fields/${deleteModal.id}`
      );

      setCategoryFields((prev) =>
        prev.filter(
          (item) => item._id !== deleteModal.id
        )
      );

      setDeleteModal({
        show: false,
        id: null,
        name: "",
      });

      showToast(
        "success",
        "Field Deleted",
        "Category field deleted successfully."
      );
    } catch (error) {
      console.error("Delete category field error:", error);

      setDeleteModal({
        show: false,
        id: null,
        name: "",
      });

      showToast(
        "error",
        "Delete Failed",
        error.response?.data?.message ||
          "Failed to delete category field."
      );
    } finally {
      setLoading(false);
    }
  };

  const closeDeleteModal = () => {
    setDeleteModal({
      show: false,
      id: null,
      name: "",
    });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);

    setFormData({
      categoryId: "",
      fieldName: "",
    });
  };

  // =========================
  // AMOUNT MANAGEMENT
  // =========================

  const handleAmountChange = (e) => {
    const { name, value } = e.target;

    setAmountFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "categoryId" ? { fieldNameId: "" } : {}),
    }));
  };

  // Main Category comes from GET /finished-materials.
  // Category options are products belonging to the selected Main Category.
  const selectedMainCategory = categories.find(
    (category) =>
      String(category._id) === String(amountFormData.mainCategoryId)
  );

  const amountCategoryOptions = amountFormData.mainCategoryId
    ? finishedMaterialProducts.filter((product) => {
        const parentCategoryId =
          product.categoryId?._id ||
          product.categoryId?.id ||
          product.categoryId;

        return (
          String(parentCategoryId) === String(amountFormData.mainCategoryId) &&
          product.isActive !== false
        );
      })
    : [];

  const filteredAmountCategoryOptions = amountCategoryOptions.filter((product) =>
    String(product.name || "")
      .toLowerCase()
      .includes(categorySearch.toLowerCase().trim())
  );

  const handleMainCategoryChange = (e) => {
    const mainCategoryId = e.target.value;

    setAmountFormData((prev) => ({
      ...prev,
      mainCategoryId,
      categoryId: "",
      fieldNameId: "",
    }));

    setCategorySearch("");
    setShowCategoryOptions(false);
  };

  const handleAmountCategorySelect = (product) => {
    setAmountFormData((prev) => ({
      ...prev,
      categoryId: product._id,
      fieldNameId: "",
    }));
    setCategorySearch(product.name || "");
    setShowCategoryOptions(false);
  };

  const selectedAmountCategory = finishedMaterialProducts.find(
    (product) => String(product._id) === String(amountFormData.categoryId)
  );

  // Field definitions are linked to the selected Main Category.
  const selectedParentCategoryId = amountFormData.mainCategoryId;

  const amountCategoryFields = selectedParentCategoryId
    ? categoryFields.filter((item) => {
        const fieldCategoryId =
          item.categoryId?._id ||
          item.categoryId ||
          item.category?._id ||
          item.category;

        return String(fieldCategoryId) === String(selectedParentCategoryId);
      })
    : [];

  const handleAddAmount = () => {
    setAmountFormData({
      mainCategoryId: "",
      categoryId: "",
      fieldNameId: "",
      amount: "",
    });
    setCategorySearch("");
    setShowCategoryOptions(false);
    setAmountEditingId(null);
    setShowAmountForm(true);
  };

  const closeAmountForm = () => {
    setShowAmountForm(false);
    setAmountEditingId(null);
    setAmountFormData({
      mainCategoryId: "",
      categoryId: "",
      fieldNameId: "",
      amount: "",
    });
    setCategorySearch("");
    setShowCategoryOptions(false);
  };

  const handleAmountSubmit = async (e) => {
    e.preventDefault();

    const categoryId = amountFormData.categoryId;
    const fieldNameId = amountFormData.fieldNameId;
    const amountValue = amountFormData.amount;

    if (!amountFormData.mainCategoryId || !categoryId || !fieldNameId || amountValue === "") {
      showToast("error", "Required Fields", "Please fill all required fields.");
      return;
    }

    // Keep the exact text entered by the user (for example, "57.20").
    // Do not convert it to Number before sending the request.
    const trimmedAmount = amountValue.trim();
    if (!/^\d+(\.\d+)?$/.test(trimmedAmount)) {
      showToast("error", "Invalid Amount", "Enter a valid amount.");
      return;
    }

    try {
      setLoading(true);
      // Send ObjectIds and the amount exactly as entered.
      const payload = {
        categoryId,
        fieldNameId,
        amount: trimmedAmount,
      };

      if (amountEditingId) {
        await api.patch(`/amounts/${amountEditingId}`, payload);
        showToast("success", "Amount Updated", "Amount updated successfully.");
      } else {
        await api.post("/amounts", payload);
        showToast("success", "Amount Created", "Amount created successfully.");
      }

      closeAmountForm();
      await getAmounts();
    } catch (error) {
      console.error("Save amount error:", error);
      showToast(
        "error",
        "Save Failed",
        error.response?.data?.message || "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAmountEdit = (item) => {
    const categoryId =
      item.categoryId?._id || item.categoryId || "";

    const fieldNameId =
      item.fieldNameId?._id || item.fieldNameId || "";

    const selectedCategoryName =
      item.categoryId?.name ||
      amountCategoryOptions.find(
        (product) => String(product._id) === String(categoryId)
      )?.name ||
      "";

    const selectedProduct = finishedMaterialProducts.find(
      (product) => String(product._id) === String(categoryId)
    );

    const mainCategoryId =
      selectedProduct?.categoryId?._id ||
      selectedProduct?.categoryId?.id ||
      selectedProduct?.categoryId ||
      "";

    setAmountFormData({
      mainCategoryId: String(mainCategoryId),
      categoryId: String(categoryId),
      fieldNameId: String(fieldNameId),
      amount: getAmountValue(item.amount),
    });
    setCategorySearch(selectedCategoryName);
    setShowCategoryOptions(false);
    setAmountEditingId(item._id);
    setShowAmountForm(true);
  };

  const openAmountDeleteModal = (item) => {
    setAmountDeleteModal({
      show: true,
      id: item._id,
      name: `${getAmountCategoryName(item)} - ${getAmountFieldName(item)}`,
    });
  };

  const closeAmountDeleteModal = () => {
    setAmountDeleteModal({ show: false, id: null, name: "" });
  };

  const handleAmountDelete = async () => {
    try {
      setLoading(true);
      await api.delete(`/amounts/${amountDeleteModal.id}`);
      closeAmountDeleteModal();
      showToast("success", "Amount Deleted", "Amount deactivated successfully.");
      await getAmounts();
    } catch (error) {
      console.error("Delete amount error:", error);
      closeAmountDeleteModal();
      showToast(
        "error",
        "Delete Failed",
        error.response?.data?.message || "Failed to delete amount."
      );
    } finally {
      setLoading(false);
    }
  };

  const getAmountCategoryName = (item) => {
    const categoryId = item.categoryId?._id || item.categoryId;
    return (
      item.categoryId?.name ||
      amountCategoryOptions.find(
        (product) => String(product._id) === String(categoryId)
      )?.name ||
      item.category ||
      "-"
    );
  };

  // Category filter options for the Amount Details table
  const amountTableCategoryOptions = [
    ...new Map(
      amounts
        .filter((item) => item.isActive !== false)
        .map((item) => {
          const id = item.categoryId?._id || item.categoryId || "";
          const name = item.categoryId?.name || item.category || "";
          return [String(id), { id: String(id), name }];
        })
        .filter(([id, option]) => id && option.name)
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));

  // Sort Amount Details using the number inside the category name parentheses.
  // Example: KAMAZ(1), FEBI(4), PAYMASTER(5) => 1, 4, 5.
  const getCategorySortNumber = (item) => {
    const categoryName = getAmountCategoryName(item);
    const match = String(categoryName).match(/\((\d+)\)\s*$/);

    return match ? Number(match[1]) : -1;
  };

  const filteredAmounts = amounts
    .filter((item) => {
      if (item.isActive === false) return false;

      if (amountCategoryFilter === "all") return true;

      const itemCategoryId = item.categoryId?._id || item.categoryId || "";
      return String(itemCategoryId) === String(amountCategoryFilter);
    })
    .sort((a, b) => {
      const numberDifference =
        getCategorySortNumber(a) - getCategorySortNumber(b);

      if (numberDifference !== 0) return numberDifference;

      // If the bracket numbers are equal or missing, sort by category name.
      return getAmountCategoryName(a).localeCompare(getAmountCategoryName(b));
    });

  const getAmountFieldName = (item) => {
    return (
      item.fieldNameId?.label ||
      item.fieldNameId?.key ||
      item.fieldNameId?.fieldName ||
      item.fieldNameId?.name ||
      item.fieldName ||
      "-"
    );
  };

  // Convert MongoDB Decimal128 JSON values into display/edit strings.
  const getAmountValue = (amount) => {
    if (amount && typeof amount === "object") {
      return amount.$numberDecimal ?? amount.toString?.() ?? "";
    }

    return amount === undefined || amount === null
      ? ""
      : String(amount);
  };

  const getCategoryName = (item) => {
    return (
      item.categoryId?.name ||
      item.category?.name ||
      categories.find(
        (category) =>
          category._id ===
          (item.categoryId || item.category)
      )?.name ||
      "-"
    );
  };

  // =========================
  // EXPORT HELPERS (PDF / EXCEL)
  // =========================

  const getTodayKey = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const getAmountFilterLabel = () => {
    if (amountCategoryFilter === "all") return "All Categories";

    return (
      amountTableCategoryOptions.find(
        (category) => category.id === String(amountCategoryFilter)
      )?.name || "-"
    );
  };

  // ---------- AMOUNT DETAILS ----------

  const handleDownloadAmountPDF = () => {
    if (filteredAmounts.length === 0) {
      alert("No records to export.");
      return;
    }

    const doc = new jsPDF({
      orientation: "portrait",
      unit: "pt",
      format: "a4",
    });

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("Amount Details Report", 40, 40);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Category: ${getAmountFilterLabel()}`, 40, 60);
    doc.text(`Total Records: ${filteredAmounts.length}`, 40, 75);
    doc.text(`Date: ${getTodayKey()}`, 40, 90);

    const rows = filteredAmounts.map((item, index) => [
      index + 1,
      getAmountCategoryName(item),
      getAmountFieldName(item),
      getAmountValue(item.amount),
    ]);

    autoTable(doc, {
      startY: 105,
      head: [["S.No", "Category", "Field Name", "Amount (Rs.)"]],
      body: rows,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [23, 23, 23], textColor: 255 },
      columnStyles: {
        0: { cellWidth: 45 },
        3: { halign: "right" },
      },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.text(
          `Page ${data.pageNumber}`,
          doc.internal.pageSize.getWidth() - 70,
          doc.internal.pageSize.getHeight() - 20
        );
      },
    });

    doc.save(`amount-details_${getTodayKey()}.pdf`);
  };

  const handleDownloadAmountExcel = () => {
    if (filteredAmounts.length === 0) {
      alert("No records to export.");
      return;
    }

    const header = ["S.No", "Category", "Field Name", "Amount (Rs.)"];

    const rows = filteredAmounts.map((item, index) => {
      const rawAmount = getAmountValue(item.amount);
      const numericAmount = Number(rawAmount);

      return [
        index + 1,
        getAmountCategoryName(item),
        getAmountFieldName(item),
        rawAmount !== "" && Number.isFinite(numericAmount)
          ? numericAmount
          : rawAmount,
      ];
    });

    const sheetData = [
      ["Amount Details Report"],
      [`Category: ${getAmountFilterLabel()}`],
      [`Total Records: ${filteredAmounts.length}`],
      [`Date: ${getTodayKey()}`],
      [],
      header,
      ...rows,
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

    worksheet["!cols"] = [{ wch: 8 }, { wch: 28 }, { wch: 28 }, { wch: 16 }];
    worksheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Amount Details");

    XLSX.writeFile(workbook, `amount-details_${getTodayKey()}.xlsx`);
  };

  // ---------- FINISHED MATERIALS FIELDS ----------

  const handleDownloadFieldsPDF = () => {
    if (categoryFields.length === 0) {
      alert("No records to export.");
      return;
    }

    const doc = new jsPDF({
      orientation: "portrait",
      unit: "pt",
      format: "a4",
    });

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("Finished Materials Field Report", 40, 40);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Total Fields: ${categoryFields.length}`, 40, 60);
    doc.text(`Date: ${getTodayKey()}`, 40, 75);

    const rows = categoryFields.map((item, index) => [
      index + 1,
      getCategoryName(item),
      item.key || item.fieldName || "-",
    ]);

    autoTable(doc, {
      startY: 90,
      head: [["S.No", "Category", "Field Name"]],
      body: rows,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [23, 23, 23], textColor: 255 },
      columnStyles: {
        0: { cellWidth: 45 },
      },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.text(
          `Page ${data.pageNumber}`,
          doc.internal.pageSize.getWidth() - 70,
          doc.internal.pageSize.getHeight() - 20
        );
      },
    });

    doc.save(`finished-materials-fields_${getTodayKey()}.pdf`);
  };

  const handleDownloadFieldsExcel = () => {
    if (categoryFields.length === 0) {
      alert("No records to export.");
      return;
    }

    const header = ["S.No", "Category", "Field Name"];

    const rows = categoryFields.map((item, index) => [
      index + 1,
      getCategoryName(item),
      item.key || item.fieldName || "-",
    ]);

    const sheetData = [
      ["Finished Materials Field Report"],
      [`Total Fields: ${categoryFields.length}`],
      [`Date: ${getTodayKey()}`],
      [],
      header,
      ...rows,
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

    worksheet["!cols"] = [{ wch: 8 }, { wch: 28 }, { wch: 28 }];
    worksheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Category Fields");

    XLSX.writeFile(workbook, `finished-materials-fields_${getTodayKey()}.xlsx`);
  };

  return (
    <div className="finished-materials-layout">
      {toast.show && (
        <div
          className={`location-toast location-toast-${toast.type}`}
        >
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
            onClick={closeToast}
            aria-label="Close notification"
          >
            <X size={17} />
          </button>
        </div>
      )}

      <Sidebar />

      <div className="finished-materials-main">
        <Header />

        <main className="finished-materials-content">
          <div className="page-header">
            <div>
              <h1>Amount Management</h1>
              <p>Manage amounts and finished material category fields</p>
            </div>

            {activeTab === "amountDetails" ? (
              <button
                type="button"
                className="add-btn"
                onClick={handleAddAmount}
              >
                <Plus size={18} />
                Add Amount
              </button>
            ) : (
              <button
                type="button"
                className="add-btn"
                onClick={handleAddField}
              >
                <Plus size={18} />
                Add Field
              </button>
            )}
          </div>

          <div className="amount-management-tabs">
            <button
              type="button"
              className={activeTab === "amountDetails" ? "amount-tab active" : "amount-tab"}
              onClick={() => {
                setActiveTab("amountDetails");
                setShowForm(false);
                setShowAmountForm(false);
              }}
            >
              Amount Details
            </button>

            <button
              type="button"
              className={activeTab === "finishedFields" ? "amount-tab active" : "amount-tab"}
              onClick={() => {
                setActiveTab("finishedFields");
                setShowForm(false);
                setShowAmountForm(false);
              }}
            >
              Finished Materials Field
            </button>
          </div>

          {activeTab === "amountDetails" && showAmountForm && (
            <div className="form-card">
              <div className="form-header">
                <h2>{amountEditingId ? "Edit Amount" : "Add Amount"}</h2>
                <button
                  type="button"
                  className="close-btn"
                  onClick={closeAmountForm}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleAmountSubmit}>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Main Category <span>*</span></label>
                    <select
                      name="mainCategoryId"
                      value={amountFormData.mainCategoryId}
                      onChange={handleMainCategoryChange}
                      required
                    >
                      <option value="">Select main category</option>
                      {categories.map((category) => (
                        <option key={category._id} value={category._id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Category <span>*</span></label>
                    <div className="amount-category-search" style={{ position: "relative" }}>
                      <input
                        type="text"
                        value={categorySearch}
                        onChange={(e) => {
                          setCategorySearch(e.target.value);
                          setShowCategoryOptions(true);
                          setAmountFormData((prev) => ({
                            ...prev,
                            categoryId: "",
                            fieldNameId: "",
                          }));
                        }}
                        onFocus={() => setShowCategoryOptions(true)}
                        placeholder={
                          amountFormData.mainCategoryId
                            ? "Search category..."
                            : "Select main category first"
                        }
                        autoComplete="off"
                        disabled={!amountFormData.mainCategoryId}
                        required={!amountFormData.categoryId}
                      />

                      {showCategoryOptions && (
                        <div
                          className="amount-category-options"
                          style={{
                            position: "absolute",
                            top: "100%",
                            left: 0,
                            right: 0,
                            zIndex: 20,
                            maxHeight: "220px",
                            overflowY: "auto",
                            background: "#fff",
                            border: "1px solid #d1d5db",
                            borderRadius: "8px",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
                          }}
                        >
                          {filteredAmountCategoryOptions.length > 0 ? (
                            filteredAmountCategoryOptions.map((product) => (
                              <button
                                key={product._id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleAmountCategorySelect(product)}
                                style={{
                                  display: "block",
                                  width: "100%",
                                  padding: "10px 12px",
                                  textAlign: "left",
                                  border: "none",
                                  background:
                                    String(product._id) === String(amountFormData.categoryId)
                                      ? "#eff6ff"
                                      : "#fff",
                                  cursor: "pointer",
                                }}
                              >
                                {product.name}
                              </button>
                            ))
                          ) : (
                            <div style={{ padding: "10px 12px", color: "#6b7280" }}>
                              {amountFormData.mainCategoryId
                                ? "No categories found"
                                : "Select main category first"}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Field Name <span>*</span></label>
                    <select
                      name="fieldNameId"
                      value={amountFormData.fieldNameId}
                      onChange={handleAmountChange}
                      disabled={!amountFormData.categoryId || amountCategoryFields.length === 0}
                      required
                    >
                      <option value="">
                        {!amountFormData.categoryId
                          ? "Select category first"
                          : amountCategoryFields.length === 0
                            ? "No fields available"
                            : "Select field name"}
                      </option>
                      {amountCategoryFields.map((field) => {
                        const fieldLabel =
                          field.label || field.fieldName || field.key;
                        return (
                          <option key={field._id} value={field._id}>
                            {fieldLabel}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Amount (₹) <span>*</span></label>
                    <input
                      type="text"
                      inputMode="decimal"
                      name="amount"
                      value={amountFormData.amount}
                      onChange={handleAmountChange}
                      placeholder="Enter amount"
                      required
                    />
                  </div>
                </div>

                <div className="form-actions">
                  <button type="button" className="cancel-btn" onClick={closeAmountForm}>
                    Cancel
                  </button>
                  <button type="submit" className="save-btn" disabled={loading}>
                    {amountEditingId ? "Update Amount" : "Save Amount"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === "amountDetails" && (
            <div className="table-card">
              <div className="table-header">
                <div>
                  <h2>Amount Details</h2>
                  <span>{filteredAmounts.length} amounts</span>
                </div>

                <div className="export-header-actions">
                  <div className="form-group" style={{ minWidth: "220px", marginBottom: 0 }}>
                    <label htmlFor="amount-category-filter">Filter by Category</label>
                    <select
                      id="amount-category-filter"
                      value={amountCategoryFilter}
                      onChange={(e) => setAmountCategoryFilter(e.target.value)}
                    >
                      <option value="all">All Categories</option>
                      {amountTableCategoryOptions.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="export-pdf-btn"
                    onClick={handleDownloadAmountPDF}
                    title="Download PDF"
                    disabled={loading || filteredAmounts.length === 0}
                  >
                    <Download size={17} />
                    PDF
                  </button>

                  <button
                    type="button"
                    className="export-xlsx-btn"
                    onClick={handleDownloadAmountExcel}
                    title="Download Excel"
                    disabled={loading || filteredAmounts.length === 0}
                  >
                    <FileSpreadsheet size={17} />
                    Excel
                  </button>
                </div>
              </div>

              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>S.No</th>
                      <th>Category</th>
                      <th>Field Name</th>
                      <th>Amount (₹)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && amounts.length === 0 ? (
                      <tr><td colSpan="5" className="empty-row">Loading...</td></tr>
                    ) : filteredAmounts.length > 0 ? (
                      filteredAmounts.map((item, index) => (
                          <tr key={item._id}>
                            <td>{index + 1}</td>
                            <td><strong>{getAmountCategoryName(item)}</strong></td>
                            <td>{getAmountFieldName(item)}</td>
                            <td>₹{getAmountValue(item.amount)}</td>
                            <td>
                              <div className="action-buttons">
                                <button
                                  type="button"
                                  className="edit-btn"
                                  onClick={() => handleAmountEdit(item)}
                                  title="Edit"
                                >
                                  <Pencil size={16} />
                                </button>
                                <button
                                  type="button"
                                  className="delete-btn"
                                  onClick={() => openAmountDeleteModal(item)}
                                  title="Delete"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                    ) : (
                      <tr><td colSpan="5" className="empty-row">No amount details found</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "finishedFields" && (
            <>
          {showForm && (
            <div className="form-card">
              <div className="form-header">
                <h2>
                  {editingId
                    ? "Edit Field"
                    : "Add Field"}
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
                  <div className="form-group">
                    <label>
                      Category <span>*</span>
                    </label>

                    <select
                      name="categoryId"
                      value={formData.categoryId}
                      onChange={handleChange}
                      disabled={!!editingId}
                    >
                      <option value="">
                        Select category
                      </option>

                      {categories.map((category) => (
                        <option
                          key={category._id}
                          value={category._id}
                        >
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>
                      Field Name <span>*</span>
                    </label>

                    <input
                      type="text"
                      name="fieldName"
                      value={formData.fieldName}
                      onChange={handleChange}
                      placeholder="Enter field name"
                    />
                  </div>
                </div>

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
                    {editingId
                      ? "Update Field"
                      : "Save Field"}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="table-card">
            <div className="table-header">
              <div>
                <h2>All Category Fields</h2>

                <span>
                  {categoryFields.length} fields
                </span>
              </div>

              <div className="export-header-actions">
                <button
                  type="button"
                  className="export-pdf-btn"
                  onClick={handleDownloadFieldsPDF}
                  title="Download PDF"
                  disabled={loading || categoryFields.length === 0}
                >
                  <Download size={17} />
                  PDF
                </button>

                <button
                  type="button"
                  className="export-xlsx-btn"
                  onClick={handleDownloadFieldsExcel}
                  title="Download Excel"
                  disabled={loading || categoryFields.length === 0}
                >
                  <FileSpreadsheet size={17} />
                  Excel
                </button>
              </div>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Category</th>
                    <th>Field Name</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loading && categoryFields.length === 0 ? (
                    <tr>
                      <td
                        colSpan="4"
                        className="empty-row"
                      >
                        Loading...
                      </td>
                    </tr>
                  ) : categoryFields.length > 0 ? (
                    categoryFields.map((item, index) => (
                      <tr key={item._id}>
                        <td>{index + 1}</td>

                        <td>
                          {getCategoryName(item)}
                        </td>

                        <td>
                          <strong>
                            {item.key ||
                              item.fieldName ||
                              "-"}
                          </strong>
                        </td>

                        <td>
                          <div className="action-buttons">
                            <button
                              type="button"
                              className="edit-btn"
                              onClick={() =>
                                handleEdit(item)
                              }
                              title="Edit"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              className="delete-btn"
                              onClick={() =>
                                openDeleteModal(item)
                              }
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
                      <td
                        colSpan="4"
                        className="empty-row"
                      >
                        No category fields found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
            </>
          )}
        </main>
      </div>

      {amountDeleteModal.show && (
        <div className="delete-modal-overlay" onClick={closeAmountDeleteModal}>
          <div className="delete-modal" onClick={(event) => event.stopPropagation()}>
            <div className="delete-modal-icon">
              <Trash2 size={25} />
            </div>
            <div className="delete-modal-content">
              <h3>Delete Amount?</h3>
              <p>
                Are you sure you want to delete{" "}
                <strong>{amountDeleteModal.name}</strong>?
              </p>
              <span>This will deactivate the amount. Its history remains stored.</span>
            </div>
            <div className="delete-modal-actions">
              <button type="button" className="delete-cancel-btn" onClick={closeAmountDeleteModal}>
                Cancel
              </button>
              <button
                type="button"
                className="delete-confirm-btn"
                onClick={handleAmountDelete}
                disabled={loading}
              >
                <Trash2 size={16} />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteModal.show && (
        <div
          className="delete-modal-overlay"
          onClick={closeDeleteModal}
        >
          <div
            className="delete-modal"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="delete-modal-icon">
              <Trash2 size={25} />
            </div>

            <div className="delete-modal-content">
              <h3>Delete Field?</h3>

              <p>
                Are you sure you want to delete{" "}
                <strong>{deleteModal.name}</strong>?
              </p>

              <span>
                This action cannot be undone.
              </span>
            </div>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="delete-cancel-btn"
                onClick={closeDeleteModal}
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

export default FinishedMaterialsFiled;
