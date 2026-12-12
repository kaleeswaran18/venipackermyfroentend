import { useEffect, useState } from "react";
import {
  Plus, Pencil, Trash2, X, CheckCircle, AlertCircle, Building2, Truck,
  Download, FileSpreadsheet,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import api from "../../api/axios";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import "./Companies.css";


const emptyForm = {
  companyName: "",
  contactPerson: "",
  phone: "",
  email: "",
  address: "",
  gstNumber: "",
  remarks: "",
};

const emptySupplierForm = {
  supplierName: "",
  phoneNumber: "",
  address: "",
};

function Companies() {
  const [activeTab, setActiveTab] = useState("company");
  const [showForm, setShowForm] = useState(false);
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supplierForm, setSupplierForm] = useState(emptySupplierForm);
  const [editingSupplierId, setEditingSupplierId] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, type: "", title: "", message: "" });
  const [deleteModal, setDeleteModal] = useState({ show: false, id: null, name: "" });

  const showToast = (type, title, message) => {
    setToast({ show: true, type, title, message });
    setTimeout(() => setToast({ show: false, type: "", title: "", message: "" }), 3000);
  };

  const getCompanies = async () => {
    try {
      setLoading(true);
      const response = await api.get("/company");
      setCompanies(response.data.data || []);
    } catch (error) {
      console.error("Get companies error:", error);
      showToast("error", "Error", error.response?.data?.message || "Failed to fetch companies");
    } finally {
      setLoading(false);
    }
  };

  const getSuppliers = async () => {
    try {
      setSupplierLoading(true);
      const response = await api.get("/suppliers");
      setSuppliers(response.data.data || []);
    } catch (error) {
      console.error("Get suppliers error:", error);
      showToast("error", "Error", error.response?.data?.message || "Failed to fetch suppliers");
    } finally {
      setSupplierLoading(false);
    }
  };

  useEffect(() => {
    getCompanies();
    getSuppliers();
  }, []);

  // =====================================
  // DOWNLOAD HELPERS (PDF / EXCEL)
  // Exports the records of the active tab
  // (Company or Supplier)
  // =====================================

  const isCompanyTab = activeTab === "company";
  const exportRecords = isCompanyTab ? companies : suppliers;
  const exportLoading = isCompanyTab ? loading : supplierLoading;

  const getExportTitle = () =>
    isCompanyTab ? "Company List Report" : "Supplier List Report";

  const getExportInfoLines = () => {
    const activeCount = exportRecords.filter((item) => item.isActive !== false).length;
    return [
      `Generated On: ${new Date().toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })}`,
      `Total Records: ${exportRecords.length}`,
      `Active: ${activeCount}   Inactive: ${exportRecords.length - activeCount}`,
    ];
  };

  const getExportHeader = () =>
    isCompanyTab
      ? [
          "S.No",
          "Company Name",
          "Contact Person",
          "Phone",
          "Email",
          "GST Number",
          "Address",
          "Remarks",
          "Status",
        ]
      : ["S.No", "Supplier Name", "Phone Number", "Address", "Status"];

  const getExportRows = () =>
    exportRecords.map((item, index) =>
      isCompanyTab
        ? [
            index + 1,
            item.companyName || "-",
            item.contactPerson || "-",
            item.phone || "-",
            item.email || "-",
            item.gstNumber || "-",
            item.address || "-",
            item.remarks || "-",
            item.isActive ? "Active" : "Inactive",
          ]
        : [
            index + 1,
            item.supplierName || "-",
            item.phoneNumber || "-",
            item.address || "-",
            item.isActive ? "Active" : "Inactive",
          ]
    );

  const getExportFileName = (extension) => {
    const stamp = new Date().toISOString().split("T")[0];
    return `${isCompanyTab ? "companies" : "suppliers"}_${stamp}.${extension}`;
  };

  const handleDownloadPDF = () => {
    if (exportRecords.length === 0) {
      showToast("error", "No Records", "There are no records to export.");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

    // Title
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text(getExportTitle(), 40, 40);

    // Info lines
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const infoLines = getExportInfoLines();
    infoLines.forEach((line, index) => {
      doc.text(line, 40, 60 + index * 15);
    });

    autoTable(doc, {
      startY: 60 + infoLines.length * 15 + 10,
      head: [getExportHeader()],
      body: getExportRows(),
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.text(
          `Page ${data.pageNumber}`,
          doc.internal.pageSize.getWidth() - 70,
          doc.internal.pageSize.getHeight() - 20
        );
      },
    });

    doc.save(getExportFileName("pdf"));
  };

  const handleDownloadExcel = () => {
    if (exportRecords.length === 0) {
      showToast("error", "No Records", "There are no records to export.");
      return;
    }

    const header = getExportHeader();

    const sheetData = [
      [getExportTitle()],
      ...getExportInfoLines().map((line) => [line]),
      [],
      header,
      ...getExportRows(),
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

    worksheet["!cols"] = isCompanyTab
      ? [
          { wch: 7 },
          { wch: 28 },
          { wch: 22 },
          { wch: 16 },
          { wch: 28 },
          { wch: 20 },
          { wch: 36 },
          { wch: 30 },
          { wch: 12 },
        ]
      : [{ wch: 7 }, { wch: 28 }, { wch: 18 }, { wch: 40 }, { wch: 12 }];

    worksheet["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      isCompanyTab ? "Companies" : "Suppliers"
    );

    XLSX.writeFile(workbook, getExportFileName("xlsx"));
  };

  // =====================================
  // SUPPLIER HANDLERS
  // =====================================

  const handleSupplierChange = (event) => {
    const { name, value } = event.target;
    setSupplierForm((current) => ({ ...current, [name]: value }));
  };

  const resetSupplierForm = () => {
    setSupplierForm(emptySupplierForm);
    setEditingSupplierId(null);
    setShowSupplierForm(false);
  };

  const handleSupplierSubmit = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(
      Object.entries(supplierForm).map(([key, value]) => [key, value.trim()])
    );

    if (!payload.supplierName) {
      showToast("error", "Supplier Name Required", "Please enter a supplier name.");
      return;
    }

    try {
      if (editingSupplierId) {
        await api.patch(`/suppliers/${editingSupplierId}`, payload);
        showToast("success", "Supplier Updated", "Supplier details updated successfully.");
      } else {
        await api.post("/suppliers", payload);
        showToast("success", "Supplier Added", "Supplier added successfully.");
      }
      await getSuppliers();
      resetSupplierForm();
    } catch (error) {
      console.error("Save supplier error:", error);
      showToast("error", "Error", error.response?.data?.message || "Failed to save supplier.");
    }
  };

  const handleAddSupplier = () => {
    setSupplierForm(emptySupplierForm);
    setEditingSupplierId(null);
    setShowSupplierForm(true);
  };

  const handleEditSupplier = (supplier) => {
    setSupplierForm({
      supplierName: supplier.supplierName || "",
      phoneNumber: supplier.phoneNumber || "",
      address: supplier.address || "",
    });
    setEditingSupplierId(supplier._id);
    setShowSupplierForm(true);
  };

  const handleDeleteSupplier = async (supplier) => {
    if (!window.confirm(`Are you sure you want to deactivate ${supplier.supplierName}?`)) return;
    try {
      await api.delete(`/suppliers/${supplier._id}`);
      showToast("success", "Supplier Deactivated", "Supplier deactivated successfully.");
      await getSuppliers();
    } catch (error) {
      console.error("Deactivate supplier error:", error);
      showToast("error", "Action Failed", error.response?.data?.message || "Failed to deactivate supplier.");
    }
  };

  // =====================================
  // COMPANY HANDLERS
  // =====================================

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const resetForm = () => {
    setFormData(emptyForm);
    setEditingId(null);
    setShowForm(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(
      Object.entries(formData).map(([key, value]) => [key, value.trim()])
    );

    if (!payload.companyName) {
      showToast("error", "Company Name Required", "Please enter a company name.");
      return;
    }

    try {
      if (editingId) {
        await api.patch(`/company/${editingId}`, payload);
        showToast("success", "Company Updated", "Company updated successfully.");
      } else {
        await api.post("/company", payload);
        showToast("success", "Company Created", "Company added successfully.");
      }
      await getCompanies();
      resetForm();
    } catch (error) {
      console.error("Save company error:", error);
      showToast("error", "Error", error.response?.data?.message || "Failed to save company.");
    }
  };

  const handleAddCompany = () => {
    setFormData(emptyForm);
    setEditingId(null);
    setShowForm(true);
  };

  const handleEdit = (company) => {
    setFormData({
      companyName: company.companyName || "",
      contactPerson: company.contactPerson || "",
      phone: company.phone || "",
      email: company.email || "",
      address: company.address || "",
      gstNumber: company.gstNumber || "",
      remarks: company.remarks || "",
    });
    setEditingId(company._id);
    setShowForm(true);
  };

  const handleDelete = (company) => {
    setDeleteModal({ show: true, id: company._id, name: company.companyName });
  };

  const confirmDelete = async () => {
    try {
      await api.delete(`/company/${deleteModal.id}`);
      setDeleteModal({ show: false, id: null, name: "" });
      showToast("success", "Company Deactivated", "Company deactivated successfully.");
      await getCompanies();
    } catch (error) {
      console.error("Deactivate company error:", error);
      setDeleteModal({ show: false, id: null, name: "" });
      showToast("error", "Action Failed", error.response?.data?.message || "Failed to deactivate company.");
    }
  };

  return (
    <div className="companies-layout">
      {toast.show && (
        <div className={`company-toast company-toast-${toast.type}`}>
          <div className="company-toast-icon">
            {toast.type === "success" ? <CheckCircle size={21} /> : <AlertCircle size={21} />}
          </div>
          <div className="company-toast-content">
            <strong>{toast.title}</strong>
            <span>{toast.message}</span>
          </div>
          <button type="button" className="company-toast-close"
            onClick={() => setToast({ show: false, type: "", title: "", message: "" })}
            aria-label="Close notification"><X size={17} /></button>
        </div>
      )}

      {deleteModal.show && (
        <div className="company-delete-overlay" onClick={() => setDeleteModal({ show: false, id: null, name: "" })}>
          <div className="company-delete-modal" onClick={(event) => event.stopPropagation()}>
            <div className="company-delete-icon"><Trash2 size={25} /></div>
            <div className="company-delete-content">
              <h3>Deactivate Company?</h3>
              <p>Are you sure you want to deactivate <strong>{deleteModal.name}</strong>?</p>
              <span>The company record will be retained for existing enquiries and orders.</span>
            </div>
            <div className="company-delete-actions">
              <button type="button" className="company-delete-cancel"
                onClick={() => setDeleteModal({ show: false, id: null, name: "" })}>Cancel</button>
              <button type="button" className="company-delete-confirm" onClick={confirmDelete}>
                <Trash2 size={16} /> Deactivate
              </button>
            </div>
          </div>
        </div>
      )}

      <Sidebar />
      <div className="companies-main">
        <Header />
        <main className="companies-content">
          <div className="companies-page-header">
            <div>
              <h1>Company & Supplier Management</h1>
              <p>Manage company details and supplier information.</p>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="add-company-btn"
                onClick={handleDownloadPDF}
                disabled={exportLoading || exportRecords.length === 0}
                title="Download PDF"
              >
                <Download size={18} /> Download PDF
              </button>
              <button
                type="button"
                className="add-company-btn"
                onClick={handleDownloadExcel}
                disabled={exportLoading || exportRecords.length === 0}
                title="Download Excel"
              >
                <FileSpreadsheet size={18} /> Download Excel
              </button>
              <button type="button" className="add-company-btn" onClick={handleAddCompany}>
                <Plus size={18} /> Add Company
              </button>
            </div>
          </div>

          <div className="company-tabs" role="tablist" aria-label="Company and supplier tabs">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "company"}
              className={`company-tab-btn ${activeTab === "company" ? "active" : ""}`}
              onClick={() => { setActiveTab("company"); resetSupplierForm(); }}
            >
              <Building2 size={17} /> Company
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "supplier"}
              className={`company-tab-btn ${activeTab === "supplier" ? "active" : ""}`}
              onClick={() => { setActiveTab("supplier"); resetForm(); }}
            >
              <Truck size={17} /> Add Supplier Details
            </button>
          </div>

          {activeTab === "company" && <>
          {showForm && (
            <section className="company-form-card">
              <div className="company-form-header">
                <div>
                  <h2>{editingId ? "Edit Company" : "Add Company"}</h2>
                  <p>{editingId ? "Update company details." : "Create a new company."}</p>
                </div>
                <button type="button" className="company-close-form" onClick={resetForm}
                  aria-label="Close form"><X size={20} /></button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="company-form-grid">
                  <div className="company-form-group">
                    <label htmlFor="companyName">Company Name <span>*</span></label>
                    <input id="companyName" name="companyName" value={formData.companyName}
                      onChange={handleChange} placeholder="Enter company name" required />
                  </div>
                  <div className="company-form-group">
                    <label htmlFor="contactPerson">Contact Person</label>
                    <input id="contactPerson" name="contactPerson" value={formData.contactPerson}
                      onChange={handleChange} placeholder="Enter contact person" />
                  </div>
                  <div className="company-form-group">
                    <label htmlFor="phone">Phone Number</label>
                    <input id="phone" type="tel" name="phone" value={formData.phone}
                      onChange={handleChange} placeholder="Enter phone number" />
                  </div>
                  <div className="company-form-group">
                    <label htmlFor="email">Email</label>
                    <input id="email" type="email" name="email" value={formData.email}
                      onChange={handleChange} placeholder="Enter email address" />
                  </div>
                  <div className="company-form-group">
                    <label htmlFor="gstNumber">GST Number</label>
                    <input id="gstNumber" name="gstNumber" value={formData.gstNumber}
                      onChange={handleChange} placeholder="Enter GST number" />
                  </div>
                  <div className="company-form-group company-full-width">
                    <label htmlFor="address">Address</label>
                    <textarea id="address" name="address" rows="2" value={formData.address}
                      onChange={handleChange} placeholder="Enter company address" />
                  </div>
                  <div className="company-form-group company-full-width">
                    <label htmlFor="remarks">Remarks</label>
                    <textarea id="remarks" name="remarks" rows="2" value={formData.remarks}
                      onChange={handleChange} placeholder="Enter remarks" />
                  </div>
                </div>
                <div className="company-form-actions">
                  <button type="button" className="company-cancel-btn" onClick={resetForm}>Cancel</button>
                  <button type="submit" className="save-company-btn">
                    {editingId ? "Update Company" : "Save Company"}
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="companies-table-card">
            <div className="company-table-header">
              <div>
                <h2>All Companies</h2>
                <p>{companies.length} {companies.length === 1 ? "company" : "companies"} available</p>
              </div>
            </div>
            <div className="company-table-wrapper">
              <table className="companies-table">
                <thead>
                  <tr>
                    <th>S.No</th><th>Company</th><th>Contact Person</th>
                    <th>Phone</th><th>Email</th><th>GST Number</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan="8" className="company-empty-state">Loading companies...</td></tr>
                  ) : companies.length ? (
                    companies.map((company, index) => (
                      <tr key={company._id}>
                        <td>{index + 1}</td>
                        <td className="company-name">{company.companyName}</td>
                        <td>{company.contactPerson || "-"}</td>
                        <td>{company.phone || "-"}</td>
                        <td>{company.email || "-"}</td>
                        <td>{company.gstNumber || "-"}</td>
                        <td>
                          <span className={company.isActive ? "company-active" : "company-inactive"}>
                            {company.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td>
                          <div className="company-action-buttons">
                            <button type="button" className="company-edit-btn"
                              onClick={() => handleEdit(company)} aria-label={`Edit ${company.companyName}`}>
                              <Pencil size={16} />
                            </button>
                            {company.isActive !== false && (
                              <button type="button" className="company-delete-btn"
                                onClick={() => handleDelete(company)}
                                aria-label={`Deactivate ${company.companyName}`}>
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr><td colSpan="8" className="company-empty-state">No companies found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          </>}

          {activeTab === "supplier" && (
            <>
              <div className="companies-page-header supplier-page-actions">
                <div>
                  <h2>Supplier Details</h2>
                  <p>Add suppliers and view saved supplier records.</p>
                </div>
                <button type="button" className="add-company-btn" onClick={handleAddSupplier}>
                  <Plus size={18} /> Add Supplier
                </button>
              </div>

              {showSupplierForm && (
                <section className="company-form-card">
                  <div className="company-form-header">
                    <div>
                      <h2>{editingSupplierId ? "Edit Supplier Details" : "Add Supplier Details"}</h2>
                      <p>{editingSupplierId ? "Update supplier information." : "Enter the supplier name, phone number and address."}</p>
                    </div>
                    <button type="button" className="company-close-form" onClick={resetSupplierForm} aria-label="Close supplier form">
                      <X size={20} />
                    </button>
                  </div>

                  <form onSubmit={handleSupplierSubmit}>
                    <div className="company-form-grid">
                      <div className="company-form-group">
                        <label htmlFor="supplierName">Supplier Name <span>*</span></label>
                        <input
                          id="supplierName"
                          name="supplierName"
                          value={supplierForm.supplierName}
                          onChange={handleSupplierChange}
                          placeholder="Enter supplier name"
                          required
                        />
                      </div>
                      <div className="company-form-group">
                        <label htmlFor="phoneNumber">Phone Number</label>
                        <input
                          id="phoneNumber"
                          type="tel"
                          name="phoneNumber"
                          value={supplierForm.phoneNumber}
                          onChange={handleSupplierChange}
                          placeholder="Enter phone number"
                        />
                      </div>
                      <div className="company-form-group company-full-width">
                        <label htmlFor="supplierAddress">Address</label>
                        <textarea
                          id="supplierAddress"
                          name="address"
                          rows="2"
                          value={supplierForm.address}
                          onChange={handleSupplierChange}
                          placeholder="Enter supplier address"
                        />
                      </div>
                    </div>
                    <div className="company-form-actions">
                      <button type="button" className="company-cancel-btn" onClick={resetSupplierForm}>Cancel</button>
                      <button type="submit" className="save-company-btn">
                        {editingSupplierId ? "Update Supplier" : "Save Supplier"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              <section className="companies-table-card">
                <div className="company-table-header">
                  <div>
                    <h2>All Suppliers</h2>
                    <p>{suppliers.length} {suppliers.length === 1 ? "supplier" : "suppliers"} available</p>
                  </div>
                </div>
                <div className="company-table-wrapper">
                  <table className="companies-table">
                    <thead>
                      <tr>
                        <th>S.No</th>
                        <th>Supplier Name</th>
                        <th>Phone Number</th>
                        <th>Address</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {supplierLoading ? (
                        <tr><td colSpan="6" className="company-empty-state">Loading suppliers...</td></tr>
                      ) : suppliers.length ? (
                        suppliers.map((supplier, index) => (
                          <tr key={supplier._id}>
                            <td>{index + 1}</td>
                            <td className="company-name">{supplier.supplierName}</td>
                            <td>{supplier.phoneNumber || "-"}</td>
                            <td>{supplier.address || "-"}</td>
                            <td>
                              <span className={supplier.isActive ? "company-active" : "company-inactive"}>
                                {supplier.isActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td>
                              <div className="company-action-buttons">
                                <button
                                  type="button"
                                  className="company-edit-btn"
                                  onClick={() => handleEditSupplier(supplier)}
                                  aria-label={`Edit ${supplier.supplierName}`}
                                >
                                  <Pencil size={16} />
                                </button>
                                {supplier.isActive !== false && (
                                  <button
                                    type="button"
                                    className="company-delete-btn"
                                    onClick={() => handleDeleteSupplier(supplier)}
                                    aria-label={`Deactivate ${supplier.supplierName}`}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr><td colSpan="6" className="company-empty-state">No suppliers found. Click Add Supplier to create one.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default Companies;
