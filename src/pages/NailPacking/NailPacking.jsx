
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Eye,
  X,
  Trash2,
  RefreshCw,
  Download,
  FileSpreadsheet,
  CheckCircle,
  AlertCircle,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

import api from "../../api/axios";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";

import "./NailPacking.css";

const CATEGORY_OPTIONS = [
  {
    label: "M CITY",
    value: "Mcity",
    categoryId: "6b014311820d58c243b10adb",
  },
  {
    label: "OTHERS COMPANY",
    value: "OtherCompany",
    categoryId: "6b01431f820d58c243b10adc",
  },
];

const getId = (value) => {
  if (!value) return "";
  return typeof value === "object" ? value._id || "" : value;
};

const getValuesObject = (values) => {
  if (!values) return {};
  if (values instanceof Map) return Object.fromEntries(values);
  return { ...values };
};

const getCompanyName = (company) => {
  if (!company) return "-";
  if (typeof company === "string") return company;

  return (
    company.companyName ||
    company.name ||
    company.title ||
    "-"
  );
};

const getProductName = (product) => {
  if (!product) return "Product";
  if (typeof product === "string") return product;

  return (
    product.name ||
    product.productId?.name ||
    "Product"
  );
};

const getDateValue = (date) => {
  if (!date) return "";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return "";

  return [
    parsed.getUTCFullYear(),
    String(parsed.getUTCMonth() + 1).padStart(2, "0"),
    String(parsed.getUTCDate()).padStart(2, "0"),
  ].join("-");
};

