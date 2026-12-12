import { useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Eye,
  X,
  CheckCircle,
  AlertCircle,
  User,
  Phone,
  MapPin,
  Calendar,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import * as XLSX from "xlsx";

import api from "../../api/axios";

import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import { downloadEmployeesPdf } from "./employeesPdf";

import "./Employees.css";

// =========================================================
// WAGE HISTORY TABLE STYLES
// =========================================================

const historyThStyle = {
  padding: "8px",
  borderBottom: "2px solid #e2e8f0",
  textAlign: "left",
  fontSize: "13px",
  color: "#475569",
};

const historyTdStyle = {
  padding: "8px",
  borderBottom: "1px solid #f1f5f9",
};

function Employees() {
  // =========================================================
  // FORM
  // =========================================================

  const [showForm, setShowForm] = useState(false);

  const [editingId, setEditingId] = useState(null);

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    permanentLocationId: "",
    joiningDate: "",
    workingCategory: "",
    dailyWage: "",
    isActive: true,
  });

  // =========================================================
  // EMPLOYEES
  // =========================================================

  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  // =========================================================
  // LOCATIONS
  // =========================================================

  const [locations, setLocations] = useState([]);

  const [loadingLocations, setLoadingLocations] =
    useState(false);

  // =========================================================
  // LOCATION FILTER ("all" or a location id)
  // =========================================================

  const [selectedLocationId, setSelectedLocationId] =
    useState("all");

  // =========================================================
  // TOAST
  // =========================================================

  const [toast, setToast] = useState({
    show: false,
    type: "",
    title: "",
    message: "",
  });

  // =========================================================
  // DELETE MODAL
  // =========================================================

  const [deleteModal, setDeleteModal] = useState({
    show: false,
    id: null,
    name: "",
  });

  // =========================================================
  // WAGE HISTORY MODAL
  // =========================================================

  const [historyModal, setHistoryModal] = useState({
    show: false,
    employee: null,
  });

  // =========================================================
  // SHOW TOAST
  // =========================================================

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

  // =========================================================
  // CLOSE TOAST
  // =========================================================

  const closeToast = () => {
    setToast({
      show: false,
      type: "",
      title: "",
      message: "",
    });
  };

  // =========================================================
  // GET ALL EMPLOYEES
  // =========================================================

  const getEmployees = async () => {
    try {
      setLoading(true);

      const response = await api.get("/employees");

      setEmployees(response.data.data || []);
    } catch (error) {
      console.error(
        "Get employees error:",
        error
      );

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to fetch employees."
      );
    } finally {
      setLoading(false);
    }
  };

  // =========================================================
  // GET LOCATIONS
  // =========================================================

  const getLocations = async () => {
    try {
      setLoadingLocations(true);

      const response = await api.get("/locations");

      setLocations(response.data.data || []);
    } catch (error) {
      console.error(
        "Get locations error:",
        error
      );

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to fetch locations."
      );
    } finally {
      setLoadingLocations(false);
    }
  };

  // =========================================================
  // LOAD DATA
  // =========================================================

  useEffect(() => {
    getEmployees();
    getLocations();
  }, []);

  // =========================================================
  // INPUT CHANGE
  // =========================================================

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));
  };

  // =========================================================
  // STATUS CHANGE
  // =========================================================

  const handleStatusChange = () => {
    setFormData((current) => ({
      ...current,
      isActive: !current.isActive,
    }));
  };

  // =========================================================
  // RESET FORM
  // =========================================================

  const resetForm = () => {
    setFormData({
      name: "",
      phone: "",
      permanentLocationId: "",
      joiningDate: "",
      workingCategory: "",
      dailyWage: "",
      isActive: true,
    });

    setEditingId(null);
  };

  // =========================================================
  // VALIDATION
  // =========================================================

  const validateForm = () => {
    if (!formData.name.trim()) {
      showToast(
        "error",
        "Name Required",
        "Please enter employee name."
      );

      return false;
    }

    if (!formData.phone.trim()) {
      showToast(
        "error",
        "Phone Number Required",
        "Please enter employee phone number."
      );

      return false;
    }

    if (!/^[0-9]{10}$/.test(formData.phone)) {
      showToast(
        "error",
        "Invalid Phone Number",
        "Please enter a valid 10 digit phone number."
      );

      return false;
    }

    if (!formData.permanentLocationId) {
      showToast(
        "error",
        "Location Required",
        "Please select permanent location."
      );

      return false;
    }

    if (!formData.joiningDate) {
      showToast(
        "error",
        "Joining Date Required",
        "Please select joining date."
      );

      return false;
    }

    if (!formData.workingCategory.trim()) {
      showToast(
        "error",
        "Working Category Required",
        "Please select working category."
      );

      return false;
    }

    if (
      formData.dailyWage === "" ||
      Number(formData.dailyWage) < 0
    ) {
      showToast(
        "error",
        "Daily Wage Required",
        "Please enter a valid daily wage."
      );

      return false;
    }

    return true;
  };

  // =========================================================
  // CREATE / UPDATE EMPLOYEE
  // =========================================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validateForm()) {
      return;
    }

    try {
      setSubmitting(true);

      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        permanentLocationId:
          formData.permanentLocationId,
        joiningDate: formData.joiningDate,
        workingCategory: formData.workingCategory.trim(),
        dailyWage: Number(formData.dailyWage),
        isActive: formData.isActive,
      };

      // =====================================================
      // UPDATE
      // =====================================================

      if (editingId) {
        await api.patch(
          `/employees/${editingId}`,
          payload
        );

        showToast(
          "success",
          "Employee Updated",
          "Employee updated successfully."
        );
      }

      // =====================================================
      // CREATE
      // =====================================================

      else {
        await api.post(
          "/employees",
          payload
        );

        showToast(
          "success",
          "Employee Created",
          "Employee added successfully."
        );
      }

      // Refresh table
      await getEmployees();

      // Reset
      resetForm();

      setShowForm(false);
    } catch (error) {
      console.error(
        "Save employee error:",
        error
      );

      showToast(
        "error",
        "Error",
        error.response?.data?.message ||
          "Failed to save employee."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================
  // ADD EMPLOYEE
  // =========================================================

  const handleAddEmployee = () => {
    resetForm();

    setShowForm(true);
  };

  // =========================================================
  // EDIT EMPLOYEE
  // =========================================================

  const handleEdit = (employee) => {
    setFormData({
      name: employee.name || "",

      phone: employee.phone || "",

      permanentLocationId:
        employee.permanentLocationId?._id ||
        employee.permanentLocationId ||
        "",

      joiningDate: employee.joiningDate
        ? employee.joiningDate.split("T")[0]
        : "",

      workingCategory: employee.workingCategory || "",

      dailyWage:
        employee.dailyWage ?? "",

      isActive:
        employee.isActive !== false,
    });

    setEditingId(employee._id);

    setShowForm(true);
  };

  // =========================================================
  // CANCEL
  // =========================================================

  const handleCancel = () => {
    resetForm();

    setShowForm(false);
  };

  // =========================================================
  // DELETE - OPEN MODAL
  // =========================================================

  const handleDelete = (employee) => {
    setDeleteModal({
      show: true,
      id: employee._id,
      name: employee.name,
    });
  };

  // =========================================================
  // CLOSE DELETE MODAL
  // =========================================================

  const closeDeleteModal = () => {
    setDeleteModal({
      show: false,
      id: null,
      name: "",
    });
  };

  // =========================================================
  // CONFIRM DELETE
  // =========================================================

  const confirmDelete = async () => {
    if (!deleteModal.id) {
      return;
    }

    try {
      await api.delete(
        `/employees/${deleteModal.id}`
      );

      closeDeleteModal();

      showToast(
        "success",
        "Employee Deleted",
        "Employee deleted successfully."
      );

      await getEmployees();
    } catch (error) {
      console.error(
        "Delete employee error:",
        error
      );

      closeDeleteModal();

      showToast(
        "error",
        "Delete Failed",
        error.response?.data?.message ||
          "Failed to delete employee."
      );
    }
  };

  // =========================================================
  // WAGE HISTORY
  // =========================================================

  const openHistoryModal = (employee) => {
    setHistoryModal({
      show: true,
      employee,
    });
  };

  const closeHistoryModal = () => {
    setHistoryModal({
      show: false,
      employee: null,
    });
  };

  // Pazhaya employees-ku history empty-na,
  // current wage-ai joiningDate-oda kaattum
  const getWageHistoryRows = (employee) => {
    if (!employee) return [];

    const history = employee.wageHistory?.length
      ? [...employee.wageHistory]
      : [
          {
            wage: employee.dailyWage,
            effectiveFrom: employee.joiningDate,
          },
        ];

    const sorted = history.sort(
      (a, b) =>
        new Date(a.effectiveFrom) -
        new Date(b.effectiveFrom)
    );

    return sorted
      .map((entry, index) => ({
        ...entry,
        change:
          index === 0
            ? null
            : entry.wage -
              sorted[index - 1].wage,
        isCurrent: index === sorted.length - 1,
      }))
      .reverse(); // latest mela
  };

  // =========================================================
  // LOCATION NAME
  // =========================================================

  const getLocationName = (employee) => {
    if (
      employee.permanentLocationId &&
      typeof employee.permanentLocationId ===
        "object"
    ) {
      return (
        employee.permanentLocationId.name ||
        "-"
      );
    }

    const location = locations.find(
      (item) =>
        item._id ===
        employee.permanentLocationId
    );

    return location?.name || "-";
  };

  // =========================================================
  // LOCATION ID OF AN EMPLOYEE
  // (plain id or populated object -> id string)
  // =========================================================

  const getEmployeeLocationId = (employee) =>
    String(
      employee.permanentLocationId?._id ||
        employee.permanentLocationId ||
        ""
    );

  // =========================================================
  // FILTERED EMPLOYEES (location filter)
  // =========================================================

  const filteredEmployees =
    selectedLocationId === "all"
      ? employees
      : employees.filter(
          (employee) =>
            getEmployeeLocationId(employee) ===
            String(selectedLocationId)
        );

  const selectedLocationName =
    selectedLocationId === "all"
      ? "All Locations"
      : locations.find(
          (item) =>
            String(item._id) ===
            String(selectedLocationId)
        )?.name || "Selected Location";

  // =========================================================
  // GROUPS FOR PDF / EXCEL
  // All Locations -> grouped: location name, then its employees
  // One location  -> only that location's employees
  // =========================================================

  const buildPdfGroups = () => {
    if (selectedLocationId !== "all") {
      return [
        {
          locationName: selectedLocationName,
          employees: filteredEmployees,
        },
      ];
    }

    const groups = locations
      .map((location) => ({
        locationName: location.name,
        employees: employees.filter(
          (employee) =>
            getEmployeeLocationId(employee) ===
            String(location._id)
        ),
      }))
      .filter((group) => group.employees.length > 0);

    // employees whose location is not in the Location Master list
    const knownIds = new Set(
      locations.map((location) => String(location._id))
    );

    const others = employees.filter(
      (employee) =>
        !knownIds.has(getEmployeeLocationId(employee))
    );

    if (others.length > 0) {
      groups.push({
        locationName: "Other / No Location",
        employees: others,
      });
    }

    return groups;
  };

  // =========================================================
  // DOWNLOAD PDF
  // =========================================================

  const handleDownloadPdf = () => {
    if (filteredEmployees.length === 0) {
      showToast(
        "error",
        "No Employees",
        "There are no employees to download."
      );

      return;
    }

    try {
      downloadEmployeesPdf({
        groups: buildPdfGroups(),
        title: selectedLocationName,
      });
    } catch (error) {
      console.error("Employees PDF error:", error);

      showToast(
        "error",
        "PDF Failed",
        "Failed to generate the PDF."
      );
    }
  };

  // =========================================================
  // DOWNLOAD EXCEL
  // All Locations -> grouped: location banner, then its employees
  // One location  -> only that location's employees
  // =========================================================

  const handleDownloadExcel = () => {
    if (filteredEmployees.length === 0) {
      showToast(
        "error",
        "No Employees",
        "There are no employees to download."
      );

      return;
    }

    try {
      const groups = buildPdfGroups();

      const header = [
        "#",
        "Employee Code",
        "Employee Name",
        "Phone",
        "Permanent Location",
        "Joining Date",
        "Working Category",
        "Daily Wage (Rs.)",
        "Status",
      ];

      const colCount = header.length;

      const sheetData = [
        ["Employee List"],
        [`Location: ${selectedLocationName}`],
        [`Total Employees: ${filteredEmployees.length}`],
        [],
      ];

      const merges = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
      ];

      groups.forEach((group) => {
        // Location banner
        merges.push({
          s: { r: sheetData.length, c: 0 },
          e: { r: sheetData.length, c: colCount - 1 },
        });

        sheetData.push([
          `Location: ${group.locationName}  (${group.employees.length} employees)`,
        ]);

        sheetData.push(header);

        group.employees.forEach((employee, index) => {
          sheetData.push([
            index + 1,
            employee.employeeCode || "-",
            employee.name || "-",
            employee.phone || "-",
            getLocationName(employee),
            formatDate(employee.joiningDate),
            employee.workingCategory || "-",
            Number(employee.dailyWage) || 0,
            employee.isActive ? "Active" : "Inactive",
          ]);
        });

        sheetData.push([]);
      });

      const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

      worksheet["!cols"] = [
        { wch: 5 },
        { wch: 16 },
        { wch: 26 },
        { wch: 14 },
        { wch: 20 },
        { wch: 14 },
        { wch: 20 },
        { wch: 16 },
        { wch: 10 },
      ];

      worksheet["!merges"] = merges;

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Employees"
      );

      const safeLocation = selectedLocationName
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");

      const today = new Date().toISOString().split("T")[0];

      XLSX.writeFile(
        workbook,
        `employees_${safeLocation || "all"}_${today}.xlsx`
      );
    } catch (error) {
      console.error("Employees Excel error:", error);

      showToast(
        "error",
        "Excel Failed",
        "Failed to generate the Excel file."
      );
    }
  };

  // =========================================================
  // FORMAT DATE
  // =========================================================

  const formatDate = (date) => {
    if (!date) {
      return "-";
    }

    return new Date(date).toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }
    );
  };

  return (
    <div className="employees-layout">

      {/* =====================================================
          SIDEBAR
      ===================================================== */}

      <Sidebar />

      <div className="employees-main">

        {/* ===================================================
            HEADER
        =================================================== */}

        <Header />

        <main className="employees-content">

          {/* =================================================
              PAGE HEADER
          ================================================= */}

          <div className="employees-page-header">

            <div>
              <h1>Employees</h1>

              <p>
                Manage employee details and
                information
              </p>
            </div>

            <button
              type="button"
              className="add-employee-btn"
              onClick={handleAddEmployee}
            >
              <Plus size={18} />

              Add Employee
            </button>

          </div>

          {/* =================================================
              FORM
          ================================================= */}

          {showForm && (
            <section className="employee-form-card">

              <div className="employee-form-header">

                <div>
                  <h2>
                    {editingId
                      ? "Edit Employee"
                      : "Employee Details"}
                  </h2>

                  <p>
                    {editingId
                      ? "Update employee information"
                      : "Enter the employee information below"}
                  </p>
                </div>

                <button
                  type="button"
                  className="close-form-btn"
                  onClick={handleCancel}
                  disabled={submitting}
                >
                  <X size={18} />
                </button>

              </div>

              <form onSubmit={handleSubmit}>

                <div className="employee-form-grid">

                  {/* Employee Name */}

                  <div className="employee-form-group">
                    <label>
                      Employee Name{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <User size={19} />

                      <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="Enter employee name"
                      />
                    </div>
                  </div>

                  {/* Phone */}

                  <div className="employee-form-group">
                    <label>
                      Phone Number{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <Phone size={19} />

                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder="Enter 10 digit phone number"
                        maxLength={10}
                      />
                    </div>
                  </div>

                  {/* Location */}

                  <div className="employee-form-group">
                    <label>
                      Permanent Location{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <MapPin size={19} />

                      <select
                        name="permanentLocationId"
                        value={
                          formData.permanentLocationId
                        }
                        onChange={handleChange}
                        disabled={
                          loadingLocations
                        }
                      >
                        <option value="">
                          {loadingLocations
                            ? "Loading locations..."
                            : "Select Location"}
                        </option>

                        {locations.map(
                          (location) => (
                            <option
                              key={location._id}
                              value={location._id}
                            >
                              {location.name}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Joining Date */}

                  <div className="employee-form-group">
                    <label>
                      Joining Date{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <Calendar size={19} />

                      <input
                        type="date"
                        name="joiningDate"
                        value={
                          formData.joiningDate
                        }
                        onChange={handleChange}
                      />
                    </div>
                  </div>

                  {/* Working Category */}

                  <div className="employee-form-group">
                    <label>
                      Working Category{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <select
                        name="workingCategory"
                        value={formData.workingCategory}
                        onChange={handleChange}
                      >
                        <option value="">Select Category</option>
                        <option value="Cutter">Cutter</option>
                        <option value="Nailer">Nailer</option>
                        <option value="Sandring">Sandring</option>
                        <option value="Plainer">Plainer</option>
                        <option value="Helper (M)">Helper (M)</option>
                        <option value="Helper (L)">Helper (L)</option>
                        <option value="Mcity">Mcity</option>
                        <option value="Onsite Packing">Onsite Packing</option>
                        <option value="Others">Others</option>
                      </select>
                    </div>
                  </div>

                  {/* Daily Wage */}

                  <div className="employee-form-group">
                    <label>
                      Daily Wage{" "}
                      <span>*</span>
                    </label>

                    <div className="employee-input-wrapper">
                      <span className="employee-rupee">
                        ₹
                      </span>

                      <input
                        type="number"
                        name="dailyWage"
                        value={
                          formData.dailyWage
                        }
                        onChange={handleChange}
                        placeholder="Enter daily wage"
                        min="0"
                      />
                    </div>
                  </div>

                  {/* Status */}

                  <div className="employee-form-group">

                    <label>
                      Employee Status
                    </label>

                    <div className="employee-status-control">

                      <button
                        type="button"
                        className={`employee-status-toggle ${
                          formData.isActive
                            ? "active"
                            : ""
                        }`}
                        onClick={
                          handleStatusChange
                        }
                      >
                        <span />
                      </button>

                      <span>
                        {formData.isActive
                          ? "Active Employee"
                          : "Inactive Employee"}
                      </span>

                    </div>

                    <p className="employee-status-help">
                      Inactive employees will not
                      be shown in daily operations.
                    </p>

                  </div>

                </div>

                {/* FORM ACTIONS */}

                <div className="employee-form-actions">

                  <button
                    type="button"
                    className="employee-cancel-btn"
                    onClick={handleCancel}
                    disabled={submitting}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="employee-save-btn"
                    disabled={submitting}
                  >
                    {submitting
                      ? "Saving..."
                      : editingId
                      ? "Update Employee"
                      : "Create Employee"}
                  </button>

                </div>

              </form>

            </section>
          )}

          {/* =================================================
              EMPLOYEE TABLE
          ================================================= */}

          <section className="employees-table-card">

            <div
              className="employees-table-header"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >

              <div>
                <h2>Employee List</h2>

                <p>
                  {filteredEmployees.length} employee
                  {filteredEmployees.length !== 1
                    ? "s"
                    : ""}{" "}
                  found
                </p>
              </div>

              {/* LOCATION FILTER + DOWNLOAD PDF + DOWNLOAD EXCEL */}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0 12px",
                    height: "40px",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    background: "#ffffff",
                  }}
                >
                  <MapPin size={16} color="#64748b" />

                  <select
                    value={selectedLocationId}
                    onChange={(event) =>
                      setSelectedLocationId(
                        event.target.value
                      )
                    }
                    disabled={loadingLocations}
                    style={{
                      border: "none",
                      outline: "none",
                      background: "transparent",
                      fontSize: "14px",
                      color: "#111827",
                      cursor: "pointer",
                    }}
                  >
                    <option value="all">
                      All Locations
                    </option>

                    {locations.map((location) => (
                      <option
                        key={location._id}
                        value={location._id}
                      >
                        {location.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={
                    loading ||
                    filteredEmployees.length === 0
                  }
                  title="Download PDF"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    height: "40px",
                    padding: "0 16px",
                    border: "none",
                    borderRadius: "8px",
                    background: "#16a34a",
                    color: "#ffffff",
                    fontWeight: 700,
                    cursor:
                      filteredEmployees.length === 0
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      filteredEmployees.length === 0
                        ? 0.6
                        : 1,
                  }}
                >
                  <Download size={16} />

                  Download PDF
                </button>

                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  disabled={
                    loading ||
                    filteredEmployees.length === 0
                  }
                  title="Download Excel"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    height: "40px",
                    padding: "0 16px",
                    border: "none",
                    borderRadius: "8px",
                    background: "#2563eb",
                    color: "#ffffff",
                    fontWeight: 700,
                    cursor:
                      filteredEmployees.length === 0
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      filteredEmployees.length === 0
                        ? 0.6
                        : 1,
                  }}
                >
                  <FileSpreadsheet size={16} />

                  Download Excel
                </button>
              </div>

            </div>

            <div className="employees-table-wrapper">

              <table className="employees-table">

                <thead>
                  <tr>
                    <th>Employee Code</th>
                    <th>Employee Name</th>
                    <th>Phone</th>
                    <th>Permanent Location</th>
                    <th>Joining Date</th>
                    <th>Working Category</th>
                    <th>Daily Wage</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  {loading ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="employee-empty-state"
                      >
                        Loading employees...
                      </td>
                    </tr>
                  ) : filteredEmployees.length > 0 ? (
                    filteredEmployees.map(
                      (employee) => (
                        <tr
                          key={employee._id}
                        >

                          {/* Code */}

                          <td>
                            <span className="employee-code">
                              {
                                employee.employeeCode
                              }
                            </span>
                          </td>

                          {/* Name */}

                          <td>
                            <span className="employee-name">
                              {employee.name}
                            </span>
                          </td>

                          {/* Phone */}

                          <td>
                            {employee.phone}
                          </td>

                          {/* Location */}

                          <td>
                            <span className="employee-location">
                              <MapPin
                                size={14}
                              />

                              {getLocationName(
                                employee
                              )}
                            </span>
                          </td>

                          {/* Joining Date */}

                          <td>
                            {formatDate(
                              employee.joiningDate
                            )}
                          </td>

                          {/* Working Category */}

                          <td>
                            {employee.workingCategory || "-"}
                          </td>

                          {/* Daily Wage */}

                          <td>
                            <span className="employee-wage">
                              ₹
                              {Number(
                                employee.dailyWage
                              ).toLocaleString(
                                "en-IN"
                              )}
                            </span>
                          </td>

                          {/* Status */}

                          <td>
                            <span
                              className={`employee-status-badge ${
                                employee.isActive
                                  ? "active"
                                  : "inactive"
                              }`}
                            >
                              {employee.isActive
                                ? "Active"
                                : "Inactive"}
                            </span>
                          </td>

                          {/* Actions */}

                          <td>

                            <div className="employee-action-buttons">

                              {/* VIEW WAGE HISTORY */}

                              <button
                                type="button"
                                className="employee-edit-btn"
                                onClick={() =>
                                  openHistoryModal(
                                    employee
                                  )
                                }
                                title="View Wage History"
                              >
                                <Eye
                                  size={16}
                                />
                              </button>

                              <button
                                type="button"
                                className="employee-edit-btn"
                                onClick={() =>
                                  handleEdit(
                                    employee
                                  )
                                }
                                title="Edit Employee"
                              >
                                <Pencil
                                  size={16}
                                />
                              </button>

                              <button
                                type="button"
                                className="employee-delete-btn"
                                onClick={() =>
                                  handleDelete(
                                    employee
                                  )
                                }
                                title="Delete Employee"
                              >
                                <Trash2
                                  size={16}
                                />
                              </button>

                            </div>

                          </td>

                        </tr>
                      )
                    )
                  ) : (
                    <tr>
                      <td
                        colSpan={9}
                        className="employee-empty-state"
                      >
                        No employees found.
                      </td>
                    </tr>
                  )}

                </tbody>

              </table>

            </div>

          </section>

        </main>
      </div>

      {/* =====================================================
          TOAST
      ===================================================== */}

      {toast.show && (
        <div
          className={`employee-toast employee-toast-${toast.type}`}
        >

          <div className="employee-toast-icon">

            {toast.type === "success" ? (
              <CheckCircle size={20} />
            ) : (
              <AlertCircle size={20} />
            )}

          </div>

          <div className="employee-toast-content">

            <strong>
              {toast.title}
            </strong>

            <span>
              {toast.message}
            </span>

          </div>

          <button
            type="button"
            className="employee-toast-close"
            onClick={closeToast}
          >
            <X size={17} />
          </button>

        </div>
      )}

      {/* =====================================================
          DELETE CONFIRMATION MODAL
      ===================================================== */}

      {deleteModal.show && (
        <div
          className="employee-delete-modal-overlay"
          onClick={closeDeleteModal}
        >

          <div
            className="employee-delete-modal"
            onClick={(event) =>
              event.stopPropagation()
            }
          >

            <div className="employee-delete-modal-icon">
              <Trash2 size={25} />
            </div>

            <div className="employee-delete-modal-content">

              <h3>
                Delete Employee?
              </h3>

              <p>
                Are you sure you want to delete{" "}
                <strong>
                  {deleteModal.name}
                </strong>
                ?
              </p>

              <span>
                This action cannot be undone.
              </span>

            </div>

            <div className="employee-delete-modal-actions">

              <button
                type="button"
                className="employee-delete-cancel-btn"
                onClick={closeDeleteModal}
              >
                Cancel
              </button>

              <button
                type="button"
                className="employee-delete-confirm-btn"
                onClick={confirmDelete}
              >
                <Trash2 size={16} />
                Delete
              </button>

            </div>

          </div>

        </div>
      )}

      {/* =====================================================
          WAGE HISTORY MODAL
      ===================================================== */}

      {historyModal.show && (
        <div
          className="employee-delete-modal-overlay"
          onClick={closeHistoryModal}
        >
          <div
            className="employee-delete-modal"
            style={{
              maxWidth: "560px",
              width: "92%",
              textAlign: "left",
            }}
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            {/* HEADER */}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: "14px",
              }}
            >
              <div>
                <h3 style={{ margin: 0 }}>
                  Wage History
                </h3>

                <p
                  style={{
                    margin: "4px 0 0",
                    color: "#64748b",
                  }}
                >
                  {historyModal.employee?.name} (
                  {
                    historyModal.employee
                      ?.employeeCode
                  }
                  )
                </p>
              </div>

              <button
                type="button"
                className="close-form-btn"
                onClick={closeHistoryModal}
              >
                <X size={18} />
              </button>
            </div>

            {/* TABLE */}

            <div
              style={{
                maxHeight: "320px",
                overflowY: "auto",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "14px",
                }}
              >
                <thead>
                  <tr>
                    <th style={historyThStyle}>
                      #
                    </th>

                    <th style={historyThStyle}>
                      Daily Wage
                    </th>

                    <th style={historyThStyle}>
                      Change
                    </th>

                    <th style={historyThStyle}>
                      Effective From
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {getWageHistoryRows(
                    historyModal.employee
                  ).map((row, index) => (
                    <tr key={index}>
                      <td style={historyTdStyle}>
                        {index + 1}
                      </td>

                      <td
                        style={{
                          ...historyTdStyle,
                          fontWeight: 600,
                        }}
                      >
                        ₹
                        {Number(
                          row.wage
                        ).toLocaleString(
                          "en-IN"
                        )}

                        {row.isCurrent && (
                          <span
                            style={{
                              marginLeft: "8px",
                              padding:
                                "2px 8px",
                              borderRadius:
                                "10px",
                              background:
                                "#dcfce7",
                              color: "#166534",
                              fontSize: "11px",
                            }}
                          >
                            Current
                          </span>
                        )}
                      </td>

                      <td
                        style={{
                          ...historyTdStyle,
                          color:
                            row.change > 0
                              ? "#16a34a"
                              : row.change < 0
                              ? "#dc2626"
                              : "#64748b",
                        }}
                      >
                        {row.change === null
                          ? "Initial"
                          : `${
                              row.change > 0
                                ? "+"
                                : ""
                            }₹${row.change}`}
                      </td>

                      <td style={historyTdStyle}>
                        {formatDate(
                          row.effectiveFrom
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Employees;
