import React from 'react';
import { Printer, Warehouse } from 'lucide-react';
import { buildDeliveryLoadingSheet, formatOthersSummary } from '../utils/deliveryLoadingSheet';
import StatusBadge from './StatusBadge';

/**
 * Unified delivery loading sheet displaying per-warehouse, per-invoice packing
 * quantities (Boxes, Bags, P. Bags, Others) alongside warehouse and trip totals.
 */
export default function DeliveryLoadingSheet({ trip, warehouses = [], onPrintLoadingSheet }) {
  const sheet = buildDeliveryLoadingSheet(trip, warehouses);

  return (
    <div className="delivery-loading-sheet" aria-label="Delivery loading sheet">
      <div className="delivery-loading-summary-bar">
        <div className="delivery-loading-kpis">
          <span>Warehouses <strong>{sheet.totals.warehouseCount}</strong></span>
          <span>Invoices <strong>{sheet.totals.invoiceCount}</strong></span>
          <span>Box <strong>{sheet.totals.boxes}</strong></span>
          <span>Bag <strong>{sheet.totals.bags}</strong></span>
          <span>P. Bag <strong>{sheet.totals.pBags}</strong></span>
          <span>Others <strong>{formatOthersSummary(sheet.totals.others, sheet.totals.othersText)}</strong></span>
        </div>
        {onPrintLoadingSheet && (
          <button
            type="button"
            className="purchase-inspection-table-print"
            aria-label="Print Loading Sheet"
            onClick={onPrintLoadingSheet}
          >
            <Printer size={15} /> Print Loading Sheet
          </button>
        )}
      </div>

      {sheet.warehouses.length === 0 ? (
        <div className="delivery-loading-empty">
          No invoices or warehouse packing counts found for this delivery.
        </div>
      ) : (
        <div className="delivery-loading-warehouses">
          {sheet.warehouses.map(group => (
            <section className="delivery-loading-warehouse-card" key={group.warehouseKey} aria-label={`Loading sheet for ${group.warehouseName}`}>
              <header className="delivery-loading-warehouse-header">
                <div className="delivery-loading-warehouse-title">
                  <Warehouse size={16} aria-hidden="true" />
                  <h4>{group.warehouseName}{group.warehouseCode ? ` · ${group.warehouseCode}` : ''}</h4>
                  <span>{group.rows.length} {group.rows.length === 1 ? 'invoice' : 'invoices'}</span>
                </div>
                <div className="delivery-loading-warehouse-totals">
                  <span>Box <b>{group.totals.boxes}</b></span>
                  <span>Bag <b>{group.totals.bags}</b></span>
                  <span>P. Bag <b>{group.totals.pBags}</b></span>
                  <span>Others <b>{formatOthersSummary(group.totals.others, group.totals.othersText)}</b></span>
                </div>
              </header>
              <div className="erp-table-frame erp-table-scroll delivery-loading-table-wrap">
                <table className="erp-table delivery-loading-table">
                  <thead>
                    <tr>
                      <th className="erp-table-heading">Invoice</th>
                      <th className="erp-table-heading">Customer</th>
                      <th className="erp-table-heading purchase-inspection-number">Box</th>
                      <th className="erp-table-heading purchase-inspection-number">Bag</th>
                      <th className="erp-table-heading purchase-inspection-number">P. Bag</th>
                      <th className="erp-table-heading purchase-inspection-number">Others</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map(row => (
                      <tr key={`${group.warehouseKey}-${row.invoiceId}`}>
                        <td>
                          <strong>{row.invoiceNumber}</strong>
                          {row.isSpecial && <> <StatusBadge status="URGENT" label="Urgent" /></>}
                        </td>
                        <td>
                          <span>{row.customerName}</span>
                          {row.customerAddress && row.customerAddress !== '—' && <small>{row.customerAddress}</small>}
                        </td>
                        <td className="purchase-inspection-number">{row.boxes}</td>
                        <td className="purchase-inspection-number">{row.bags}</td>
                        <td className="purchase-inspection-number">{row.pBags}</td>
                        <td className="purchase-inspection-number">{formatOthersSummary(row.others, row.othersText)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>Total</td>
                      <td className="purchase-inspection-number"><strong>{group.totals.boxes}</strong></td>
                      <td className="purchase-inspection-number"><strong>{group.totals.bags}</strong></td>
                      <td className="purchase-inspection-number"><strong>{group.totals.pBags}</strong></td>
                      <td className="purchase-inspection-number"><strong>{formatOthersSummary(group.totals.others, group.totals.othersText)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
