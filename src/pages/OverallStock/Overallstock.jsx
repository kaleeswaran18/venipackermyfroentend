import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus } from "lucide-react";

import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import api from "../../api/axios";

import FilterBar from "./sections/FilterBar";
import CategoryStockSection from "./sections/CategoryStockSection";
import TodayActivitySection from "./sections/TodayActivitySection";
import CurrentStockSection from "./sections/CurrentStockSection";

import { getList } from "./utils";

import "./Overallstock.css";
import "./CategoryStock.css";

// local YYYY-MM-DD (toISOString use pannadheenga, adhu UTC date tharum)
const getToday = () => new Date().toLocaleDateString("en-CA");

// history.date -> local YYYY-MM-DD
const toLocalDateString = (value) =>
  new Date(value).toLocaleDateString("en-CA");

// "/daily-history/today" returns ONE object (or null), not an array.
// TodayActivitySection expects a list, so wrap the object.
const getHistoryList = (response) => {
  const data = response?.data?.data ?? response?.data;

  if (Array.isArray(data)) return data;

  return data && typeof data === "object" ? [data] : [];
};

function OverallStock() {
  const [locations, setLocations] = useState([]);
  const [companies, setCompanies] = useState([]);

  const [location, setLocation] = useState("");
  const [company, setCompany] = useState("");

  // selected date
  const [selectedDate, setSelectedDate] = useState(getToday());

  const [openingStocks, setOpeningStocks] = useState([]);
  const [overallStocks, setOverallStocks] = useState([]);
  const [dailyHistories, setDailyHistories] = useState([]);

  const [itemCategories, setItemCategories] = useState([]);
  const [itemsMaster, setItemsMaster] = useState([]);
  const [nailsMaster, setNailsMaster] = useState([]);
  const [consumablesMaster, setConsumablesMaster] = useState([]);

  const [loading, setLoading] = useState(true);
  // true la start aagum, illati first load la button oru nimisham flash aagum
  const [historyLoading, setHistoryLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [dataError, setDataError] = useState("");

  // ========================================
  // FETCH DAILY HISTORY FOR SELECTED DATE
  // ========================================

  const fetchDailyHistory = useCallback(async () => {
    try {
      setHistoryLoading(true);

      const response = await api.get("/daily-history/today", {
        params: { date: selectedDate },
      });

      setDailyHistories(getHistoryList(response));
    } catch (error) {
      console.error("Daily history fetch error:", error);
      setDailyHistories([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedDate]);

  // date maarum bodhu ellaam history refetch
  useEffect(() => {
    fetchDailyHistory();
  }, [fetchDailyHistory]);

  // ========================================
  // CREATE DAILY HISTORY (selected date ku)
  // ========================================

  const handleCreateDailyHistory = async () => {
    try {
      setCreating(true);
      console.log("Creating history for:", selectedDate);
      await api.post("/daily-history", { date: selectedDate });

      // window.location.reload() use pannaa selectedDate reset aagidum,
      // adhaanala data mattum refetch panrom
      const [openingStockResponse, overallStockResponse] =
        await Promise.all([
          api.get("/opening-stock"),
          api.get("/finished-material-product-stock"),
        ]);

      setOpeningStocks(getList(openingStockResponse));
      setOverallStocks(getList(overallStockResponse));

      await fetchDailyHistory();
    } catch (error) {
      console.error("Create Daily History error:", error);

      setDataError(
        error.response?.data?.message || "Failed to create Daily History."
      );
    } finally {
      setCreating(false);
    }
  };

  // ========================================
  // INITIAL DATA (date ku sambandham illadhadhu)
  // ========================================

  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        setDataError("");

        const [
          locationsResponse,
          companiesResponse,
          openingStockResponse,
          overallStockResponse,
          itemCategoriesResponse,
          itemsResponse,
          nailsResponse,
          consumablesResponse,
        ] = await Promise.all([
          api.get("/locations"),
          api.get("/finished-materials"),
          api.get("/opening-stock"),
          api.get("/finished-material-product-stock"),
          api.get("/item-categories"),
          api.get("/items"),
          api.get("/nails"),
          api.get("/consumables"),
        ]);

        const locationData = getList(locationsResponse);
        const companyData = getList(companiesResponse);

        setLocations(locationData);
        setCompanies(companyData);
        setOpeningStocks(getList(openingStockResponse));
        setOverallStocks(getList(overallStockResponse));
        setItemCategories(getList(itemCategoriesResponse));
        setItemsMaster(getList(itemsResponse));
        setNailsMaster(getList(nailsResponse));
        setConsumablesMaster(getList(consumablesResponse));

        if (locationData.length > 0) {
          setLocation((current) => current || locationData[0]._id);
        }

        if (companyData.length > 0) {
          setCompany((current) => current || companyData[0]._id);
        }
      } catch (error) {
        console.error("Overall Stock API error:", error);

        setDataError(
          error.response?.data?.message ||
            "Failed to load Overall Stock data."
        );
      } finally {
        setLoading(false);
      }
    };

    loadInitialData();
  }, []);

  // ========================================
  // CREATE BUTTON VISIBILITY
  // Selected date ku edhaavadhu oru history irundha pothum
  // (location / category paakka vendaam)
  // ========================================

  const historyExistsForDate = useMemo(
    () =>
      dailyHistories.some(
        (history) => toLocalDateString(history.date) === selectedDate
      ),
    [dailyHistories, selectedDate]
  );

  const showCreateButton = !historyLoading && !historyExistsForDate;

  // "2026-12-12" -> "12 Dec 2026"
  const displayDate = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);

    return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }, [selectedDate]);

  const locationName =
    locations.find((item) => String(item._id) === String(location))?.name ||
    "-";

  const companyName =
    companies.find((item) => String(item._id) === String(company))?.name ||
    "-";

  const scope = `${locationName} - ${companyName}`;

  return (
    <div className="overall-layout">
      <Sidebar />

      <div className="overall-main">
        <Header />

        <main className="overall-content">
          <h1 className="overall-title">Overall Stock</h1>

          <FilterBar
            locations={locations}
            companies={companies}
            location={location}
            company={company}
            onLocationChange={setLocation}
            onCompanyChange={setCompany}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            maxDate={getToday()}
            loading={loading}
          />

          {showCreateButton && (
            <div
              className="daily-history-bar"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: "16px",
                flexWrap: "wrap",
              }}
            >
              <p className="no-history-note" style={{ margin: 0 }}>
                {displayDate} ku Daily History illa. "Create Daily History"
                click pannunga.
              </p>

              <button
                type="button"
                className="create-daily-history-btn"
                onClick={handleCreateDailyHistory}
                disabled={creating || loading}
              >
                <CalendarPlus size={18} />
                {creating ? "Creating..." : "Create Daily History"}
              </button>
            </div>
          )}

          {dataError && <div className="overall-error">{dataError}</div>}

          <CategoryStockSection
            openingStocks={openingStocks}
            location={location}
            locationName={locationName}
            scope={scope}
            itemCategories={itemCategories}
            itemsMaster={itemsMaster}
            nailsMaster={nailsMaster}
            consumablesMaster={consumablesMaster}
          />

          <TodayActivitySection
            dailyHistories={dailyHistories}
            location={location}
            company={company}
            locationName={locationName}
            selectedDate={selectedDate}
            historyLoading={historyLoading}
          />

          <CurrentStockSection
            overallStocks={overallStocks}
            location={location}
            company={company}
            locationName={locationName}
            companyName={companyName}
          />
        </main>
      </div>
    </div>
  );
}

export default OverallStock;
