package com.nbh.erp.salesreturn.service;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import java.math.BigDecimal;
import java.math.RoundingMode;

/** All values come from the posted sale; return clients cannot supply their own price. */
public final class ReturnPricing {
 private ReturnPricing() {}
 public record Breakdown(BigDecimal gross,BigDecimal posPercentageDiscount,BigDecimal posAmountDiscount,
                         BigDecimal invoiceDiscount,BigDecimal cashDiscount,BigDecimal tax,BigDecimal net) {}
 private static BigDecimal portion(BigDecimal amount,BigDecimal quantity,BigDecimal sold) {
  return amount.multiply(quantity).divide(sold,2,RoundingMode.HALF_UP);
 }
 public static Breakdown calculate(Invoice invoice,InvoiceItem line,BigDecimal quantity) {
  BigDecimal gross=line.getUnitPrice().multiply(quantity).setScale(2,RoundingMode.HALF_UP);
  BigDecimal percentage=portion(line.getUnitPrice().multiply(line.getQuantity()).multiply(line.getDiscountRate()).divide(new BigDecimal("100"),2,RoundingMode.HALF_UP),quantity,line.getQuantity());
  BigDecimal fixed=portion(line.getDiscountAmount(),quantity,line.getQuantity());
  if(invoice.getSubtotal().signum()==0)return new Breakdown(gross,percentage,fixed,BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO);
  BigDecimal basis=line.getTotalPrice().multiply(quantity).divide(line.getQuantity(),12,RoundingMode.HALF_UP);
  BigDecimal overall=basis.multiply(invoice.getDiscountAmount()).divide(invoice.getSubtotal(),2,RoundingMode.HALF_UP);
  BigDecimal cash=basis.multiply(invoice.getCashDiscountAmount()).divide(invoice.getSubtotal(),2,RoundingMode.HALF_UP);
  BigDecimal tax=basis.multiply(invoice.getTaxAmount()).divide(invoice.getSubtotal(),2,RoundingMode.HALF_UP);
  BigDecimal net=basis.multiply(invoice.getNetTotal()).divide(invoice.getSubtotal(),2,RoundingMode.HALF_UP);
  // Absorb proportional rounding into tax so the displayed components always reconcile.
  tax=net.subtract(gross.subtract(percentage).subtract(fixed).subtract(overall).subtract(cash));
  return new Breakdown(gross,percentage,fixed,overall,cash,tax,net);
 }
}
