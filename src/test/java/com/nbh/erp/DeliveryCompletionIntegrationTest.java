package com.nbh.erp;
import com.nbh.erp.delivery.service.*;
import com.nbh.erp.delivery.dto.*;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.entity.*;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.common.exception.BusinessException;
import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;import java.math.*;import java.time.*;
import static org.junit.jupiter.api.Assertions.*;
@SpringBootTest
class DeliveryCompletionIntegrationTest{
 @Autowired DeliveryCompletionService completion;@Autowired DeliveryRepository trips;@Autowired InvoiceRepository invoices;@Autowired InvoiceService invoiceService;@Autowired StockService stock;
 @Autowired com.nbh.erp.customer.repository.CustomerRepository customers;@Autowired com.nbh.erp.warehouse.repository.WarehouseRepository warehouses;
 @Autowired com.nbh.erp.category.repository.CategoryRepository categories;@Autowired com.nbh.erp.product.repository.ProductRepository products;
 @Autowired com.nbh.erp.payment.repository.PaymentRepository payments;@Autowired com.nbh.erp.salesreturn.repository.SalesReturnRepository returns;@Autowired TransactionTemplate tx;
 static BigDecimal n(String value){return new BigDecimal(value);}
 record Fixture(Long trip,Long warehouse,Long product,List<Long> invoices){}
 @BeforeEach void auth(){principal("ROLE_ADMIN");}
 void principal(String authority){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("delivery-test",null,List.of(new SimpleGrantedAuthority(authority))));}
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 Fixture fixture(int count){return tx.execute(status->{
  String key="DC-"+UUID.randomUUID().toString().substring(0,8);
  var customer=customers.save(com.nbh.erp.customer.entity.Customer.builder().customerCode(key).name("Trip customer").creditLimit(n("10000")).isActive(true).build());
  var warehouse=warehouses.save(com.nbh.erp.warehouse.entity.Warehouse.builder().code(key).name("Trip warehouse").isActive(true).build());
  var category=categories.save(com.nbh.erp.category.entity.Category.builder().code(key).name(key).build());
  var product=products.save(com.nbh.erp.product.entity.Product.builder().sku(key).name("Trip part").category(category).defaultWarehouse(warehouse).sellingPrice(n("10")).costPrice(n("1")).isActive(true).build());
  stock.increaseStock(warehouse.getId(),product.getId(),n("10"),n("1"),"GRN",key,"Stock after issued trip units");
  var trip=trips.save(Delivery.builder().deliveryNumber(key).warehouse(warehouse).status("IN_TRANSIT").departureTime(LocalDateTime.now().minusHours(2)).startOdometer(100d).invoices(new ArrayList<>()).build());
  var ids=new ArrayList<Long>();for(int index=0;index<count;index++){
   var invoice=Invoice.builder().invoiceNumber(key+"-"+index).customer(customer).warehouse(warehouse).invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo"))).status("COMPLETED").subtotal(n("100")).cashDiscountAmount(n("5")).netTotal(n("95")).balanceAmount(n("95")).stockDeducted(true).delivery(trip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
   invoice.getItems().add(InvoiceItem.builder().invoice(invoice).product(product).warehouse(warehouse).quantity(n("10")).unitPrice(n("10")).costPrice(n("1")).totalPrice(n("100")).build());invoices.saveAndFlush(invoice);trip.getInvoices().add(invoice);ids.add(invoice.getId());
  }trips.saveAndFlush(trip);return new Fixture(trip.getId(),warehouse.getId(),product.getId(),ids);
 });}
 InvoiceReconciliation entry(Fixture f,int index,String quantity,List<InvoiceReconciliation.Collection> payments){var dto=invoiceService.getInvoiceById(f.invoices().get(index));return new InvoiceReconciliation(dto.getId(),dto.getRecordVersion(),quantity==null?List.of():List.of(new InvoiceReconciliation.ReturnLine(dto.getItems().getFirst().getId(),n(quantity),"RESTOCKABLE")),payments,"Customer returned products");}
 UpdateDeliveryStatusRequest request(List<InvoiceReconciliation> entries){return UpdateDeliveryStatusRequest.builder().returnTime(LocalDateTime.now()).endOdometer(120d).notes("Checked driver receipts").reconciliation(entries).build();}
 InvoiceReconciliation.Collection payment(String amount,String method){return new InvoiceReconciliation.Collection(n(amount),method,method.equals("CASH")?"":"REF-01");}
 @Autowired com.nbh.erp.salesreturn.service.DeliveryReturnService deliveryReturns;
 @Autowired com.nbh.erp.salesreturn.service.SalesReturnService salesReturnService;
 @Autowired com.nbh.erp.salesreturn.repository.CreditNoteRepository creditNotes;
 @Autowired com.nbh.erp.salesreturn.service.CreditNoteService credits;
 @Autowired com.nbh.erp.delivery.service.DeliveryService deliveryService;
 @Test void cancellationReversesGoodStockAndAcceptedPerformanceOnly(){
  for(String condition:List.of("RESTOCKABLE","DAMAGED","REJECTED")){
   var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
   var line=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("2"),condition,"Returned goods");
   var result=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(line))).getFirst();
   assertEquals(0,n(condition.equals("REJECTED")?"0":"19").compareTo(returns.getCustomerReturnsBetween(bill.getCustomerId(),LocalDate.now(),LocalDate.now())));
   assertEquals(0,n(condition.equals("RESTOCKABLE")?"12":"10").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
   assertTrue(completion.preview(f.trip()).salesReturns().isEmpty());
   salesReturnService.cancelSalesReturn(result.getId(),"Customer changed request");
   assertEquals(0,n("10").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
   assertEquals(0,n("0").compareTo(returns.getCustomerReturnsBetween(bill.getCustomerId(),LocalDate.now(),LocalDate.now())));
   assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(bill.getId()).getBalanceAmount()));
   assertThrows(BusinessException.class,()->salesReturnService.cancelSalesReturn(result.getId(),"Again"));
  }
 }
 @Test void cancellationReversesAppliedCreditAndRetainsOriginalCustomerPayment(){
  var f=fixture(2);var source=invoiceService.getInvoiceById(f.invoices().getLast());
  tx.executeWithoutResult(status->{var bill=invoices.findById(source.getId()).orElseThrow();bill.setPaidAmount(n("95"));bill.setBalanceAmount(n("0"));bill.setStatus("PAID");invoices.save(bill);});
  var line=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(source.getItems().getFirst().getId(),n("2"),"DAMAGED","Broken");
  var result=deliveryReturns.create(f.trip(),source.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(line))).getFirst();
  assertEquals(0,n("19").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  var note=creditNotes.findBySalesReturnId(result.getId()).orElseThrow();credits.apply(note.getId(),f.invoices().getFirst(),n("19"));
  salesReturnService.cancelSalesReturn(result.getId(),"Cancelled");
  assertEquals("VOID",creditNotes.findById(note.getId()).orElseThrow().getStatus());
  assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(source.getId()).getPaidAmount()));
  assertEquals(0,n("0").compareTo(invoiceService.getInvoiceById(source.getId()).getBalanceAmount()));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(f.invoices().getFirst()).getBalanceAmount()));
 }
 @Test void rejectedGoodsQueueFiltersCustomersPreventsDuplicatesAndReleasesCancelledTrips(){
  var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  var result=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("1"),"REJECTED","Not accepted")))).getFirst();
  assertEquals(1,deliveryService.pendingRejected(f.invoices()).size());
  var other=fixture(1);assertTrue(deliveryService.pendingRejected(other.invoices()).isEmpty());
  var request=com.nbh.erp.delivery.dto.CreateDeliveryRequest.builder().isDraft(true).invoiceIds(f.invoices()).rejectedReturnIds(List.of(result.getId())).build();
  var scheduled=deliveryService.createDelivery(request);assertEquals(1,scheduled.getRejectedReturns().size());assertTrue(deliveryService.pendingRejected(f.invoices()).isEmpty());
  assertThrows(BusinessException.class,()->deliveryService.createDelivery(request));
  tx.executeWithoutResult(status->{var trip=trips.findById(scheduled.getId()).orElseThrow();trip.setStatus("CANCELLED");trips.save(trip);});
  assertEquals(1,deliveryService.pendingRejected(f.invoices()).size());
  assertThrows(BusinessException.class,()->deliveryService.createDelivery(com.nbh.erp.delivery.dto.CreateDeliveryRequest.builder().isDraft(true).invoiceIds(other.invoices()).rejectedReturnIds(List.of(result.getId())).build()));
  salesReturnService.cancelSalesReturn(result.getId(),"Voided");assertTrue(deliveryService.pendingRejected(f.invoices()).isEmpty());
 }
 @Test void goodCancellationUsesOriginalLineWarehouse(){
  var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  Long otherWarehouse=tx.execute(status->{var other=warehouses.save(com.nbh.erp.warehouse.entity.Warehouse.builder().code("WH-"+UUID.randomUUID().toString().substring(0,8)).name("Other warehouse").isActive(true).build());var source=invoices.findById(bill.getId()).orElseThrow();source.getItems().getFirst().setWarehouse(other);invoices.save(source);return other.getId();});
  var created=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("2"),"RESTOCKABLE","Wrong item")))).getFirst();
  assertEquals(0,n("2").compareTo(stock.getAvailableStock(otherWarehouse,f.product())));
  salesReturnService.cancelSalesReturn(created.getId(),"Cancelled");
  assertEquals(0,n("0").compareTo(stock.getAvailableStock(otherWarehouse,f.product())));assertEquals(0,n("10").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
 }
 @Test void unusedReturnCreditIsAppliedOnDeliveryAndCancellationRestoresBothInvoices(){
  var f=fixture(2);var source=invoiceService.getInvoiceById(f.invoices().getLast());
  tx.executeWithoutResult(status->{var bill=invoices.findById(source.getId()).orElseThrow();bill.setPaidAmount(n("95"));bill.setBalanceAmount(n("0"));bill.setStatus("PAID");invoices.save(bill);});
  var created=deliveryReturns.create(f.trip(),source.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(source.getItems().getFirst().getId(),n("2"),"DAMAGED","Broken")))).getFirst();
  assertEquals(0,n("19").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()),entry(f,1,null,List.of()))));
  assertEquals(0,n("76").compareTo(accounts.account(source.getCustomerId()).outstandingBalance()));assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  salesReturnService.cancelSalesReturn(created.getId(),"Cancelled after delivery");assertEquals(0,n("95").compareTo(accounts.account(source.getCustomerId()).outstandingBalance()));
 }
 @Test void rejectedGoodsMustBeConfirmedAndNeverAffectInventoryOrBalances(){
  var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  var created=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("1"),"REJECTED","Not accepted")))).getFirst();
  tx.executeWithoutResult(status->{var record=returns.findById(created.getId()).orElseThrow();record.setRejectedDelivery(trips.findById(f.trip()).orElseThrow());returns.save(record);});
  var req=request(List.of(entry(f,0,null,List.of())));assertThrows(BusinessException.class,()->completion.complete(f.trip(),req));req.setRejectedGoodsConfirmed(true);completion.complete(f.trip(),req);
  assertEquals("DELIVERED",deliveryService.getDeliveryById(f.trip()).getRejectedReturns().getFirst().deliveryStatus());assertEquals(0,n("10").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));assertEquals(0,n("95").compareTo(accounts.account(bill.getCustomerId()).outstandingBalance()));
 }
 @Test void directReturnCreationNeverSavesAnUnfinishedDraft(){
  var f=fixture(1);var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());var customerId=invoice.getCustomerId();var itemId=invoice.getItems().getFirst().getId();
  var invalid=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(itemId,n("11"),"RESTOCKABLE","Wrong part");
  assertThrows(BusinessException.class,()->deliveryReturns.create(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(invalid))));assertNull(deliveryReturns.get(f.trip(),customerId));
  var valid=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(itemId,n("2"),"RESTOCKABLE","Wrong part");
  var posted=deliveryReturns.create(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(valid)));
  assertEquals(1,posted.size());assertNull(deliveryReturns.get(f.trip(),customerId));assertTrue(deliveryReturns.forTrip(f.trip()).isEmpty());
 }
 @Test void deliveryReturnCanUseEarlierCustomerInvoiceOutsideTheTrip(){
  var f=fixture(2);var earlierId=f.invoices().getFirst();var latestId=f.invoices().getLast();
  tx.executeWithoutResult(status->{var trip=trips.findById(f.trip()).orElseThrow();trip.getInvoices().removeIf(invoice->invoice.getId().equals(earlierId));trips.saveAndFlush(trip);var earlier=invoices.findById(earlierId).orElseThrow();earlier.setDelivery(null);earlier.setDeliveryStatus("DELIVERED");invoices.saveAndFlush(earlier);});
  var latest=invoiceService.getInvoiceById(latestId);var customerId=latest.getCustomerId();var earlier=invoiceService.getInvoiceById(earlierId);
  assertEquals(2,deliveryReturns.eligible(f.trip(),customerId,null).size());
  var lines=List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(latest.getItems().getFirst().getId(),n("10"),"RESTOCKABLE","Wrong part"),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(earlier.getItems().getFirst().getId(),n("1"),"RESTOCKABLE","Wrong part"));
  var draft=deliveryReturns.save(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,lines));
  var created=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(2,created.size());
  assertTrue(created.stream().anyMatch(document->document.getInvoiceId().equals(earlierId)));assertTrue(created.stream().allMatch(document->document.getDeliveryId().equals(f.trip())));
 }
 @Test void sharedDeliveryDraftDoesNotPostUntilCreatedAndCannotBeCountedTwice(){
  var f=fixture(2);var latest=invoiceService.getInvoiceById(f.invoices().getLast());var customerId=latest.getCustomerId();
  var sourceId=latest.getItems().getFirst().getId();
  assertEquals(1,deliveryReturns.options(customerId).size());
  assertEquals(2,deliveryReturns.eligible(f.trip(),customerId,null).size());
  var line=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(sourceId,n("2"),"RESTOCKABLE","Wrong item delivered");
  var draft=deliveryReturns.save(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,List.of(line)));
  assertEquals(1,deliveryReturns.get(f.trip(),customerId).lines().size());assertEquals(1,deliveryReturns.savedDrafts().stream().filter(d->d.deliveryId().equals(f.trip())).count());
  assertEquals(0,n("10").compareTo(stock.getStockBalance(f.warehouse(),f.product()).getQuantity()));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(latest.getId()).getBalanceAmount()));
  assertEquals(1,completion.preview(f.trip()).returnDrafts().size());
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()),entry(f,1,null,List.of())))));
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,List.of(line))));
  var created=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(1,created.size());
  assertEquals(f.trip(),created.getFirst().getDeliveryId());assertEquals("Wrong item delivered",created.getFirst().getItems().getFirst().getReason());
  var displayed=created.getFirst().getItems().getFirst();assertEquals(0,n("10").compareTo(displayed.getOriginalUnitPrice()));assertEquals(latest.getInvoiceNumber(),displayed.getInvoiceNumber());assertEquals(latest.getInvoiceDate(),displayed.getInvoiceDate());
  assertEquals(0,n("19").compareTo(created.getFirst().getTotalAmount()));
  var retry=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(created.getFirst().getId(),retry.getFirst().getId());
  assertEquals(0,n("12").compareTo(stock.getStockBalance(f.warehouse(),f.product()).getQuantity()));
  var preview=completion.preview(f.trip());assertTrue(preview.returnDrafts().isEmpty());assertEquals(1,preview.salesReturns().size());
  assertEquals(0,n("76").compareTo(invoiceService.getInvoiceById(latest.getId()).getBalanceAmount()));
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()),entry(f,1,null,List.of(payment("30","CASH"))))));
  assertTrue(deliveryReturns.options(customerId).isEmpty());
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(draft.recordVersion(),List.of(line))));
 }
 @Test void deliveryDraftMustUseTheCustomersNewestInvoiceAndRejectOtherDeliveries(){
  var f=fixture(2);var old=invoiceService.getInvoiceById(f.invoices().getFirst());var latest=invoiceService.getInvoiceById(f.invoices().getLast());
  var oldLine=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(old.getItems().getFirst().getId(),n("1"),"DAMAGED","Broken");
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),old.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,List.of(oldLine))));
  var line=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(latest.getItems().getFirst().getId(),n("1"),"DAMAGED","Broken");
  var first=deliveryReturns.save(f.trip(),old.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,List.of(line)));
  var second=deliveryReturns.save(f.trip(),old.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(first.recordVersion(),List.of(line)));
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),old.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(first.recordVersion(),List.of())));
  var other=fixture(1);var otherInvoice=invoiceService.getInvoiceById(other.invoices().getFirst());
  assertThrows(BusinessException.class,()->deliveryReturns.eligible(f.trip(),otherInvoice.getCustomerId(),null));
  var foreign=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(otherInvoice.getItems().getFirst().getId(),n("1"),"RESTOCKABLE","Wrong");
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),old.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(second.recordVersion(),List.of(foreign))));
  deliveryReturns.submit(f.trip(),old.getCustomerId(),second.recordVersion());
  assertEquals(0,n("10").compareTo(stock.getStockBalance(f.warehouse(),f.product()).getQuantity()),"Damaged returns must not increase sellable inventory");
 }
 @Test void returnBeyondRemainingDebtAndNewCollectionBecomeCustomerCredit(){
  var f=fixture(1);
  tx.executeWithoutResult(status->{var bill=invoices.findById(f.invoices().getFirst()).orElseThrow();bill.setPaidAmount(n("85"));bill.setBalanceAmount(n("10"));bill.setStatus("PARTIAL");invoices.save(bill);});
  completion.complete(f.trip(),request(List.of(entry(f,0,"2",List.of(payment("5","CASH"))))));
  var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  assertEquals(0,n("0").compareTo(bill.getBalanceAmount()));
  assertEquals(0,n("14").compareTo(accounts.account(bill.getCustomerId()).advanceBalance()));
 }
 @Test void mixedReturnCreditAndPaymentAdvanceFollowPreviewInvoiceOrder(){
  var f=fixture(3);var source=invoiceService.getInvoiceById(f.invoices().getLast());
  tx.executeWithoutResult(status->{var bill=invoices.findById(source.getId()).orElseThrow();bill.setPaidAmount(n("95"));bill.setBalanceAmount(n("0"));bill.setStatus("PAID");invoices.save(bill);});
  deliveryReturns.create(f.trip(),source.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(source.getItems().getFirst().getId(),n("2"),"DAMAGED","Broken"))));
  var http=new org.springframework.mock.web.MockHttpServletRequest();http.addHeader("Idempotency-Key",UUID.randomUUID().toString());
  org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(new org.springframework.web.context.request.ServletRequestAttributes(http));
  try {completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("85","CASH"))),entry(f,1,null,List.of()),entry(f,2,null,List.of()))));}
  finally {org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();}
  assertEquals(0,n("0").compareTo(invoiceService.getInvoiceById(f.invoices().getFirst()).getBalanceAmount()));
  assertEquals(0,n("86").compareTo(invoiceService.getInvoiceById(f.invoices().get(1)).getBalanceAmount()));
  assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
 }
 @Test void partialCashAndReturnsKeepDiscountAndCompleteTripOnce(){
  var f=fixture(1);var entry=entry(f,0,"2",List.of(payment("30","CASH")));
  var result=completion.complete(f.trip(),request(List.of(entry)));assertEquals("DELIVERED",result.getStatus());
  var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());assertEquals("PARTIAL",invoice.getPaymentStatus());assertEquals("DELIVERED",invoice.getDeliveryStatus());assertEquals(0,n("5").compareTo(invoice.getCashDiscountAmount()));assertEquals(0,n("19").compareTo(invoice.getReturnedAmount()));assertEquals(0,n("46").compareTo(invoice.getBalanceAmount()));assertEquals(0,n("12").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
  assertEquals(1,payments.findByInvoiceId(invoice.getId()).size());assertEquals(0,n("46").compareTo(customers.findById(invoice.getCustomerId()).orElseThrow().getCurrentBalance()));
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(entry))));assertEquals(1,payments.findByInvoiceId(invoice.getId()).size());
 }
 @Test void nonCashRemovesCashDiscountBeforeReturnsAndCollection(){
  var f=fixture(1);completion.complete(f.trip(),request(List.of(entry(f,0,"2",List.of(payment("40","CHEQUE"))))));
  var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());assertEquals(0,invoice.getCashDiscountAmount().signum());assertEquals(0,n("100").compareTo(invoice.getNetTotal()));assertEquals(0,n("20").compareTo(invoice.getReturnedAmount()));assertEquals(0,n("40").compareTo(invoice.getBalanceAmount()));assertEquals("CHEQUE",invoice.getPaymentMethod());
 }
 @Test void mixedReceiptsAreSeparateAndDoNotRetainCashDiscount(){
  var f=fixture(1);completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("20","CASH"),payment("30","BANK_TRANSFER"))))));
  var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());assertEquals(2,payments.findByInvoiceId(invoice.getId()).size());assertEquals("MIXED",invoice.getPaymentMethod());assertEquals(0,n("50").compareTo(invoice.getBalanceAmount()));assertEquals(0,invoice.getCashDiscountAmount().signum());
 }
 @Test void deliveredCanRemainPaymentPending(){var f=fixture(1);completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()))));var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());assertEquals("PENDING",invoice.getPaymentStatus());assertEquals("DELIVERED",invoice.getDeliveryStatus());assertEquals(0,n("95").compareTo(invoice.getBalanceAmount()));}
 @Test void invalidSecondInvoiceRollsBackFirstReturnReceiptStockAndTrip(){
  var f=fixture(2);long before=returns.count();var entries=List.of(entry(f,0,"2",List.of(payment("20","CASH"))),entry(f,1,null,List.of(new InvoiceReconciliation.Collection(n("20"),"CHEQUE",""))));
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(entries)));
  assertEquals("IN_TRANSIT",trips.findById(f.trip()).orElseThrow().getStatus());assertEquals(before,returns.count());assertEquals(0,n("10").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
  for(var id:f.invoices()){assertEquals(0,payments.findByInvoiceId(id).size());assertEquals(0,invoiceService.getInvoiceById(id).getReturnedAmount().signum());}
 }
 @Test void rejectsStaleForeignMissingAndDuplicateInvoiceEntries(){
  var f=fixture(1);var other=fixture(1);var valid=entry(f,0,null,List.of());
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of())));assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(valid,valid))));assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(entry(other,0,null,List.of())))));
  tx.executeWithoutResult(status->{var invoice=invoices.findById(f.invoices().getFirst()).orElseThrow();invoice.setNotes("Changed");invoices.saveAndFlush(invoice);});
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(valid))));assertEquals("IN_TRANSIT",trips.findById(f.trip()).orElseThrow().getStatus());
 }
 @Test void deliveryPermissionAloneCannotRecordPaymentsOrReturns(){
  var f=fixture(1);var collected=entry(f,0,null,List.of(payment("10","CASH")));var returned=entry(f,0,"1",List.of());principal("DELIVERY_MANAGE");
  assertThrows(org.springframework.security.access.AccessDeniedException.class,()->completion.complete(f.trip(),request(List.of(collected))));assertThrows(org.springframework.security.access.AccessDeniedException.class,()->completion.complete(f.trip(),request(List.of(returned))));assertEquals("IN_TRANSIT",trips.findById(f.trip()).orElseThrow().getStatus());
 }
 @Autowired com.nbh.erp.customer.service.CustomerAccountService accounts;
 @Autowired com.nbh.erp.payment.service.PaymentService paymentService;
 @Test void onlyDeliveredInvoicesBecomeOutstandingAndExcessIsAnAdvance(){
  var f=fixture(1);var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());
  assertEquals(0,accounts.account(invoice.getCustomerId()).outstandingBalance().signum());
  assertTrue(invoiceService.getCustomerInvoices(invoice.getCustomerId(),true).isEmpty());
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("120","CASH"))))));
  var posted=invoiceService.getInvoiceById(invoice.getId());assertEquals(0,posted.getBalanceAmount().signum());
  assertEquals(0,n("95").compareTo(posted.getPaidAmount()));
  assertEquals(0,n("25").compareTo(accounts.account(invoice.getCustomerId()).advanceBalance()));
  assertEquals(0,accounts.account(invoice.getCustomerId()).outstandingBalance().signum());
  assertEquals(2,payments.findByCustomerId(invoice.getCustomerId()).size());
 }
 @Test void availableAdvancePaysTheDeliveredBalanceAndIsNeverAppliedTwice(){
  var f=fixture(1);var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());
  paymentService.processPayment(com.nbh.erp.payment.dto.CreatePaymentRequest.builder().customerId(invoice.getCustomerId()).amount(n("30")).paymentType("ADVANCE").paymentMethod("CASH").build());
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()))));
  var posted=invoiceService.getInvoiceById(invoice.getId());assertEquals(0,n("65").compareTo(posted.getBalanceAmount()));
  assertEquals(0,n("30").compareTo(posted.getPaidAmount()));assertEquals(0,n("65").compareTo(accounts.account(invoice.getCustomerId()).outstandingBalance()));
  assertEquals(0,accounts.account(invoice.getCustomerId()).advanceBalance().signum());
  assertEquals(0,paymentService.applyAvailableAdvances(invoice.getId()).signum());
  assertEquals(0,n("65").compareTo(invoiceService.getInvoiceById(invoice.getId()).getTotalAmountToPay()),"Current delivered invoice must not be counted twice");
 }
 @Test void excessOnOneInvoiceBecomesCreditForTheNextInvoiceOnTheTrip(){
  var f=fixture(2);completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("120","CASH"))),entry(f,1,null,List.of()))));
  var first=invoiceService.getInvoiceById(f.invoices().getFirst());var second=invoiceService.getInvoiceById(f.invoices().getLast());
  assertEquals(0,first.getBalanceAmount().signum());assertEquals(0,n("70").compareTo(second.getBalanceAmount()));
  assertEquals(0,n("25").compareTo(second.getAdvanceAppliedAmount()));
  assertEquals(0,n("70").compareTo(accounts.account(first.getCustomerId()).outstandingBalance()));
  assertEquals(0,accounts.account(first.getCustomerId()).advanceBalance().signum());
 }
 @Test void deliveryCompletionRejectsReturnEntryAndDoesNotConsumeManualReturnCredits(){
  var f=fixture(1);var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());
  var request=new com.nbh.erp.salesreturn.dto.CustomerReturnRequest(invoice.getCustomerId(),LocalDate.now(),"Damaged",List.of(new com.nbh.erp.salesreturn.dto.CustomerReturnRequest.ProductReturn(f.product(),n("1"),"DAMAGED","Damaged")),List.of(new com.nbh.erp.salesreturn.dto.CustomerReturnRequest.ExpectedAllocation(invoice.getItems().getFirst().getId(),n("1"))));
  var returned=salesReturnService.createCustomerReturn(request).getFirst();var available=returned.getAvailableCredit();
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(entry(f,0,"1",List.of())))));
  assertTrue(completion.preview(f.trip()).salesReturns().isEmpty());assertTrue(completion.preview(f.trip()).returnDrafts().isEmpty());
  assertEquals(0,completion.preview(f.trip()).invoices().getFirst().invoice().getCustomerAdvanceBalance().signum());
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("20","CASH"))))));
  assertEquals(0,available.compareTo(salesReturnService.getSalesReturnById(returned.getId()).getAvailableCredit()));
  assertEquals(0,n("75").compareTo(invoiceService.getInvoiceById(invoice.getId()).getBalanceAmount()));
 }

}
