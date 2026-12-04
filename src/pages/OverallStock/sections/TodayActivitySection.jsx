import { useMemo, useState, useEffect } from "react";
import {
  CalendarDays,
  Users,
  Factory,
  ShoppingCart,
  SquarePen,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getId, getNumericValues, sumNumbers } from "../utils";

// Update this import path based on your Axios file location
import api from "../../../api/axios";

const joinUnits = (units) => {
  const unique = [...new Set(units.filter(Boolean))];

  if (unique.length === 1) return unique[0];
  if (unique.length > 1) return "Mixed";
  return "-";
};

// local YYYY-MM-DD
const toLocalDateString = (value) =>
  new Date(value).toLocaleDateString("en-CA");

function TodayActivitySection({
  dailyHistories,
  location,
  company,
  locationName,
  selectedDate,
  historyLoading,
}) {
  const navigate = useNavigate();

  const [attendanceCount, setAttendanceCount] = useState(0);
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const isToday = selectedDate === toLocaleDateStringToday();

  function toLocaleDateStringToday() {
    return new Date().toLocaleDateString("en-CA");
  }

  // "2026-12-01" -> "01 Dec 2026"
  const displayDate = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);

    return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }, [selectedDate]);

  // ========================================
  // FETCH SELECTED DATE LOCATION-WISE ATTENDANCE
  // ========================================

  useEffect(() => {
    let isActive = true;

    const fetchAttendance = async () => {
      if (!location) {
        setAttendanceCount(0);
        return;
      }

      try {
        setAttendanceLoading(true);

        // NOTE: backend la "date" query support pannanum
        const response = await api.get(
          "/employee-attendance/today-location-summary",
          { params: { date: selectedDate } }
        );
        console.log("Attendance response:", response.data?.data);
        const locations = response.data?.data?.locations || [];

        const selectedLocationId = String(getId(location) || location);

        const selectedLocation = locations.find(
          (item) => String(getId(item.locationId)) === selectedLocationId
        );

        if (isActive) {
          setAttendanceCount(
            Number(selectedLocation?.attendanceCount || 0)
          );
        }
      } catch (error) {
        console.error("Attendance fetch error:", error);

        if (isActive) {
          setAttendanceCount(0);
        }
      } finally {
        if (isActive) {
          setAttendanceLoading(false);
        }
      }
    };

    fetchAttendance();

    return () => {
      isActive = false;
    };
  }, [location, selectedDate]);

  // ========================================
  // DAILY UPDATE NAVIGATION (date um anuppum)
  // ========================================

  const handleUpdateClick = () => {
    const params = new URLSearchParams();

    if (location) params.set("location", location);
    if (company) params.set("company", company);
    params.set("date", selectedDate);

    navigate(`/master/daily-update?${params.toString()}`);
  };

  // ========================================
  // GET SELECTED DATE DAILY HISTORY
  // ========================================

  const todayHistory = useMemo(() => {
    if (!dailyHistories?.length) return null;

    return (
      dailyHistories.find(
        (history) => toLocalDateString(history.date) === selectedDate
      ) || null
    );
  }, [dailyHistories, selectedDate]);

  // ========================================
  // PRODUCTION & CONSUMPTION
  // EXISTING LOGIC - UNCHANGED
  // ========================================

  const todayActivity = useMemo(() => {
    const result = {
      production: 0,
      consumption: 0,
      consumptionUnit: "-",
    };

    if (!todayHistory || !location) return result;

    const sameLocation = (item) =>
      String(getId(item.locationId)) === String(location);

    // Production
    const productionLocation = todayHistory.production?.find(sameLocation);

    productionLocation?.categories?.forEach((category) => {
      const categoryId = getId(category.categoryId);

      if (company && String(categoryId) !== String(company)) return;

      category.products?.forEach((product) => {
        result.production += sumNumbers(getNumericValues(product.values));
      });
    });

    // Consumption
    const consumptionLocation = todayHistory.consumption?.find(sameLocation);

    if (consumptionLocation) {
      const items = consumptionLocation.items || [];

      result.consumption = sumNumbers(
        items
          .filter((item) => item.quantity !== undefined)
          .map((item) => item.quantity)
      );

      result.consumptionUnit = joinUnits(items.map((item) => item.unit));
    }

    return result;
  }, [todayHistory, location, company]);

  const labelSuffix = isToday ? "(Today)" : `(${displayDate})`;

  // ========================================
  // UI
  // ========================================

  return (
    <section className="overall-card">
      <div className="card-heading">
        <span className="heading-icon heading-icon-blue">
          <CalendarDays size={26} />
        </span>

        <h2>
          {isToday ? "Today's Activity" : "Activity"} ({displayDate} -{" "}
          {locationName})
        </h2>

        <div className="card-heading-actions">
          <button
            type="button"
            className="btn-solid"
            onClick={handleUpdateClick}
            disabled={historyLoading || !todayHistory}
            title={
              !todayHistory
                ? "Munnaadi indha date ku Create Daily History pannunga"
                : ""
            }
          >
            <SquarePen size={17} />
            {isToday ? "Update Today's Data" : `Update ${displayDate} Data`}
          </button>
        </div>
      </div>

      {/* Selected date ku history illati message */}
      {!historyLoading && !todayHistory && (
        <p className="no-history-note">
          {displayDate} ku Daily History illa. "Create Daily History" click
          pannunga.
        </p>
      )}

      <div className="activity-grid">
        {/* ATTENDANCE */}

        <div className="activity-tile tile-green">
          <Users size={46} />

          <div>
            <span className="tile-label">Attendance</span>

            <strong>{attendanceLoading ? "..." : attendanceCount}</strong>

            <span className="tile-unit">Workers</span>
          </div>
        </div>

        {/* PRODUCTION */}

        <div className="activity-tile tile-blue">
          <Factory size={46} />

          <div>
            <span className="tile-label">Production {labelSuffix}</span>

            <strong>{todayActivity.production}</strong>

            <span className="tile-unit">Units</span>
          </div>
        </div>

        {/* CONSUMPTION */}

        <div className="activity-tile tile-orange">
          <ShoppingCart size={46} />

          <div>
            <span className="tile-label">Consumption {labelSuffix}</span>

            <strong>{todayActivity.consumption}</strong>

            <span className="tile-unit">{todayActivity.consumptionUnit}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default TodayActivitySection;
