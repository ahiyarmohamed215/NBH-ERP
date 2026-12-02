package com.nbh.erp.delivery.dto;
import java.math.BigDecimal;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
public record InvoiceReconciliation(@NotNull Long invoiceId,@NotNull Long expectedVersion,
 @NotNull @Size(max=200) List<@Valid ReturnLine> returns,@NotNull @Size(max=20) List<@Valid Collection> payments,String returnReason){
 public record ReturnLine(@NotNull Long invoiceItemId,@NotNull @DecimalMin("0.01") @Digits(integer=10,fraction=2) BigDecimal quantity,@Pattern(regexp="RESTOCKABLE|DAMAGED") @NotNull String condition){}
 public record Collection(@NotNull @DecimalMin("0.01") @Digits(integer=13,fraction=2) BigDecimal amount,@NotNull @Pattern(regexp="CASH|CHEQUE|BANK_TRANSFER|CARD|ONLINE|CREDIT|BILL_TO_BILL") String method,@Size(max=100) String reference,Boolean settlePreviousOutstanding){
  public Collection(BigDecimal amount, String method, String reference) {
   this(amount, method, reference, Boolean.FALSE);
  }
 }
}
