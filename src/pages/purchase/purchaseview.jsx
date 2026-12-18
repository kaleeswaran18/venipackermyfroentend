import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ShoppingCart, ArrowLeft, Edit, ChevronDown } from "lucide-react";

import api from "../../api/axios";
import Sidebar from "../../components/layout/Sidebar";
import Header from "../../components/layout/Header";
import "./purchase.css";
import "./purchaseview.css";


const formatMoney = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN")}`;

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-GB");
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getName = (value, fallback = "-") =>
  value?.name || value?.itemName || value?.title || fallback;

const toId = (value) =>
  (value && typeof value === "object" ? value._id : value) || "";

const getValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";

  if (typeof value === "object") {
    return value.name || value.itemName || value.title || JSON.stringify(value);
  }

  return String(value);
};

function Section({ title, children }) {
  return (
    <section className="purchase-section">
      <div className="purchase-section-head">{title}</div>
      <div className="purchase-section-body">{children}</div>
    </section>
  );
}

function Info({ label, children }) {
  return (
    <div className="pv-item">
      <span>{label}</span>
      <strong>{children || "-"}</strong>
    </div>
  );
}

function HistoryCard({ title, date, children }) {
  return (
    <div className="pv-history-card">
      <div className="pv-history-card-head">
        <strong>{title}</strong>
        <span>{formatDateTime(date)}</span>
      </div>
      <div className="pv-history-card-body">{children}</div>
    </div>
  );
}

function ChangeRow({ label, oldValue, newValue }) {
  return (
    <div className="pv-change-row">
      <strong>{label}</strong>
      <div className="pv-change-values">
        <span className="pv-old-value">{getValue(oldValue)}</span>
        <span className="pv-change-arrow">→</span>
        <span className="pv-new-value">{getValue(newValue)}</span>
      </div>
    </div>
  );
}

