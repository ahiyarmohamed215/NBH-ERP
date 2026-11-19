package com.nbh.erp.sales.service;

/** Customer-facing invoice lifecycle labels; accounting status codes stay internal. */
public final class InvoiceDocumentStatus {
 private InvoiceDocumentStatus() {}
 public static String label(String status) {
  String value=status==null?"CREATED":status.trim().toUpperCase(java.util.Locale.ROOT);
  return switch(value) {
   case "VOIDED","CANCELLED","CANCELED","INVOICE_CANCELLED" -> "CANCELLED";
   case "","COMPLETED","PAID","PARTIAL","CREATED","INVOICE_CREATED" -> "CREATED";
   default -> value.replace('_',' ');
  };
 }
}
