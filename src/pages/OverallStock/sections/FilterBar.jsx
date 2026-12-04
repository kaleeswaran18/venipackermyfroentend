import { ChevronDown } from "lucide-react";

function FilterBar({
  locations,
  companies,
  location,
  company,
  onLocationChange,
  onCompanyChange,
  selectedDate,
  onDateChange,
  maxDate,
  loading,
}) {
  return (
    <div className="overall-filters">
      <label htmlFor="stock-location" className="filter-label">
        Location:
      </label>

      <div className="select-wrap">
        <select
          id="stock-location"
          value={location}
          onChange={(event) => onLocationChange(event.target.value)}
          disabled={loading}
        >
          {locations.map((item) => (
            <option key={item._id} value={item._id}>
              {item.name}
            </option>
          ))}
        </select>

        <ChevronDown size={16} />
      </div>

      {/* NEW: DATE PICKER */}
      <label htmlFor="stock-date" className="filter-label">
        Date:
      </label>

      <input
        id="stock-date"
        type="date"
        className="date-input"
        value={selectedDate}
        max={maxDate}
        onChange={(event) => {
          // clear pannina empty string varum, adhai ignore pannunga
          if (event.target.value) onDateChange(event.target.value);
        }}
        disabled={loading}
      />

      {companies.map((item) => (
        <button
          key={item._id}
          type="button"
          className={`company-btn ${
            company === item._id ? "company-btn-active" : ""
          }`}
          onClick={() => onCompanyChange(item._id)}
          disabled={loading}
        >
          {item.name}
        </button>
      ))}
    </div>
  );
}

export default FilterBar;