function PieceTable({ pieces = [] }) {
  if (!pieces.length) return <p>No piece details.</p>;

  const getPieceCft = (piece) => {
    const width = Number(piece.width || 0);
    const height = Number(piece.height || 0);
    const inch = Number(piece.inch || 0);
    const count = Number(piece.count || 0);

    return (width * height * inch * count) / 1728;
  };

  const getCubicMeter = (cft) => cft * 0.0283168;

  const totalCft = pieces.reduce(
    (total, piece) => total + getPieceCft(piece),
    0
  );

  const totalCubicMeter = getCubicMeter(totalCft);

  return (
    <div className="purchase-table-wrap">
      <table className="purchase-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Piece Size</th>
            <th>Width</th>
            <th>Height</th>
            <th>Inch</th>
            <th>Count (pcs)</th>
            <th>CFT</th>
            <th>Cubic Meter</th>
          </tr>
        </thead>

        <tbody>
          {pieces.map((piece, index) => {
            const cft = getPieceCft(piece);
            const cubicMeter = getCubicMeter(cft);

            return (
              <tr key={piece._id || index}>
                <td>{index + 1}</td>
                <td>
                  {piece.width} x {piece.height} x {piece.inch}
                </td>
                <td>{piece.width}</td>
                <td>{piece.height}</td>
                <td>{piece.inch}</td>
                <td>{piece.count}</td>
                <td>{cft.toFixed(4)}</td>
                <td>{cubicMeter.toFixed(6)}</td>
              </tr>
            );
          })}

          <tr>
            <td colSpan={6}>
              <strong>Total</strong>
            </td>
            <td>
              <strong>{totalCft.toFixed(4)}</strong>
            </td>
            <td>
              <strong>{totalCubicMeter.toFixed(6)}</strong>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function StockSnapshot({ stock }) {
  if (!stock) return <p>No stock snapshot available.</p>;

  return (
    <>
      <div className="pv-grid">
        <Info label="Quantity">{stock.quantity}</Info>
        <Info label="Current Stock">{stock.currentStock}</Info>
        <Info label="Unit">{stock.unit}</Info>
        <Info label="CFT">{stock.cft}</Info>
        <Info label="Cubic Meter">{stock.cubicMeter}</Info>
      </div>

      {stock.pieces?.length > 0 && (
        <PieceTable pieces={stock.pieces} />
      )}
    </>
  );
}

function PurchaseView() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [purchase, setPurchase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showPurchaseHistory, setShowPurchaseHistory] = useState(false);
  const [showStockHistory, setShowStockHistory] = useState(false);
  const [showSupplierHistory, setShowSupplierHistory] = useState(false);
  const [showAmountHistory, setShowAmountHistory] = useState(false);
  const [showRemarksHistory, setShowRemarksHistory] = useState(false);

  // Load purchase and resolve names for all stock rows
  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(`/purchases/${id}`);
        const data = response.data?.data;

        if (!data) {
          setPurchase(null);
          return;
        }

        // Support multiple stock items and old single-stock records
        const sourceRows =
          Array.isArray(data.stockItems) && data.stockItems.length > 0
            ? data.stockItems
            : [data];

        const endpoints = ["/items", "/nails", "/consumables"];

        const listResults = await Promise.allSettled(
          endpoints.map((endpoint) => api.get(endpoint))
        );

        const stockNameMap = new Map();

        listResults.forEach((result) => {
          if (result.status !== "fulfilled") return;

          (result.value.data?.data || []).forEach((entry) => {
            stockNameMap.set(String(entry._id), getName(entry, "-"));
          });
        });

        const updatedStockRows = sourceRows.map((stock) => {
          const referenceId = toId(stock.referenceId);
          const populatedName = getName(stock.referenceId, "");

          return {
            ...stock,
            displayName:
              populatedName ||
              stockNameMap.get(String(referenceId)) ||
              referenceId ||
              "-",
          };
        });

        setPurchase({
          ...data,
          stockItems: updatedStockRows,
        });
      } catch (err) {
        console.error("Load purchase error:", err);
        setError(
          err.response?.data?.message || "Failed to load purchase."
        );
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [id]);

  const statusClass =
    purchase?.paymentStatus === "Paid"
      ? "paid"
      : purchase?.paymentStatus === "Partially Paid"
      ? "partial"
      : "unpaid";

  // Helper: newest history entry first
  const sortNewestFirst = (entries = []) =>
    [...entries].sort((a, b) => {
      const dateA = new Date(a.changedAt || 0).getTime();
      const dateB = new Date(b.changedAt || 0).getTime();
      return dateB - dateA;
    });

  // Section-wise history filtering
  const purchaseHistory = sortNewestFirst(
    (purchase?.history || []).filter(
      (entry) => entry.section === "purchase"
    )
  );

  const supplierHistory = sortNewestFirst(
    (purchase?.history || []).filter(
      (entry) => entry.section === "supplier"
    )
  );

  const amountHistory = sortNewestFirst(
    (purchase?.history || []).filter(
      (entry) => entry.section === "amount"
    )
  );

  const remarksHistory = sortNewestFirst(
    (purchase?.history || []).filter(
      (entry) => entry.section === "remarks"
    )
  );

  // Collect stock history from every OpeningStock linked to this purchase.
  // openingStockIds is the canonical multi-stock list; stockItems references
  // are also included as a fallback for older/incomplete records.
  const stockHistory = (() => {
    if (!purchase?._id) return [];

    const openingStocks = [
      ...(Array.isArray(purchase.openingStockIds) ? purchase.openingStockIds : []),
      ...(Array.isArray(purchase.stockItems)
        ? purchase.stockItems.map((item) => item.openingStockId).filter(Boolean)
        : []),
      purchase.openingStockId,
    ].filter(Boolean);

    const seenHistoryIds = new Set();
    const entries = [];

    openingStocks.forEach((openingStock) => {
      const openingStockId = toId(openingStock);
      const stockLabel =
        getName(openingStock?.referenceId, "") ||
        getName(
          purchase.stockItems?.find(
            (item) => String(toId(item.openingStockId)) === String(openingStockId)
          )?.referenceId,
          "Stock"
        );

      (openingStock?.stockHistory || []).forEach((entry, index) => {
        if (String(toId(entry.referenceId)) !== String(purchase._id)) return;

        const historyId = entry._id
          ? String(entry._id)
          : `${openingStockId}-${entry.changedAt || index}-${entry.operation || ""}`;

        if (seenHistoryIds.has(historyId)) return;
        seenHistoryIds.add(historyId);

        entries.push({
          ...entry,
          openingStockId,
          stockLabel,
        });
      });
    });

    return sortNewestFirst(entries);
  })();

  // Initial purchase snapshot saved when the purchase was created
  const initialPurchase =
    purchase?.initialSnapshot || purchase;

  // Payment rows - Latest payment first
  const paymentHistory = sortNewestFirst(purchase?.paymentHistory || []);

  // Payment edit history - Latest edit first
  const paymentEditHistory = (purchase?.paymentHistory || [])
    .flatMap((payment, paymentIndex) => {
      const edits = payment.editHistory || [];

      return edits.map((edit, editIndex) => ({
        ...edit,
        paymentId: payment._id,
        paymentNumber: paymentIndex + 1,
        editNumber: edits.length - editIndex,
      }));
    })
    .sort((a, b) => {
      const dateA = new Date(a.changedAt || 0).getTime();
      const dateB = new Date(b.changedAt || 0).getTime();
      return dateB - dateA;
    });

  // Number stock updates in their original chronological order
  const stockUpdateCount = stockHistory.filter(
    (entry) => entry.operation !== "PURCHASE_IN"
  ).length;

  return (
    <div className="purchase-layout">
      <Sidebar />

      <div className="purchase-main">
        <Header />

        <main className="purchase-content">
          <div className="purchase-page-header">
            <div className="purchase-title">
              <ShoppingCart size={34} />
              <h1>Purchase Details</h1>
            </div>

            <div className="pv-actions">
              <button
                type="button"
                className="purchase-back-btn"
                onClick={() => navigate("/master/purchase")}
              >
                <ArrowLeft size={17} />
                Back
              </button>

              {purchase && (
                <button
                  type="button"
                  className="purchase-save-btn"
                  onClick={() => navigate(`/master/purchase/edit/${id}`)}
                >
                  <Edit size={16} />
                  Edit
                </button>
              )}
            </div>
          </div>

          {loading && <p className="pv-message">Loading purchase...</p>}

          {!loading && error && (
            <p className="pv-message pv-error">{error}</p>
          )}

          {!loading && !error && purchase && (
            <div className="purchase-form">
              {/* 1. PURCHASE DETAILS */}
              <Section title="1. Purchase Details">
                <div className="pv-grid">
                  <Info label="Purchase No">{purchase.purchaseNo}</Info>

                  <Info label="Purchase Date">
                    {formatDate(purchase.purchaseDate)}
                  </Info>

                  <Info label="Location">
                    {getName(purchase.location)}
                  </Info>

                  <Info label="Type">{purchase.type}</Info>

                  <Info label="Category">
                    {getName(purchase.category)}
                  </Info>
                </div>

                {purchaseHistory.length > 0 && (
                  <div className="pv-history">
                    <button
                      className="pv-history-toggle"
                      onClick={() =>
                        setShowPurchaseHistory(!showPurchaseHistory)
                      }
                    >
                      <span>
                        Purchase Details Update History (
                        {purchaseHistory.length})
                      </span>

                      <ChevronDown
                        className={
                          showPurchaseHistory ? "rotated" : ""
                        }
                      />
                    </button>

                    {showPurchaseHistory && (
                      <div className="pv-history-content">
                        <HistoryCard
                          title="Initial Purchase Details"
                          date={purchase.createdAt}
                        >
                          <div className="pv-grid">
                            <Info label="Purchase No">
                              {initialPurchase?.purchaseNo}
                            </Info>

                            <Info label="Purchase Date">
                              {formatDate(initialPurchase?.purchaseDate)}
                            </Info>

                            <Info label="Amount">
                              {formatMoney(initialPurchase?.amount)}
                            </Info>

                            <Info label="Tax">
                              {formatMoney(initialPurchase?.taxAmount)}
                            </Info>

                            <Info label="Total">
                              {formatMoney(initialPurchase?.totalAmount)}
                            </Info>
                          </div>

                          {(() => {
                            const initialStockRows =
                              Array.isArray(initialPurchase?.stockItems) &&
                              initialPurchase.stockItems.length > 0
                                ? initialPurchase.stockItems
                                : initialPurchase?.referenceId
                                ? [initialPurchase]
                                : [];

                            if (!initialStockRows.length) return null;

                            return (
                              <div className="pv-gap">
                                <h4>Initial Stock Details</h4>
                                {initialStockRows.map((stock, stockIndex) => (
                                  <div
                                    className="pv-stock-item"
                                    key={stock._id || stockIndex}
                                  >
                                    <h4>Stock Item {stockIndex + 1}</h4>
                                    <div className="pv-grid">
                                      <Info label="Type">{stock.type}</Info>
                                      <Info label="Category">
                                        {getName(stock.category)}
                                      </Info>
                                      <Info label="Item">
                                        {getName(stock.referenceId)}
                                      </Info>
                                      <Info label="Quantity">{stock.quantity}</Info>
                                      <Info label="Unit">{stock.unit}</Info>
                                      <Info label="CFT">{stock.cft}</Info>
                                      <Info label="Cubic Meter">
                                        {stock.cubicMeter}
                                      </Info>
                                    </div>
                                    {stock.pieces?.length > 0 && (
                                      <PieceTable pieces={stock.pieces} />
                                    )}
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                        </HistoryCard>

                        {purchaseHistory.map((history, index) => (
                          <HistoryCard
                            key={history._id || index}
                            title={`Update ${purchaseHistory.length - index}`}
                            date={history.changedAt}
                          >
                            {["purchaseNo", "purchaseDate"].map((field) => {
                              const oldValue = history.oldData?.[field];
                              const newValue = history.newData?.[field];

                              if (
                                JSON.stringify(oldValue) ===
                                JSON.stringify(newValue)
                              ) {
                                return null;
                              }

                              return (
                                <ChangeRow
                                  key={field}
                                  label={field}
                                  oldValue={
                                    field === "purchaseDate"
                                      ? formatDate(oldValue)
                                      : oldValue
                                  }
                                  newValue={
                                    field === "purchaseDate"
                                      ? formatDate(newValue)
                                      : newValue
                                  }
                                />
                              );
                            })}
                          </HistoryCard>
                        ))}

                        <HistoryCard title="Latest Purchase Details">
                          <div className="pv-grid">
                            <Info label="Purchase No">
                              {purchase.purchaseNo}
                            </Info>

                            <Info label="Purchase Date">
                              {formatDate(purchase.purchaseDate)}
                            </Info>

                            <Info label="Supplier">
                              {purchase.supplierName}
                            </Info>
                          </div>
                        </HistoryCard>
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* 2. STOCK DETAILS */}
              <Section title="2. Stock Details">
                {(purchase.stockItems || []).length === 0 ? (
                  <p className="pv-message">
                    No stock details available.
                  </p>
                ) : (
                  (purchase.stockItems || []).map((stock, index) => {
                    const hasPieceDetails =
                      (stock.pieces?.length || 0) > 0;

                    const hasCftDetails =
                      Number(stock.cft || 0) > 0 ||
                      Number(stock.cubicMeter || 0) > 0;

                    const typeLabel =
                      stock.type === "item"
                        ? "Items"
                        : stock.type === "nail"
                        ? "Nail"
                        : stock.type === "consumable"
                        ? "Consumable"
                        : stock.type || "-";

                    return (
                      <div
                        className="pv-stock-item"
                        key={stock._id || index}
                      >
                        <h3>Stock Item {index + 1}</h3>

                        <div className="pv-grid">
                          <Info label="Type">{typeLabel}</Info>

                          <Info label="Category">
                            {getName(stock.category)}
                          </Info>

                          <Info label="Item">
                            {stock.displayName}
                          </Info>

                          <Info label="Quantity">
                            {stock.quantity}
                          </Info>

                          <Info label="Unit">
                            {stock.unit}
                          </Info>

                          {(hasPieceDetails || hasCftDetails) && (
                            <>
                              <Info label="CFT">
                                {Number(stock.cft || 0).toFixed(4)}
                              </Info>

                              <Info label="Cubic Meter">
                                {Number(stock.cubicMeter || 0).toFixed(6)}
                              </Info>
                            </>
                          )}
                        </div>

                        {hasPieceDetails && (
                          <div className="pv-gap">
                            <PieceTable pieces={stock.pieces} />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {stockHistory.length > 0 && (
                  <div className="pv-history">
                    <button
                      className="pv-history-toggle"
                      onClick={() =>
                        setShowStockHistory(!showStockHistory)
                      }
                    >
                      <span>
                        Stock Update History ({stockHistory.length})
                      </span>

                      <ChevronDown
                        className={
                          showStockHistory ? "rotated" : ""
                        }
                      />
                    </button>

                    {showStockHistory && (
                      <div className="pv-history-content">
                        {stockHistory.map((entry, index) => {
                          const stockUpdateNumber =
                            stockUpdateCount -
                            stockHistory
                              .slice(0, index)
                              .filter(
                                (item) => item.operation !== "PURCHASE_IN"
                              ).length;

                          return (
                            <HistoryCard
                              key={entry._id || index}
                              title={
                                entry.operation === "PURCHASE_IN"
                                  ? "Initial Purchase Stock"
                                  : `Stock Update ${stockUpdateNumber}`
                              }
                              date={entry.changedAt}
                            >
                              <p className="pv-stock-history-label">
                                Stock: {entry.stockLabel || "Stock"}
                              </p>
                              <div className="pv-stock-comparison">
                                <div>
                                  <h4>Before Update</h4>
                                  <StockSnapshot stock={entry.oldStock} />
                                </div>

                                <div>
                                  <h4>After Update</h4>
                                  <StockSnapshot stock={entry.newStock} />
                                </div>
                              </div>
                            </HistoryCard>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* 3. SUPPLIER DETAILS */}
              <Section title="3. Supplier Details">
                <div className="pv-grid pv-grid-3">
                  <Info label="Supplier Name">
                    {purchase.supplierName}
                  </Info>

                  <Info label="Phone">{purchase.supplierPhone}</Info>

                  <Info label="Address">
                    {purchase.supplierAddress}
                  </Info>
                </div>

                {supplierHistory.length > 0 && (
                  <div className="pv-history">
                    <button
                      className="pv-history-toggle"
                      onClick={() =>
                        setShowSupplierHistory(!showSupplierHistory)
                      }
                    >
                      <span>
                        Supplier Update History ({supplierHistory.length})
                      </span>

                      <ChevronDown
                        className={
                          showSupplierHistory ? "rotated" : ""
                        }
                      />
                    </button>

                    {showSupplierHistory && (
                      <div className="pv-history-content">
                        {supplierHistory.map((history, index) => (
                          <HistoryCard
                            key={history._id || index}
                            title={`Supplier Update ${
                              supplierHistory.length - index
                            }`}
                            date={history.changedAt}
                          >
                            {[
                              "supplierName",
                              "supplierPhone",
                              "supplierAddress",
                            ].map((field) => {
                              const oldValue = history.oldData?.[field];
                              const newValue = history.newData?.[field];

                              if (oldValue === newValue) return null;

                              return (
                                <ChangeRow
                                  key={field}
                                  label={field}
                                  oldValue={oldValue}
                                  newValue={newValue}
                                />
                              );
                            })}
                          </HistoryCard>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* 4. AMOUNT DETAILS */}
              <Section title="4. Amount Details">
                <div className="pv-grid">
                  <Info label="Amount">
                    {formatMoney(purchase.amount)}
                  </Info>

                  <Info label="Tax">
                    {formatMoney(purchase.taxAmount)}
                  </Info>

                  <Info label="Total">
                    {formatMoney(purchase.totalAmount)}
                  </Info>

                  <Info label="Paid">
                    {formatMoney(purchase.paidAmount)}
                  </Info>

                  <Info label="Pending">
                    {formatMoney(purchase.pendingAmount)}
                  </Info>
                </div>

                <div className="pv-gap">
                  <span className={`pv-badge ${statusClass}`}>
                    {purchase.paymentStatus || "Unpaid"}
                  </span>
                </div>

                {amountHistory.length > 0 && (
                  <div className="pv-history">
                    <button
                      className="pv-history-toggle"
                      onClick={() =>
                        setShowAmountHistory(!showAmountHistory)
                      }
                    >
                      <span>
                        Amount Update History ({amountHistory.length})
                      </span>

                      <ChevronDown
                        className={
                          showAmountHistory ? "rotated" : ""
                        }
                      />
                    </button>

                    {showAmountHistory && (
                      <div className="pv-history-content">
                        {amountHistory.map((history, index) => (
                          <HistoryCard
                            key={history._id || index}
                            title={`Amount Update ${
                              amountHistory.length - index
                            }`}
                            date={history.changedAt}
                          >
                            {["amount", "taxAmount", "totalAmount"].map(
                              (field) => {
                                const oldValue = history.oldData?.[field];
                                const newValue = history.newData?.[field];

                                if (oldValue === newValue) return null;

                                return (
                                  <ChangeRow
                                    key={field}
                                    label={field}
                                    oldValue={formatMoney(oldValue)}
                                    newValue={formatMoney(newValue)}
                                  />
                                );
                              }
                            )}
                          </HistoryCard>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* 5. PAYMENT HISTORY */}
              <Section title="5. Payment History">
                <div className="purchase-table-wrap">
                  <table className="purchase-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Date</th>
                        <th>Amount (₹)</th>
                        <th>Mode</th>
                        <th>Reference No</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>

                    <tbody>
                      {!purchase.paymentHistory?.length ? (
                        <tr>
                          <td colSpan="6" className="purchase-empty">
                            No payments added.
                          </td>
                        </tr>
                      ) : (
                        paymentHistory.map((payment, index) => (
                          <tr key={payment._id || index}>
                            <td>{index + 1}</td>
                            <td>{formatDate(payment.paymentDate)}</td>
                            <td>{formatMoney(payment.amount)}</td>
                            <td>{payment.paymentMode || "-"}</td>
                            <td>{payment.referenceNo || "-"}</td>
                            <td>{payment.remarks || "-"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {paymentEditHistory.length > 0 && (
                  <div className="pv-history">
                    <div className="pv-history-title">
                      Payment Edit History ({paymentEditHistory.length})
                    </div>

                    <div className="pv-history-content">
                      {paymentEditHistory.map((edit, index) => (
                        <HistoryCard
                          key={edit._id || index}
                          title={`Payment ${edit.paymentNumber} - Edit ${edit.editNumber}`}
                          date={edit.changedAt}
                        >
                          {edit.oldAmount !== undefined && (
                            <ChangeRow
                              label="Amount"
                              oldValue={formatMoney(edit.oldAmount)}
                              newValue={formatMoney(edit.newAmount)}
                            />
                          )}

                          {edit.oldPaymentDate !== undefined && (
                            <ChangeRow
                              label="Payment Date"
                              oldValue={formatDateTime(edit.oldPaymentDate)}
                              newValue={formatDateTime(edit.newPaymentDate)}
                            />
                          )}

                          {edit.oldPaymentMode !== undefined && (
                            <ChangeRow
                              label="Payment Mode"
                              oldValue={edit.oldPaymentMode}
                              newValue={edit.newPaymentMode}
                            />
                          )}

                          {edit.oldRemarks !== undefined && (
                            <ChangeRow
                              label="Remarks"
                              oldValue={edit.oldRemarks}
                              newValue={edit.newRemarks}
                            />
                          )}
                        </HistoryCard>
                      ))}
                    </div>
                  </div>
                )}
              </Section>

              {/* 6. REMARKS */}
              <Section title="6. Purchase Remarks">
                <div className="pv-remarks-panel">
                  {(() => {
                    const normalizedRemarks = String(purchase.remarks || "")
                      .replace(/\\+n/g, "\n")
                      .replace(/\r\n?/g, "\n")
                      .trim();

                    // Show only the user's remarks here. Stock cards below are
                    // rendered from structured stockItems data, not parsed text.
                    const remarkLines = normalizedRemarks
                      .split(/\n/)
                      .map((line) => line.trim())
                      .filter(Boolean);

                    const stockHeaderIndex = remarkLines.findIndex((line) =>
                      /^stock details\s*:/i.test(line)
                    );

                    const otherLines = stockHeaderIndex >= 0
                      ? remarkLines
                          .slice(0, stockHeaderIndex)
                          .filter(Boolean)
                      : remarkLines;

                    const stockRows =
                      Array.isArray(purchase.stockItems) &&
                      purchase.stockItems.length > 0
                        ? purchase.stockItems
                        : purchase.referenceId
                        ? [purchase]
                        : [];

                    // Parse saved Product / Transport / Loading-Unloading breakup from remarks.
                    const readCharge = (label) => {
                      const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                      const match = normalizedRemarks.match(
                        new RegExp(
                          `^${escapedLabel}:\\s*Amount\\s*₹?([\\d,]+(?:\\.\\d+)?)\\s*\\|\\s*Tax\\s*([\\d.]+)%\\s*₹?([\\d,]+(?:\\.\\d+)?)\\s*\\|\\s*Total\\s*₹?([\\d,]+(?:\\.\\d+)?)`,
                          "im"
                        )
                      );
                      if (!match) return null;
                      const number = (value) => Number(String(value).replace(/,/g, "")) || 0;
                      return {
                        amount: number(match[1]),
                        percent: number(match[2]),
                        tax: number(match[3]),
                        total: number(match[4]),
                      };
                    };

                    const amountBreakup = [
                      { label: "Product", data: readCharge("Product") },
                      { label: "Transport", data: readCharge("Transport") },
                      { label: "Loading/Unloading", data: readCharge("Loading/Unloading") },
                    ].filter((row) => row.data);

                    const overallMatch = normalizedRemarks.match(
                      /^Overall:\\s*Amount\\s*₹?([\\d,]+(?:\\.\\d+)?)\\s*\\|\\s*Tax\\s*₹?([\\d,]+(?:\\.\\d+)?)\\s*\\|\\s*Full Amount\\s*₹?([\\d,]+(?:\\.\\d+)?)/im
                    );
                    const overallAmount = overallMatch
                      ? Number(overallMatch[3].replace(/,/g, "")) || 0
                      : Number(purchase.totalAmount || 0);

                    // Bill Quantity, Received Quantity and Rate Details
                    const billQuantityMatch = normalizedRemarks.match(
                      /Bill Quantity\s*=\s*([\d,]+(?:\.\d+)?)\s*([a-z]+)/i
                    );

                    const receivedQuantityMatch = normalizedRemarks.match(
                      /Received Quantity\s*=\s*([\d,]+(?:\.\d+)?)\s*([a-z]+)/i
                    );

                    const actualRateMatch = normalizedRemarks.match(
                      /Actual Rate\s*=\s*₹?\s*([\d,]+(?:\.\d+)?)\s*\/\s*([a-z]+)/i
                    );

                    const effectiveRateMatch = normalizedRemarks.match(
                      /effective rate\s*₹?\s*([\d,]+(?:\.\d+)?)\s*\/\s*([a-z]+)/i
                    );

                    const parseNumber = (value) =>
                      Number(String(value || "").replace(/,/g, "")) || 0;

                    const purchaseQuantityDetails = {
                      billQuantity: billQuantityMatch
                        ? parseNumber(billQuantityMatch[1])
                        : null,
                      billUnit: billQuantityMatch?.[2] || "",
                      receivedQuantity: receivedQuantityMatch
                        ? parseNumber(receivedQuantityMatch[1])
                        : null,
                      receivedUnit: receivedQuantityMatch?.[2] || "",
                      actualRate: actualRateMatch
                        ? parseNumber(actualRateMatch[1])
                        : null,
                      actualRateUnit: actualRateMatch?.[2] || "",
                      effectiveRate: effectiveRateMatch
                        ? parseNumber(effectiveRateMatch[1])
                        : null,
                      effectiveRateUnit: effectiveRateMatch?.[2] || "",
                    };

                    const hasPurchaseQuantityDetails =
                      purchaseQuantityDetails.billQuantity !== null ||
                      purchaseQuantityDetails.receivedQuantity !== null ||
                      purchaseQuantityDetails.actualRate !== null ||
                      purchaseQuantityDetails.effectiveRate !== null;

                    return (
                      <>
                        {otherLines.length > 0 && (
                          <p className="pv-remarks-text">
                            {otherLines.join("\n")}
                          </p>
                        )}

                        {hasPurchaseQuantityDetails && (
                          <div className="pv-remarks-amount-group">
                            <div className="pv-remarks-subtitle">
                              Purchase Quantity & Rate Details
                            </div>

                            <div className="pv-grid">
                              {purchaseQuantityDetails.billQuantity !== null && (
                                <Info label="Bill Quantity">
                                  {purchaseQuantityDetails.billQuantity.toLocaleString("en-IN")} {purchaseQuantityDetails.billUnit}
                                </Info>
                              )}

                              {purchaseQuantityDetails.receivedQuantity !== null && (
                                <Info label="Received Quantity">
                                  {purchaseQuantityDetails.receivedQuantity.toLocaleString("en-IN")} {purchaseQuantityDetails.receivedUnit}
                                </Info>
                              )}

                              {purchaseQuantityDetails.actualRate !== null && (
                                <Info label="Actual Rate">
                                  {formatMoney(purchaseQuantityDetails.actualRate)} / {purchaseQuantityDetails.actualRateUnit}
                                </Info>
                              )}

                              {purchaseQuantityDetails.effectiveRate !== null && (
                                <Info label="Effective Rate">
                                  {formatMoney(purchaseQuantityDetails.effectiveRate)} / {purchaseQuantityDetails.effectiveRateUnit}
                                </Info>
                              )}
                            </div>
                          </div>
                        )}

                        {stockRows.length > 0 && (
                          <div className="pv-remarks-stock-group">
                            <div className="pv-remarks-subtitle">
                              Stock Details
                            </div>

                            <div className="purchase-table-wrap">
                              <table className="purchase-table">
                                <thead>
                                  <tr>
                                    <th>#</th>
                                    <th>Item Name</th>
                                    <th>Type</th>
                                    <th>Size</th>
                                    <th>Quantity</th>
                                    <th>Rate</th>
                                    <th>Amount</th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {stockRows.map((stock, index) => {
                                    const pieces = Array.isArray(stock.pieces)
                                      ? stock.pieces
                                      : [];

                                    const size = pieces
                                      .map((piece) =>
                                        [
                                          piece.width,
                                          piece.height,
                                          piece.inch,
                                        ]
                                          .filter(
                                            (value) =>
                                              value !== null &&
                                              value !== undefined &&
                                              value !== ""
                                          )
                                          .join(" × ")
                                      )
                                      .filter(Boolean)
                                      .join(", ");

                                    const rateUnit =
                                      pieces.length > 0
                                        ? "piece"
                                        : stock.unit || "unit";

                                    return (
                                      <tr key={stock._id || index}>
                                        <td>{index + 1}</td>
                                        <td>
                                          {stock.displayName ||
                                            getName(stock.referenceId, "Stock")}
                                        </td>
                                        <td>{stock.type || "-"}</td>
                                        <td>{size || "-"}</td>
                                        <td>
                                          {stock.quantity ?? "-"}{" "}
                                          {stock.unit || ""}
                                        </td>
                                        <td>
                                          {formatMoney(stock.rate)} / {rateUnit}
                                        </td>
                                        <td>{formatMoney(stock.amount)}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {amountBreakup.length > 0 && (
                          <div className="pv-remarks-amount-group">
                            <div className="pv-remarks-amount-head">
                              <div className="pv-remarks-subtitle">Amount Breakup</div>
                              <span className="pv-remarks-full-amount">
                                Full Amount {formatMoney(overallAmount)}
                              </span>
                            </div>

                            <div className="pv-remarks-amount-grid">
                              {amountBreakup.map(({ label, data }) => (
                                <article className="pv-remarks-amount-card" key={label}>
                                  <h4>{label}</h4>
                                  <div className="pv-remarks-amount-values">
                                    <div>
                                      <span>Amount</span>
                                      <strong>{formatMoney(data.amount)}</strong>
                                    </div>
                                    <div>
                                      <span>Tax ({data.percent}%)</span>
                                      <strong>{formatMoney(data.tax)}</strong>
                                    </div>
                                  </div>
                                  <div className="pv-remarks-amount-total">
                                    <span>Total</span>
                                    <strong>{formatMoney(data.total)}</strong>
                                  </div>
                                </article>
                              ))}
                            </div>
                          </div>
                        )}

                        {!normalizedRemarks && stockRows.length === 0 && (
                          <p className="pv-remarks-text">-</p>
                        )}
                      </>
                    );
                  })()}
                </div>

                {remarksHistory.length > 0 && (
                  <div className="pv-history">
                    <button
                      className="pv-history-toggle"
                      onClick={() =>
                        setShowRemarksHistory(!showRemarksHistory)
                      }
                    >
                      <span>
                        Remarks Update History ({remarksHistory.length})
                      </span>

                      <ChevronDown
                        className={
                          showRemarksHistory ? "rotated" : ""
                        }
                      />
                    </button>

                    {showRemarksHistory && (
                      <div className="pv-history-content">
                        {remarksHistory.map((history, index) => (
                          <HistoryCard
                            key={history._id || index}
                            title={`Remarks Update ${
                              remarksHistory.length - index
                            }`}
                            date={history.changedAt}
                          >
                            <ChangeRow
                              label="Remarks"
                              oldValue={history.oldData?.remarks}
                              newValue={history.newData?.remarks}
                            />
                          </HistoryCard>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default PurchaseView;