package com.nbh.erp;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.dto.SalesReturnDto;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class SalesReturnSettlementTest {
 @Test void countsOriginalInvoiceDeductionsWithoutPretendingTheyAreCreditAllocations(){
  var record=SalesReturn.builder().returnType("CREDIT_NOTE").totalAmount(new BigDecimal("1274.00")).build();
  assertEquals(new BigDecimal("1274.00"),SalesReturnService.originalInvoiceDeduction(record,null));
  assertEquals(new BigDecimal("774.00"),SalesReturnService.originalInvoiceDeduction(record,new BigDecimal("500.00")));
  record.setCarryForwardCredit(true);assertEquals(BigDecimal.ZERO,SalesReturnService.originalInvoiceDeduction(record,null));
  record.setCarryForwardCredit(false);record.setStatus("CANCELLED");assertEquals(BigDecimal.ZERO,SalesReturnService.originalInvoiceDeduction(record,null));
 }
 @Test void customerFacingBatchShowsDeductedWhenOriginalInvoiceWasReduced(){
  var part=SalesReturnDto.builder().status("GOOD_RETURN").invoiceNumber("INV-2026-000004").items(List.of()).totalAmount(new BigDecimal("1274.00")).originalInvoiceDeduction(new BigDecimal("1274.00")).build();
  var document=SalesReturnService.combineDocument(List.of(part));
  assertEquals("DEDUCTED_IN_INVOICE",document.getSettlementStatus());assertEquals("Deducted in Invoice",document.getSettlementStatusLabel());
  assertEquals(BigDecimal.ZERO,document.getAppliedCredit());
  part.setAvailableCredit(new BigDecimal("500.00"));part.setOriginalInvoiceDeduction(new BigDecimal("774.00"));
  assertEquals("DEDUCTED_IN_INVOICE",SalesReturnService.combineDocument(List.of(part)).getSettlementStatus());
 }
 @Test void mixedSr8KeepsRejectedHandbackSeparateFromTheDamagedDeduction(){
  var damaged=SalesReturnDto.builder().id(8L).status("DAMAGED").totalAmount(new BigDecimal("992.75")).originalInvoiceDeduction(new BigDecimal("992.75")).items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("DAMAGED").build())).build();
  var other=SalesReturnDto.builder().id(9L).status("GOOD_RETURN").totalAmount(new BigDecimal("3000.00")).originalInvoiceDeduction(new BigDecimal("3000.00")).items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("DAMAGED").build(),SalesReturnDto.SalesReturnItemDto.builder().conditionType("REJECTED").build())).build();
  var result=SalesReturnService.combineDocument(List.of(damaged,other));
  assertEquals("MIXED",result.getCondition());assertEquals(List.of("DAMAGED","REJECTED"),result.getConditions());assertEquals("DEDUCTED_IN_INVOICE",result.getSettlementStatus());assertEquals(new BigDecimal("3992.75"),result.getTotalAmount());
  var rejected=SalesReturnDto.builder().status("REJECTED").items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("REJECTED").build())).appliedCredit(BigDecimal.TEN).originalInvoiceDeduction(BigDecimal.TEN).build();
  com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(rejected);assertEquals("NOT_ADDED_TO_DELIVERY",rejected.getSettlementStatus());
  rejected.setRejectedDeliveryId(42L);rejected.setRejectedDeliveryStatus("RESCHEDULED");com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(rejected);assertEquals("ADDED_TO_DELIVERY",rejected.getSettlementStatus());
  rejected.setRejectedDeliveryStatus("DELIVERED");com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(rejected);assertEquals("RETURNED_TO_CUSTOMER",rejected.getSettlementStatus());
  rejected.setRejectedDeliveryStatus("CANCELLED");com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(rejected);assertEquals("NOT_ADDED_TO_DELIVERY",rejected.getSettlementStatus());
 }

 @Test void cancelledFirstPartDoesNotHideTheRemainingActiveReturn(){
  var cancelled=SalesReturnDto.builder().status("CANCELLED").items(List.of()).build();
  var active=SalesReturnDto.builder().status("DAMAGED").availableCredit(BigDecimal.TEN).items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("DAMAGED").build())).build();
  var result=SalesReturnService.combineDocument(List.of(cancelled,active));
  assertEquals("DAMAGED",result.getCondition());assertEquals("CREDIT_AVAILABLE",result.getSettlementStatus());
 }

 @Test void originalInvoiceDeductionBlocksEditingOnTheServer(){
  var returns=org.mockito.Mockito.mock(com.nbh.erp.salesreturn.repository.SalesReturnRepository.class);
  var notes=org.mockito.Mockito.mock(com.nbh.erp.salesreturn.repository.CreditNoteRepository.class);
  var customers=org.mockito.Mockito.mock(com.nbh.erp.customer.repository.CustomerRepository.class);
  var customer=com.nbh.erp.customer.entity.Customer.builder().id(1L).build();
  var record=SalesReturn.builder().id(8L).customer(customer).status("DAMAGED").returnType("CREDIT_NOTE").totalAmount(new BigDecimal("992.75")).build();
  org.mockito.Mockito.when(returns.findByIdForUpdate(8L)).thenReturn(java.util.Optional.of(record));
  org.mockito.Mockito.when(customers.findByIdForUpdate(1L)).thenReturn(java.util.Optional.of(customer));
  org.mockito.Mockito.when(notes.findBySalesReturnId(8L)).thenReturn(java.util.Optional.empty());
  var service=new SalesReturnService(null,returns,notes,null,null,null,null,customers,null,null,null,null,null,null,null);
  var error=assertThrows(com.nbh.erp.common.exception.BusinessException.class,()->service.updateSalesReturn(8L,null));
  assertTrue(error.getMessage().contains("deducted from the original invoice"));
  org.mockito.Mockito.verify(returns,org.mockito.Mockito.never()).save(org.mockito.ArgumentMatchers.any());
 }

 @Test void editRulesFollowSettlementRatherThanTheCreatedTableLabel(){
  for(var condition:List.of("GOOD_RETURN","DAMAGED","REJECTED","DRAFT")){
   var row=SalesReturnDto.builder().status(condition).items(List.of()).build();
   com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(row);assertTrue(row.getEditable(),condition);
   if(!"DRAFT".equals(condition)){
    row.setAppliedCredit(BigDecimal.ONE);com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(row);assertFalse(row.getEditable());row.setAppliedCredit(BigDecimal.ZERO);
    row.setRejectedDeliveryId(1L);row.setRejectedDeliveryStatus("DELIVERED");com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(row);assertFalse(row.getEditable());
    row.setRejectedDeliveryStatus("CANCELLED");com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(row);assertTrue(row.getEditable());
   }
  }
  var refunded=SalesReturnDto.builder().status("GOOD_RETURN").returnType("REFUND").refundAmount(BigDecimal.TEN).items(List.of()).build();
  com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(refunded);assertFalse(refunded.getEditable());
  var cancelled=SalesReturnDto.builder().status("CANCELLED").items(List.of()).build();com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(cancelled);assertFalse(cancelled.getEditable());
 }
 @Test void oneLockedPartLocksTheEntireCreatedReturn(){
  var available=SalesReturnDto.builder().status("DAMAGED").items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("DAMAGED").build())).availableCredit(BigDecimal.TEN).build();
  var rejected=SalesReturnDto.builder().status("REJECTED").items(List.of(SalesReturnDto.SalesReturnItemDto.builder().conditionType("REJECTED").build())).rejectedDeliveryId(2L).rejectedDeliveryStatus("DELIVERED").build();
  com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(available);com.nbh.erp.salesreturn.service.SalesReturnStatus.apply(rejected);
  assertFalse(SalesReturnService.combineDocument(List.of(available,rejected)).getEditable());
 }

}