const formatDate = (date) => {
  if (!date) return "-";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

function NailPacking() {
  const today = new Date();
  const todayString = getDateValue(today);

  const [companies, setCompanies] = useState([]);
  const [productStocks, setProductStocks] = useState([]);
  const [records, setRecords] = useState([]);

  const [loading, setLoading] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [filters, setFilters] = useState({
    categoryType: "",
    companyId: "",
    fromDate: "",
    toDate: "",
  });

  const [formData, setFormData] = useState({
    date: todayString,
    categoryType: "",
    companyId: "",
    products: [],
    remarks: "",
  });

  const [selectedProductId, setSelectedProductId] = useState("");

  const [toast, setToast] = useState({
    show: false,
    type: "",
    title: "",
    message: "",
  });

  // =====================================
  // TOAST
  // =====================================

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

  // =====================================
  // GET MASTER DATA
  // =====================================

  const getMasterData = async () => {
    try {
      setMasterLoading(true);

      const [
        companyResponse,
        productStockResponse,
      ] = await Promise.all([
        api.get("/company"),
        api.get("/finished-material-product-stock"),
      ]);

      const companyData = companyResponse.data?.data || [];
      const stockData = productStockResponse.data?.data || [];

      setCompanies(
        companyData.filter((company) => company.isActive !== false)
      );

      setProductStocks(stockData);
    } catch (error) {
      console.error("Master data error:", error);

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to load company and product details."
      );
    } finally {
      setMasterLoading(false);
    }
  };

  // =====================================
  // GET ALL NAIL PACKING
  // =====================================

  const getAllNailPacking = async () => {
    try {
      setLoading(true);

      const response = await api.get("/nail-packing");

      const data = response.data?.data || [];

      setRecords(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Get nail packing error:", error);

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to fetch nail packing records."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getMasterData();
    getAllNailPacking();
  }, []);

  // =====================================
  // CATEGORY PRODUCT OPTIONS
  // Group duplicate products from locations
  // =====================================

  const productOptions = useMemo(() => {
    if (!formData.categoryType) return [];

    const selectedCategory = CATEGORY_OPTIONS.find(
      (category) => category.value === formData.categoryType
    );

    if (!selectedCategory) return [];

    const groupedProducts = new Map();

    productStocks.forEach((stock) => {
      const stockCategoryId = getId(stock.categoryId);

      if (stockCategoryId !== selectedCategory.categoryId) {
        return;
      }

      const productId = getId(stock.productId);

      if (!productId) return;

      const productName =
        stock.productId?.name || "Product";

      const fieldNames = Object.keys(
        getValuesObject(stock.values)
      );

      if (!groupedProducts.has(productId)) {
        groupedProducts.set(productId, {
          productId,
          name: productName,
          fields: [],
        });
      }

      const existing = groupedProducts.get(productId);

      fieldNames.forEach((field) => {
        if (!existing.fields.includes(field)) {
          existing.fields.push(field);
        }
      });
    });

    return Array.from(groupedProducts.values()).sort(
      (a, b) => a.name.localeCompare(b.name)
    );
  }, [productStocks, formData.categoryType]);

  // =====================================
  // FILTERED RECORDS
  // =====================================

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      if (
        filters.categoryType &&
        record.categoryType !== filters.categoryType
      ) {
        return false;
      }

      if (
        filters.companyId &&
        getId(record.companyId) !== filters.companyId
      ) {
        return false;
      }

      const recordDate = getDateValue(record.date);

      if (
        filters.fromDate &&
        recordDate < filters.fromDate
      ) {
        return false;
      }

      if (
        filters.toDate &&
        recordDate > filters.toDate
      ) {
        return false;
      }

      return true;
    });
  }, [records, filters]);

  // =====================================
  // RESET FORM
  // =====================================

  const resetForm = () => {
    setFormData({
      date: todayString,
      categoryType: "",
      companyId: "",
      products: [],
      remarks: "",
    });

    setSelectedProductId("");
    setEditingId(null);
    setShowForm(false);
  };

  // =====================================
  // OPEN CREATE FORM
  // =====================================

  const handleCreate = () => {
    resetForm();
    setShowForm(true);
  };

  // =====================================
  // CATEGORY CHANGE
  // =====================================

  const handleCategoryChange = (value) => {
    setFormData((current) => ({
      ...current,
      categoryType: value,
      products: [],
    }));

    setSelectedProductId("");
  };

  // =====================================
  // ADD PRODUCT
  // =====================================

  const handleAddProduct = () => {
    if (!selectedProductId) {
      showToast(
        "error",
        "Select Product",
        "Please select a product."
      );
      return;
    }

    const selectedProduct = productOptions.find(
      (product) => product.productId === selectedProductId
    );

    if (!selectedProduct) return;

    const alreadyAdded = formData.products.some(
      (product) => product.productId === selectedProductId
    );

    if (alreadyAdded) {
      showToast(
        "error",
        "Already Added",
        "This product is already added."
      );
      return;
    }

    const values = {};

    selectedProduct.fields.forEach((field) => {
      values[field] = 0;
    });

    setFormData((current) => ({
      ...current,
      products: [
        ...current.products,
        {
          productId: selectedProduct.productId,
          productName: selectedProduct.name,
          fields: selectedProduct.fields,
          values,
        },
      ],
    }));

    setSelectedProductId("");
  };

  // =====================================
  // REMOVE PRODUCT
  // =====================================

  const handleRemoveProduct = (productId) => {
    setFormData((current) => ({
      ...current,
      products: current.products.filter(
        (product) => product.productId !== productId
      ),
    }));
  };

  // =====================================
  // DYNAMIC FIELD CHANGE
  // =====================================

  const handleFieldChange = (
    productId,
    fieldName,
    value
  ) => {
    if (value !== "" && Number(value) < 0) return;

    setFormData((current) => ({
      ...current,
      products: current.products.map((product) => {
        if (product.productId !== productId) {
          return product;
        }

        return {
          ...product,
          values: {
            ...product.values,
            [fieldName]: value === "" ? "" : Number(value),
          },
        };
      }),
    }));
  };

  // =====================================
  // OPEN EDIT FORM
  // =====================================

  const handleEdit = async (record) => {
    try {
      setLoading(true);

      const response = await api.get(
        `/nail-packing/${record._id}`
      );

      const data = response.data?.data;

      if (!data) {
        throw new Error("Record not found.");
      }

      const selectedCategory = CATEGORY_OPTIONS.find(
        (category) => category.value === data.categoryType
      );

      const mappedProducts = (data.products || []).map(
        (item) => {
          const productId = getId(item.productId);

          const masterProduct = productStocks.find(
            (stock) => getId(stock.productId) === productId
          );

          const optionProduct = productOptions.find(
            (product) => product.productId === productId
          );

          const values = getValuesObject(item.values);

          const fields = Array.from(
            new Set([
              ...(optionProduct?.fields || []),
              ...Object.keys(values),
            ])
          );

          fields.forEach((field) => {
            if (values[field] === undefined) {
              values[field] = 0;
            }
          });

          return {
            productId,
            productName:
              item.productId?.name ||
              masterProduct?.productId?.name ||
              "Product",
            fields,
            values,
          };
        }
      );

      setEditingId(data._id);

      setFormData({
        date: getDateValue(data.date),
        categoryType: data.categoryType,
        companyId: getId(data.companyId),
        products: mappedProducts,
        remarks: data.remarks || "",
      });

      setSelectedProductId("");
      setShowForm(true);
    } catch (error) {
      console.error("Get record details error:", error);

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          error.message ||
          "Failed to load record details."
      );
    } finally {
      setLoading(false);
    }
  };

  // =====================================
  // VIEW DETAILS BY ID
  // =====================================

  const handleView = async (record) => {
    try {
      setLoading(true);

      const response = await api.get(
        `/nail-packing/${record._id}`
      );

      setViewRecord(response.data?.data || null);
    } catch (error) {
      console.error("Get details error:", error);

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to fetch record details."
      );
    } finally {
      setLoading(false);
    }
  };

  // =====================================
  // FORM SUBMIT - CREATE / UPDATE
  // =====================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!formData.date) {
      showToast("error", "Required", "Please select a date.");
      return;
    }

    if (!formData.categoryType) {
      showToast("error", "Required", "Please select a category.");
      return;
    }

    if (!formData.companyId) {
      showToast("error", "Required", "Please select a company.");
      return;
    }

    if (!formData.products.length) {
      showToast(
        "error",
        "Required",
        "Please add at least one product."
      );
      return;
    }

    const invalidProduct = formData.products.find(
      (product) =>
        !product.fields.length ||
        product.fields.some(
          (field) =>
            product.values[field] === "" ||
            product.values[field] === undefined ||
            Number(product.values[field]) < 0 ||
            !Number.isFinite(Number(product.values[field]))
        )
    );

    if (invalidProduct) {
      showToast(
        "error",
        "Invalid Values",
        `Please enter valid values for ${invalidProduct.productName}.`
      );
      return;
    }

    const payload = {
      date: formData.date,
      categoryType: formData.categoryType,
      companyId: formData.companyId,
      products: formData.products.map((product) => ({
        productId: product.productId,
        values: Object.fromEntries(
          Object.entries(product.values).map(([key, value]) => [
            key,
            Number(value || 0),
          ])
        ),
      })),
      remarks: formData.remarks.trim(),
    };

    try {
      setSaving(true);

      if (editingId) {
        await api.put(
          `/nail-packing/${editingId}`,
          payload
        );

        showToast(
          "success",
          "Updated",
          "Nail packing record updated successfully."
        );
      } else {
        await api.post("/nail-packing", payload);

        showToast(
          "success",
          "Created",
          "Nail packing record created successfully."
        );
      }

      resetForm();
      await getAllNailPacking();
    } catch (error) {
      console.error("Save nail packing error:", error);

      showToast(
        "error",
        editingId ? "Update Failed" : "Create Failed",
        error.response?.data?.message ||
          "Failed to save nail packing record."
      );
    } finally {
      setSaving(false);
    }
  };

  // =====================================
  // CATEGORY LABEL
  // =====================================

  const getCategoryLabel = (categoryType) => {
    return (
      CATEGORY_OPTIONS.find(
        (category) => category.value === categoryType
      )?.label || categoryType || "-"
    );
  };

  // =====================================
  // EXPORT REPORT HELPERS
  // Category -> Company -> Date-wise rows -> Company totals -> Category totals
  // =====================================

  const getReportSections = () => {
    const categoryOrder = ["Mcity", "OtherCompany"];

    return categoryOrder
      .map((categoryType) => {
        const categoryRecords = filteredRecords.filter(
          (record) => record.categoryType === categoryType
        );

        if (!categoryRecords.length) return null;

        const allCategoryFields = Array.from(
          new Set(
            categoryRecords.flatMap((record) =>
              (record.products || []).flatMap((product) =>
                Object.keys(getValuesObject(product.values))
              )
            )
          )
        );

        const companyMap = new Map();

        categoryRecords.forEach((record) => {
          const companyId = getId(record.companyId) || "unknown-company";
          if (!companyMap.has(companyId)) {
            companyMap.set(companyId, {
              companyId,
              companyName: getCompanyName(record.companyId),
              records: [],
            });
          }
          companyMap.get(companyId).records.push(record);
        });

        const companiesInCategory = Array.from(companyMap.values())
          .map((company) => {
            const sortedRecords = [...company.records].sort(
              (a, b) => getDateValue(a.date).localeCompare(getDateValue(b.date))
            );
            const productTotals = new Map();

            sortedRecords.forEach((record) => {
              (record.products || []).forEach((product) => {
                const productId = getId(product.productId) || getProductName(product.productId);
                if (!productTotals.has(productId)) {
                  productTotals.set(productId, {
                    productId,
                    productName: getProductName(product.productId),
                    values: {},
                  });
                }
                const total = productTotals.get(productId);
                Object.entries(getValuesObject(product.values)).forEach(
                  ([field, value]) => {
                    total.values[field] =
                      (Number(total.values[field]) || 0) + (Number(value) || 0);
                  }
                );
              });
            });

            return {
              ...company,
              records: sortedRecords,
              productTotals: Array.from(productTotals.values()).sort((a, b) =>
                a.productName.localeCompare(b.productName)
              ),
            };
          })
          .sort((a, b) => a.companyName.localeCompare(b.companyName));

        // Category overall = sum of all companies, grouped by product.
        const categoryProductTotals = new Map();
        companiesInCategory.forEach((company) => {
          company.productTotals.forEach((product) => {
            if (!categoryProductTotals.has(product.productId)) {
              categoryProductTotals.set(product.productId, {
                productId: product.productId,
                productName: product.productName,
                values: {},
              });
            }
            const total = categoryProductTotals.get(product.productId);
            Object.entries(product.values).forEach(([field, value]) => {
              total.values[field] =
                (Number(total.values[field]) || 0) + (Number(value) || 0);
            });
          });
        });

        return {
          categoryType,
          categoryLabel: getCategoryLabel(categoryType),
          fields: allCategoryFields,
          companies: companiesInCategory,
          productTotals: Array.from(categoryProductTotals.values()).sort(
            (a, b) => a.productName.localeCompare(b.productName)
          ),
        };
      })
      .filter(Boolean);
  };

  const getReportTableRows = (records, fields) => {
    const rows = [];
    records.forEach((record) => {
      (record.products || []).forEach((product) => {
        const values = getValuesObject(product.values);
        rows.push([
          formatDate(record.date),
          getProductName(product.productId),
          ...fields.map((field) => Number(values[field]) || 0),
          record.remarks || "-",
        ]);
      });
    });
    return rows;
  };

  const getTotalsTableRows = (productTotals, fields) =>
    productTotals.map((product) => [
      product.productName,
      ...fields.map((field) => Number(product.values[field]) || 0),
    ]);

  const handleDownloadExcel = () => {
    if (!filteredRecords.length) {
      showToast("error", "No Records", "No records to export.");
      return;
    }

    const sections = getReportSections();
    const sheetRows = [["NAIL PACKING REPORT"], []];

    sections.forEach((section) => {
      sheetRows.push([section.categoryLabel]);
      sheetRows.push([]);

      section.companies.forEach((company) => {
        sheetRows.push(["Company", company.companyName]);
        sheetRows.push(["Date", "Product", ...section.fields, "Remarks"]);
        sheetRows.push(
          ...getReportTableRows(company.records, section.fields)
        );
        sheetRows.push([]);
        sheetRows.push([`${company.companyName} - OVERALL DETAILS`]);
        sheetRows.push(["Product", ...section.fields]);
        sheetRows.push(
          ...getTotalsTableRows(company.productTotals, section.fields)
        );
        sheetRows.push([]);
      });

      sheetRows.push([`${section.categoryLabel} - OVERALL COUNT`]);
      sheetRows.push(["Product", ...section.fields]);
      sheetRows.push(
        ...getTotalsTableRows(section.productTotals, section.fields)
      );
      sheetRows.push([], []);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
    worksheet["!cols"] = [
      { wch: 16 },
      { wch: 24 },
      ...Array.from({ length: 20 }, () => ({ wch: 14 })),
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Nail Packing Report");
    XLSX.writeFile(workbook, "Nail_Packing_Report.xlsx");
  };

  const handleDownloadPDF = () => {
    if (!filteredRecords.length) {
      showToast("error", "No Records", "No records to export.");
      return;
    }

    const sections = getReportSections();
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "pt",
      format: "a4",
    });

    doc.setFontSize(16);
    doc.text("Nail Packing Report", 40, 35);
    let currentY = 55;

    sections.forEach((section) => {
      if (currentY > 500) {
        doc.addPage();
        currentY = 40;
      }

      doc.setFontSize(13);
      doc.setFont(undefined, "bold");
      doc.text(section.categoryLabel, 40, currentY);
      currentY += 12;

      section.companies.forEach((company) => {
        if (currentY > 500) {
          doc.addPage();
          currentY = 40;
        }

        doc.setFontSize(10);
        doc.setFont(undefined, "bold");
        doc.text(`Company: ${company.companyName}`, 40, currentY + 8);
        currentY += 16;

        autoTable(doc, {
          startY: currentY,
          head: [["Date", "Product", ...section.fields, "Remarks"]],
          body: getReportTableRows(company.records, section.fields),
          theme: "grid",
          styles: { fontSize: 8, cellPadding: 4, overflow: "linebreak" },
          headStyles: { fillColor: [37, 99, 235], textColor: 255 },
          margin: { left: 40, right: 40 },
        });
        currentY = doc.lastAutoTable.finalY + 12;

        if (currentY > 500) {
          doc.addPage();
          currentY = 40;
        }

        doc.setFontSize(9);
        doc.setFont(undefined, "bold");
        doc.text(`${company.companyName} - OVERALL DETAILS`, 40, currentY + 5);
        currentY += 10;

        autoTable(doc, {
          startY: currentY,
          head: [["Product", ...section.fields]],
          body: getTotalsTableRows(company.productTotals, section.fields),
          theme: "grid",
          styles: { fontSize: 8, cellPadding: 4 },
          headStyles: { fillColor: [22, 163, 74], textColor: 255 },
          margin: { left: 40, right: 40 },
        });
        currentY = doc.lastAutoTable.finalY + 18;
      });

      if (currentY > 500) {
        doc.addPage();
        currentY = 40;
      }

      doc.setFontSize(11);
      doc.setFont(undefined, "bold");
      doc.text(`${section.categoryLabel} - OVERALL COUNT`, 40, currentY + 5);
      currentY += 10;

      autoTable(doc, {
        startY: currentY,
        head: [["Product", ...section.fields]],
        body: getTotalsTableRows(section.productTotals, section.fields),
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [124, 58, 237], textColor: 255 },
        margin: { left: 40, right: 40 },
      });
      currentY = doc.lastAutoTable.finalY + 24;
    });

    doc.save("Nail_Packing_Report.pdf");
  };

  // =====================================
  // RENDER
  // =====================================

  return (
    <div className="nail-packing-layout">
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
            onClick={closeToast}
          >
            <X size={17} />
          </button>
        </div>
      )}

      <Sidebar />

      <div className="nail-packing-main">
        <Header />

        <main className="nail-packing-content">
          {/* PAGE HEADER */}

          <div className="nail-packing-page-header">
            <div>
              <h1>Nail Packing</h1>
              <p>Manage company-wise product packing records</p>
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="nail-packing-save-btn"
                onClick={handleDownloadPDF}
                disabled={loading || !filteredRecords.length}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Download size={17} />
                PDF
              </button>

              <button
                type="button"
                className="nail-packing-save-btn"
                onClick={handleDownloadExcel}
                disabled={loading || !filteredRecords.length}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <FileSpreadsheet size={17} />
                Excel
              </button>

              <button
                type="button"
                className="nail-packing-save-btn"
                onClick={handleCreate}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Plus size={18} />
                Add Packing
              </button>
            </div>
          </div>

          {/* CREATE / UPDATE FORM */}

          {showForm && (
            <section className="nail-packing-table-card">
              <div className="nail-packing-table-header">
                <div>
                  <h2>
                    {editingId
                      ? "Update Nail Packing"
                      : "Create Nail Packing"}
                  </h2>
                  <p>
                    {editingId
                      ? `Record ID: ${editingId}`
                      : "Select date, category, company and products"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetForm}
                  className="nail-packing-cancel-btn"
                >
                  <X size={17} />
                  Close
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div
                  className="nail-packing-filter-card"
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(210px, 1fr))",
                    gap: 16,
                  }}
                >
                  <div className="nail-packing-filter-group">
                    <label>Date *</label>
                    <input
                      type="date"
                      value={formData.date}
                      onChange={(event) =>
                        setFormData((current) => ({
                          ...current,
                          date: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>

                  <div className="nail-packing-filter-group">
                    <label>Category *</label>
                    <select
                      value={formData.categoryType}
                      onChange={(event) =>
                        handleCategoryChange(event.target.value)
                      }
                      required
                    >
                      <option value="">Select Category</option>

                      {CATEGORY_OPTIONS.map((category) => (
                        <option
                          key={category.value}
                          value={category.value}
                        >
                          {category.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="nail-packing-filter-group">
                    <label>Company *</label>
                    <select
                      value={formData.companyId}
                      onChange={(event) =>
                        setFormData((current) => ({
                          ...current,
                          companyId: event.target.value,
                        }))
                      }
                      required
                    >
                      <option value="">Select Company</option>

                      {companies.map((company) => (
                        <option
                          key={company._id}
                          value={company._id}
                        >
                          {company.companyName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* PRODUCT SELECT */}

                <div
                  className="nail-packing-filter-card"
                  style={{ marginTop: 16 }}
                >
                  <h3 style={{ marginTop: 0 }}>
                    Add Products
                  </h3>

                  <div
                    style={{
                      display: "flex",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <select
                      value={selectedProductId}
                      onChange={(event) =>
                        setSelectedProductId(event.target.value)
                      }
                      disabled={!formData.categoryType}
                      style={{
                        flex: 1,
                        minWidth: 220,
                      }}
                    >
                      <option value="">
                        {formData.categoryType
                          ? "Select Product"
                          : "Select Category First"}
                      </option>

                      {productOptions
                        .filter(
                          (product) =>
                            !formData.products.some(
                              (item) =>
                                item.productId === product.productId
                            )
                        )
                        .map((product) => (
                          <option
                            key={product.productId}
                            value={product.productId}
                          >
                            {product.name}
                          </option>
                        ))}
                    </select>

                    <button
                      type="button"
                      className="nail-packing-save-btn"
                      onClick={handleAddProduct}
                      disabled={!selectedProductId}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Plus size={17} />
                      Add Product
                    </button>
                  </div>

                  {formData.categoryType &&
                    productOptions.length === 0 && (
                      <p style={{ color: "#dc2626", marginTop: 12 }}>
                        No products found for this category.
                      </p>
                    )}
                </div>

                {/* DYNAMIC PRODUCT FIELDS */}

                <div
                  className="nail-packing-edit-products"
                  style={{ marginTop: 16 }}
                >
                  {formData.products.map((product) => (
                    <div
                      className="nail-packing-edit-row"
                      key={product.productId}
                      style={{
                        display: "block",
                        padding: 16,
                        marginBottom: 14,
                        border: "1px solid #e2e8f0",
                        borderRadius: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          marginBottom: 14,
                        }}
                      >
                        <strong>{product.productName}</strong>

                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveProduct(product.productId)
                          }
                          title="Remove product"
                          style={{
                            border: 0,
                            background: "#fee2e2",
                            color: "#dc2626",
                            padding: 8,
                            borderRadius: 7,
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>

                      {product.fields.length > 0 ? (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fit, minmax(150px, 1fr))",
                            gap: 12,
                          }}
                        >
                          {product.fields.map((field) => (
                            <div
                              className="nail-packing-form-group"
                              key={field}
                            >
                              <label>
                                {field
                                  .replace(/([A-Z])/g, " $1")
                                  .replace(/^./, (char) =>
                                    char.toUpperCase()
                                  )}
                              </label>

                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={product.values[field] ?? 0}
                                onChange={(event) =>
                                  handleFieldChange(
                                    product.productId,
                                    field,
                                    event.target.value
                                  )
                                }
                                required
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p style={{ color: "#dc2626" }}>
                          No dynamic fields found for this product.
                        </p>
                      )}
                    </div>
                  ))}

                  {!formData.products.length && (
                    <div className="nail-packing-empty">
                      No products added yet.
                    </div>
                  )}
                </div>

                {/* REMARKS */}

                <div
                  className="nail-packing-form-group"
                  style={{ marginTop: 16 }}
                >
                  <label>Remarks</label>

                  <textarea
                    rows="3"
                    value={formData.remarks}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        remarks: event.target.value,
                      }))
                    }
                    placeholder="Enter remarks"
                  />
                </div>

                {/* ACTIONS */}

                <div className="nail-packing-form-actions">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="nail-packing-cancel-btn"
                    disabled={saving}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="nail-packing-save-btn"
                    disabled={saving || masterLoading}
                  >
                    {saving
                      ? "Saving..."
                      : editingId
                      ? "Update Record"
                      : "Save Record"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* FILTERS */}

          <section className="nail-packing-filter-card">
            <div className="nail-packing-filter-group">
              <label>Category</label>

              <select
                value={filters.categoryType}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    categoryType: event.target.value,
                  }))
                }
              >
                <option value="">All Categories</option>

                {CATEGORY_OPTIONS.map((category) => (
                  <option
                    key={category.value}
                    value={category.value}
                  >
                    {category.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="nail-packing-filter-group">
              <label>Company</label>

              <select
                value={filters.companyId}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    companyId: event.target.value,
                  }))
                }
              >
                <option value="">All Companies</option>

                {companies.map((company) => (
                  <option
                    key={company._id}
                    value={company._id}
                  >
                    {company.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div className="nail-packing-filter-group">
              <label>From Date</label>

              <input
                type="date"
                value={filters.fromDate}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    fromDate: event.target.value,
                  }))
                }
              />
            </div>

            <div className="nail-packing-filter-group">
              <label>To Date</label>

              <input
                type="date"
                value={filters.toDate}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    toDate: event.target.value,
                  }))
                }
              />
            </div>

            <button
              type="button"
              className="nail-packing-cancel-btn"
              onClick={() =>
                setFilters({
                  categoryType: "",
                  companyId: "",
                  fromDate: "",
                  toDate: "",
                })
              }
              style={{
                alignSelf: "end",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
              }}
            >
              <RefreshCw size={16} />
              Clear Filters
            </button>
          </section>

          {/* RECORD TABLE */}

          <section className="nail-packing-table-card">
            <div className="nail-packing-table-header">
              <div>
                <h2>Nail Packing Records</h2>
                <p>
                  Total Records: {filteredRecords.length}
                </p>
              </div>

              <button
                type="button"
                className="nail-packing-edit-btn"
                onClick={getAllNailPacking}
                disabled={loading}
              >
                <RefreshCw size={16} />
                Refresh
              </button>
            </div>

            <div className="nail-packing-table-wrapper">
              <table className="nail-packing-table">
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Company</th>
                    <th>Products</th>
                    <th>Remarks</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="nail-packing-empty"
                      >
                        Loading records...
                      </td>
                    </tr>
                  ) : filteredRecords.length ? (
                    filteredRecords.map((record, index) => (
                      <tr key={record._id}>
                        <td>{index + 1}</td>

                        <td className="nail-packing-date">
                          {formatDate(record.date)}
                        </td>

                        <td>
                          {getCategoryLabel(record.categoryType)}
                        </td>

                        <td>
                          {getCompanyName(record.companyId)}
                        </td>

                        <td>
                          {(record.products || [])
                            .map((product) =>
                              getProductName(product.productId)
                            )
                            .join(", ") || "-"}
                        </td>

                        <td className="nail-packing-remarks">
                          {record.remarks || "-"}
                        </td>

                        <td>
                          <div
                            style={{
                              display: "flex",
                              gap: 7,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              className="nail-packing-edit-btn"
                              onClick={() => handleView(record)}
                              title="View Details"
                            >
                              <Eye size={15} />
                            </button>

                            <button
                              type="button"
                              className="nail-packing-edit-btn"
                              onClick={() => handleEdit(record)}
                              title="Edit Record"
                            >
                              <Pencil size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan="7"
                        className="nail-packing-empty"
                      >
                        No nail packing records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>

      {/* VIEW DETAILS MODAL */}

      {viewRecord && (
        <div className="nail-packing-modal-overlay">
          <div
            className="nail-packing-modal"
            style={{ maxWidth: 850 }}
          >
            <div className="nail-packing-modal-header">
              <div>
                <h2>Nail Packing Details</h2>
                <p>Record ID: {viewRecord._id}</p>
              </div>

              <button
                type="button"
                onClick={() => setViewRecord(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 14,
                marginBottom: 20,
              }}
            >
              <div>
                <strong>Date</strong>
                <p>{formatDate(viewRecord.date)}</p>
              </div>

              <div>
                <strong>Category</strong>
                <p>
                  {getCategoryLabel(viewRecord.categoryType)}
                </p>
              </div>

              <div>
                <strong>Company</strong>
                <p>{getCompanyName(viewRecord.companyId)}</p>
              </div>
            </div>

            {(viewRecord.products || []).map((product, index) => {
              const values = getValuesObject(product.values);

              return (
                <div
                  key={`${getId(product.productId)}-${index}`}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 9,
                    padding: 14,
                    marginBottom: 12,
                  }}
                >
                  <strong>
                    {getProductName(product.productId)}
                  </strong>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(130px, 1fr))",
                      gap: 12,
                      marginTop: 12,
                    }}
                  >
                    {Object.entries(values).map(([field, value]) => (
                      <div key={field}>
                        <small style={{ color: "#64748b" }}>
                          {field}
                        </small>
                        <p style={{ margin: "5px 0 0" }}>
                          {value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <div style={{ marginTop: 16 }}>
              <strong>Remarks</strong>
              <p>{viewRecord.remarks || "-"}</p>
            </div>

            <div className="nail-packing-form-actions">
              <button
                type="button"
                className="nail-packing-cancel-btn"
                onClick={() => setViewRecord(null)}
              >
                Close
              </button>

              <button
                type="button"
                className="nail-packing-save-btn"
                onClick={() => {
                  const record = viewRecord;
                  setViewRecord(null);
                  handleEdit(record);
                }}
              >
                <Pencil size={16} />
                Edit Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NailPacking;
