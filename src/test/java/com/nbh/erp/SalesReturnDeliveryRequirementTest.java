package com.nbh.erp;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.controller.SalesReturnController;
import com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest;
import com.nbh.erp.salesreturn.dto.CustomerReturnRequest;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.salesreturn.service.*;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.product.repository.ProductRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class SalesReturnDeliveryRequirementTest {
 @Test void customerReturnsUseTheCustomerWorkflowWithoutADelivery(){
  var returns=mock(SalesReturnService.class);var deliveries=mock(DeliveryReturnService.class);
  var controller=new SalesReturnController(returns,deliveries,mock(SalesReturnReasonService.class),mock(ProductRepository.class));
  controller.customerReturn(null);
  verify(returns).createCustomerReturn(null);
  assertThrows(BusinessException.class,()->controller.createSalesReturn(null));
  verifyNoInteractions(deliveries);
 }

 @Test void onlyOnDeliveryDeliveredAndPickupInvoicesWithProductAreEligible() {
  var returnsRepo = mock(SalesReturnRepository.class);
  var invoiceRepo = mock(InvoiceRepository.class);
  var customerRepo = mock(CustomerRepository.class);
  var productRepo = mock(ProductRepository.class);
  var idempotency = mock(com.nbh.erp.common.service.IdempotencyService.class);
  var sequenceService = mock(com.nbh.erp.sequence.service.DocumentSequenceService.class);
  var auditLog = mock(com.nbh.erp.audit.service.AuditLogService.class);
  var creditNotesRepo = mock(com.nbh.erp.salesreturn.repository.CreditNoteRepository.class);

  var service = new SalesReturnService(idempotency, returnsRepo, creditNotesRepo, null, null, invoiceRepo, productRepo, customerRepo, null, sequenceService, null, auditLog, null, null, null);
  var customer = Customer.builder().id(1L).isActive(true).build();
  var warehouse = Warehouse.builder().id(2L).name("Main").build();
  var product = Product.builder().id(3L).sku("P-3").name("Item").build();
  var otherProduct = Product.builder().id(99L).sku("P-99").name("Uninvoiced").build();
  var pending = Invoice.builder().id(10L).invoiceNumber("INV-10").invoiceDate(LocalDate.now().minusDays(1))
          .customer(customer).warehouse(warehouse).status("COMPLETED").deliveryStatus("PENDING")
          .subtotal(new BigDecimal("100")).netTotal(new BigDecimal("100")).build();
  pending.setItems(List.of(InvoiceItem.builder().id(100L).invoice(pending).product(product).warehouse(warehouse)
          .quantity(new BigDecimal("5")).unitPrice(new BigDecimal("20")).totalPrice(new BigDecimal("100")).build()));
  var scheduled = Invoice.builder().id(14L).invoiceNumber("INV-14").invoiceDate(LocalDate.now().minusDays(1))
          .customer(customer).warehouse(warehouse).status("COMPLETED").deliveryStatus("SCHEDULED")
          .subtotal(new BigDecimal("100")).netTotal(new BigDecimal("100")).build();
  scheduled.setItems(List.of(InvoiceItem.builder().id(104L).invoice(scheduled).product(product).warehouse(warehouse)
          .quantity(new BigDecimal("5")).unitPrice(new BigDecimal("20")).totalPrice(new BigDecimal("100")).build()));
  var onDelivery = Invoice.builder().id(12L).invoiceNumber("INV-12").invoiceDate(LocalDate.now())
          .customer(customer).warehouse(warehouse).status("COMPLETED").deliveryStatus("OUT_FOR_DELIVERY")
          .subtotal(new BigDecimal("100")).netTotal(new BigDecimal("100")).build();
  onDelivery.setItems(List.of(InvoiceItem.builder().id(102L).invoice(onDelivery).product(product).warehouse(warehouse)
          .quantity(new BigDecimal("3")).unitPrice(new BigDecimal("25")).totalPrice(new BigDecimal("75")).build()));
  var delivered = Invoice.builder().id(11L).invoiceNumber("INV-11").invoiceDate(LocalDate.now())
          .customer(customer).warehouse(warehouse).status("COMPLETED").deliveryStatus("DELIVERED")
          .subtotal(new BigDecimal("100")).netTotal(new BigDecimal("100")).build();
  delivered.setItems(List.of(InvoiceItem.builder().id(101L).invoice(delivered).product(product).warehouse(warehouse)
          .quantity(new BigDecimal("4")).unitPrice(new BigDecimal("25")).totalPrice(new BigDecimal("100")).build()));
  var pickup = Invoice.builder().id(13L).invoiceNumber("INV-13").invoiceDate(LocalDate.now())
          .customer(customer).warehouse(warehouse).status("COMPLETED").deliveryStatus("PICKUP")
          .subtotal(new BigDecimal("50")).netTotal(new BigDecimal("50")).build();
  pickup.setItems(List.of(InvoiceItem.builder().id(103L).invoice(pickup).product(product).warehouse(warehouse)
          .quantity(new BigDecimal("2")).unitPrice(new BigDecimal("25")).totalPrice(new BigDecimal("50")).build()));

  when(customerRepo.findById(1L)).thenReturn(Optional.of(customer));
  when(customerRepo.findByIdForUpdate(1L)).thenReturn(Optional.of(customer));
  when(returnsRepo.findActiveCustomerDrafts(1L, null)).thenReturn(List.of());
  when(returnsRepo.returnedQuantity(any())).thenReturn(BigDecimal.ZERO);
  when(invoiceRepo.findReturnableCustomerInvoices(1L)).thenReturn(List.of(pending, scheduled, onDelivery, delivered, pickup));

  var eligible = service.eligibleLines(1L, null, null);
  assertEquals(3, eligible.size());
  assertEquals(List.of(12L, 11L, 13L), eligible.stream().map(com.nbh.erp.salesreturn.dto.ReturnableLine::invoiceId).toList());

  when(invoiceRepo.findByIdForUpdate(10L)).thenReturn(Optional.of(pending));
  var directReq = new CreateSalesReturnRequest(10L, "CREDIT_NOTE", LocalDate.now(), "Return", List.of());
  var ex = assertThrows(BusinessException.class, () -> service.createSalesReturn(directReq));
  assertTrue(ex.getMessage().contains("delivered invoices"));

  when(invoiceRepo.lockReturnableCustomerInvoices(1L)).thenReturn(List.of(pending, scheduled));
  var custReq = new CustomerReturnRequest(1L, LocalDate.now(), "Wrong",
          List.of(new CustomerReturnRequest.ProductReturn(3L, BigDecimal.ONE, "RESTOCKABLE", "Wrong")),
          List.of(new CustomerReturnRequest.ExpectedAllocation(100L, BigDecimal.ONE)));
  assertThrows(BusinessException.class, () -> service.createCustomerReturn(custReq));

  // Uninvoiced / pending-only product cannot be added even as REJECTED
  when(productRepo.findById(99L)).thenReturn(Optional.of(otherProduct));
  var rejectedUninvoiced = new CustomerReturnRequest(1L, LocalDate.now(), "Damaged",
          List.of(new CustomerReturnRequest.ProductReturn(99L, BigDecimal.ONE, "REJECTED", "Damaged")), List.of());
  assertThrows(BusinessException.class, () -> service.createCustomerReturn(rejectedUninvoiced));

  // REJECTED is allowed when customer has an eligible On Delivery / Delivered / Pickup invoice for that product
  when(invoiceRepo.lockReturnableCustomerInvoices(1L)).thenReturn(List.of(onDelivery));
  when(productRepo.findById(3L)).thenReturn(Optional.of(product));
  when(sequenceService.generateReturnNumber()).thenReturn("RTN-REJECTED-1");
  when(returnsRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
  var rejectedOnDelivery = new CustomerReturnRequest(1L, LocalDate.now(), "Damaged box",
          List.of(new CustomerReturnRequest.ProductReturn(3L, BigDecimal.ONE, "REJECTED", "Damaged box")), List.of());
  var created = service.createCustomerReturn(rejectedOnDelivery);
  assertEquals(1, created.size());
  assertEquals("REJECTED", created.getFirst().getStatus());
  var entity = com.nbh.erp.salesreturn.entity.SalesReturn.builder()
          .id(77L).returnNumber("RTN-REJECTED-1").customer(customer).returnDate(LocalDate.now()).status("REJECTED").build();
  entity.setItems(List.of(com.nbh.erp.salesreturn.entity.SalesReturnItem.builder()
          .id(1L).salesReturn(entity).product(product).conditionType("REJECTED")
          .quantity(new BigDecimal("2")).unitPrice(new BigDecimal("75")).totalAmount(new BigDecimal("150")).build()));
  var dto = com.nbh.erp.delivery.dto.RejectedReturnDto.from(entity);
  assertEquals(new BigDecimal("150"), dto.totalAmount());
 }
}
