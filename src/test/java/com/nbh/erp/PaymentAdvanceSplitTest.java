package com.nbh.erp;
import com.nbh.erp.payment.service.PaymentService;
import com.nbh.erp.payment.dto.CreatePaymentRequest;
import com.nbh.erp.payment.dto.PaymentDto;
import com.nbh.erp.payment.entity.Payment;
import com.nbh.erp.payment.repository.*;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.common.exception.BusinessException;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class PaymentAdvanceSplitTest {
 @Test void excessInvoiceCollectionIsRecordedAsAnAdvanceWithoutChangingRefundValidation(){
  var receipts=mock(PaymentRepository.class);var invoices=mock(InvoiceRepository.class);var customers=mock(CustomerRepository.class);
  var idempotency=mock(com.nbh.erp.common.service.IdempotencyService.class);
  var service=new PaymentService(idempotency,receipts,invoices,customers,mock(com.nbh.erp.sequence.service.DocumentSequenceService.class),mock(com.nbh.erp.audit.service.AuditLogService.class),mock(com.nbh.erp.customer.service.CustomerBalanceService.class),mock(PaymentAllocationRepository.class));
  var customer=Customer.builder().id(1L).name("Customer").isActive(true).build();
  var invoice=Invoice.builder().id(2L).invoiceNumber("INV2").customer(customer).status("COMPLETED").netTotal(new BigDecimal("95")).balanceAmount(new BigDecimal("95")).build();
  when(invoices.findByIdForUpdate(2L)).thenReturn(Optional.of(invoice));when(customers.findByIdForUpdate(1L)).thenReturn(Optional.of(customer));
  var request=CreatePaymentRequest.builder().invoiceId(2L).amount(new BigDecimal("120")).paymentType("REFUND").paymentMethod("CASH").build();
  assertThrows(BusinessException.class,()->service.processPayment(request));verify(receipts,never()).save(any());
  request.setPaymentType("ADVANCE");assertThrows(BusinessException.class,()->service.processPayment(request));verify(receipts,never()).save(any());
  var saved=new ArrayList<Payment>();when(receipts.save(any(Payment.class))).thenAnswer(call->{Payment p=call.getArgument(0);p.setId((long)saved.size()+1);saved.add(p);return p;});
  when(idempotency.complete(any(),any(),any())).thenAnswer(call->call.getArgument(2));request.setPaymentType("INVOICE_PAYMENT");
  var result=service.processPayment(request);assertEquals(2,saved.size());assertEquals("INVOICE_PAYMENT",saved.get(0).getPaymentType());assertEquals("ADVANCE",saved.get(1).getPaymentType());
  assertEquals(0,new BigDecimal("95").compareTo(invoice.getPaidAmount()));assertEquals(0,invoice.getBalanceAmount().signum());assertEquals(0,new BigDecimal("25").compareTo(result.getAdvanceAmount()));
  assertSame(invoice,saved.get(1).getSourceInvoice());assertEquals(saved.get(0).getPaymentNumber(),saved.get(1).getSourcePaymentNumber());assertEquals(0,new BigDecimal("120").compareTo(saved.get(1).getCollectedAmount()));
  assertEquals("INV2",PaymentDto.from(saved.get(1)).getSourceInvoiceNumber());assertEquals(0,new BigDecimal("95").compareTo(PaymentDto.from(saved.get(1)).getSourceInvoiceAmount()));
  assertEquals(0,new BigDecimal("120").compareTo(saved.stream().map(Payment::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add)));
 }
}
