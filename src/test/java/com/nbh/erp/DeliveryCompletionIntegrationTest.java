package com.nbh.erp;
import com.nbh.erp.delivery.service.*;
import com.nbh.erp.delivery.dto.*;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.entity.*;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customergroup.entity.CustomerGroup;
import com.nbh.erp.customergroup.repository.CustomerGroupRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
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
   var line=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("2"),condition,"Returned goods",f.product());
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
  assertEquals(0,n("19").compareTo(credits.availableForCustomer(source.getCustomerId())));
  assertEquals(0,accounts.account(source.getCustomerId()).advanceBalance().signum());
  var note=creditNotes.findBySalesReturnId(result.getId()).orElseThrow();credits.apply(note.getId(),f.invoices().getFirst(),n("19"));
  salesReturnService.cancelSalesReturn(result.getId(),"Cancelled");
  assertEquals("VOID",creditNotes.findById(note.getId()).orElseThrow().getStatus());
  assertEquals(0,n("0").compareTo(credits.availableForCustomer(source.getCustomerId())));
  assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(source.getId()).getPaidAmount()));
  assertEquals(0,n("0").compareTo(invoiceService.getInvoiceById(source.getId()).getBalanceAmount()));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(f.invoices().getFirst()).getBalanceAmount()));
 }
 @Test void rejectedGoodsQueueFiltersCustomersPreventsDuplicatesAndReleasesCancelledTrips(){
  var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  var result=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("1"),"REJECTED","Not accepted",f.product())))).getFirst();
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
  assertEquals(0,n("19").compareTo(credits.availableForCustomer(source.getCustomerId())));
  assertEquals(0,accounts.account(source.getCustomerId()).advanceBalance().signum());
  var note=creditNotes.findBySalesReturnId(created.getId()).orElseThrow();
  credits.apply(note.getId(),f.invoices().getFirst(),n("19"));
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of()),entry(f,1,null,List.of()))));
  assertEquals(0,n("76").compareTo(accounts.account(source.getCustomerId()).outstandingBalance()));
  assertEquals(0,n("0").compareTo(credits.availableForCustomer(source.getCustomerId())));
  assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  salesReturnService.cancelSalesReturn(created.getId(),"Cancelled after delivery");assertEquals(0,n("95").compareTo(accounts.account(source.getCustomerId()).outstandingBalance()));
 }
 @Test void rejectedGoodsMustBeConfirmedAndNeverAffectInventoryOrBalances(){
  var f=fixture(1);var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  var created=deliveryReturns.create(f.trip(),bill.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(bill.getItems().getFirst().getId(),n("1"),"REJECTED","Not accepted",f.product())))).getFirst();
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
  var created=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(1,created.size());
  var parts=created.getFirst().getDocuments();assertEquals(2,parts.size());
  assertTrue(parts.stream().anyMatch(document->document.getInvoiceId().equals(earlierId)));assertTrue(parts.stream().allMatch(document->document.getDeliveryId().equals(f.trip())));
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
  assertThrows(BusinessException.class,()->deliveryReturns.save(f.trip(),customerId,new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save(null,List.of(line))));
  var created=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(1,created.size());
  assertEquals(f.trip(),created.getFirst().getDeliveryId());assertEquals("Wrong item delivered",created.getFirst().getItems().getFirst().getReason());
  var displayed=created.getFirst().getItems().getFirst();assertEquals(0,n("10").compareTo(displayed.getOriginalUnitPrice()));assertEquals(latest.getInvoiceNumber(),displayed.getInvoiceNumber());assertEquals(latest.getInvoiceDate(),displayed.getInvoiceDate());
  assertEquals(0,n("19").compareTo(created.getFirst().getTotalAmount()));
  var retry=deliveryReturns.submit(f.trip(),customerId,draft.recordVersion());assertEquals(created.getFirst().getId(),retry.getFirst().getId());
  assertEquals(0,n("12").compareTo(stock.getStockBalance(f.warehouse(),f.product()).getQuantity()));
  var preview=completion.preview(f.trip());assertTrue(preview.returnDrafts().isEmpty());assertEquals(1,preview.recordedReturns().size());
  assertEquals(0,n("19").compareTo(credits.availableForCustomer(customerId)));
  assertEquals(0,n("95").compareTo(invoiceService.getInvoiceById(latest.getId()).getBalanceAmount()));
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
  var initial=invoiceService.getInvoiceById(f.invoices().getFirst());
  var created=deliveryReturns.create(f.trip(),initial.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(initial.getItems().getFirst().getId(),n("2"),"RESTOCKABLE","Returned goods")))).getFirst();
  var note=creditNotes.findBySalesReturnId(created.getId()).orElseThrow();
  credits.apply(note.getId(),initial.getId(),n("10"));
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("5","CASH"))))));
  var bill=invoiceService.getInvoiceById(f.invoices().getFirst());
  assertEquals(0,n("0").compareTo(bill.getBalanceAmount()));
  assertEquals(0,n("5").compareTo(accounts.account(bill.getCustomerId()).advanceBalance()));
  assertEquals(0,n("9").compareTo(credits.availableForCustomer(bill.getCustomerId())));
 }
 @Test void mixedReturnCreditAndPaymentAdvanceFollowPreviewInvoiceOrder(){
  var f=fixture(3);var source=invoiceService.getInvoiceById(f.invoices().getLast());
  tx.executeWithoutResult(status->{var bill=invoices.findById(source.getId()).orElseThrow();bill.setPaidAmount(n("95"));bill.setBalanceAmount(n("0"));bill.setStatus("PAID");invoices.save(bill);});
  var created=deliveryReturns.create(f.trip(),source.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(source.getItems().getFirst().getId(),n("2"),"DAMAGED","Broken")))).getFirst();
  var note=creditNotes.findBySalesReturnId(created.getId()).orElseThrow();
  credits.apply(note.getId(),f.invoices().getFirst(),n("19"));
  var http=new org.springframework.mock.web.MockHttpServletRequest();http.addHeader("Idempotency-Key",UUID.randomUUID().toString());
  org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(new org.springframework.web.context.request.ServletRequestAttributes(http));
  try {completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("85","CASH"))),entry(f,1,null,List.of()),entry(f,2,null,List.of()))));}
  finally {org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();}
  assertEquals(0,n("0").compareTo(invoiceService.getInvoiceById(f.invoices().getFirst()).getBalanceAmount()));
  assertEquals(0,n("86").compareTo(invoiceService.getInvoiceById(f.invoices().get(1)).getBalanceAmount()));
  assertEquals(0,n("0").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
 }
 @Test void partialCashAndReturnsKeepDiscountAndCompleteTripOnce(){
  var f=fixture(1);var source=invoiceService.getInvoiceById(f.invoices().getFirst());
  var created=deliveryReturns.create(f.trip(),source.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(source.getItems().getFirst().getId(),n("2"),"RESTOCKABLE","Customer returned products")))).getFirst();
  var note=creditNotes.findBySalesReturnId(created.getId()).orElseThrow();
  credits.apply(note.getId(),source.getId(),n("19"));
  var entry=entry(f,0,null,List.of(payment("30","CASH")));
  var result=completion.complete(f.trip(),request(List.of(entry)));assertEquals("DELIVERED",result.getStatus());
  var invoice=invoiceService.getInvoiceById(f.invoices().getFirst());assertEquals("PARTIAL",invoice.getPaymentStatus());assertEquals("DELIVERED",invoice.getDeliveryStatus());assertEquals(0,n("5").compareTo(invoice.getCashDiscountAmount()));assertEquals(0,n("19").compareTo(invoice.getReturnedAmount()));assertEquals(0,n("46").compareTo(invoice.getBalanceAmount()));assertEquals(0,n("12").compareTo(stock.getAvailableStock(f.warehouse(),f.product())));
  assertEquals(1,payments.findByInvoiceId(invoice.getId()).size());assertEquals(0,n("46").compareTo(customers.findById(invoice.getCustomerId()).orElseThrow().getCurrentBalance()));
  assertThrows(BusinessException.class,()->completion.complete(f.trip(),request(List.of(entry))));assertEquals(1,payments.findByInvoiceId(invoice.getId()).size());
 }
 @Test void nonCashRemovesCashDiscountBeforeReturnsAndCollection(){
  var f=fixture(1);completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("40","CHEQUE"))))));
  var afterDelivery=invoiceService.getInvoiceById(f.invoices().getFirst());
  var created=deliveryReturns.create(f.trip(),afterDelivery.getCustomerId(),new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(afterDelivery.getItems().getFirst().getId(),n("2"),"RESTOCKABLE","Returned after cheque")))).getFirst();
  var note=creditNotes.findBySalesReturnId(created.getId()).orElseThrow();
  credits.apply(note.getId(),afterDelivery.getId(),n("20"));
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
  var f=fixture(1);var inv=invoiceService.getInvoiceById(f.invoices().getFirst());
  var collected=entry(f,0,null,List.of(payment("10","CASH")));
  var returnReq=new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(inv.getItems().getFirst().getId(),n("1"),"RESTOCKABLE","Returned",f.product())));
  principal("DELIVERY_MANAGE");
  assertThrows(org.springframework.security.access.AccessDeniedException.class,()->completion.complete(f.trip(),request(List.of(collected))));
  assertThrows(org.springframework.security.access.AccessDeniedException.class,()->completion.recordReturn(f.trip(),inv.getId(),returnReq));
  assertEquals("IN_TRANSIT",trips.findById(f.trip()).orElseThrow().getStatus());
 }
 @Autowired com.nbh.erp.customer.service.CustomerAccountService accounts;
 @Autowired com.nbh.erp.payment.service.PaymentService paymentService;
 @Autowired UserRepository users;
 @Autowired RoleRepository roles;
 @Autowired CustomerGroupRepository groups;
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
  tx.executeWithoutResult(status->accounts.claimCarryBalances(invoices.findById(invoice.getId()).orElseThrow()));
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

 @Test void recordsTripActivityBeforeArrivalAndPostsCollectionsOnceAtCompletion() {
  var fixture = fixture(2);
  Long firstId = fixture.invoices().getFirst();
  Long secondId = fixture.invoices().getLast();
  long[] historicalRef = tx.execute(status -> {
   var current = invoices.findById(firstId).orElseThrow();
   var histKey = "HIST-" + UUID.randomUUID().toString().substring(0, 8);
   var histProduct = products.save(com.nbh.erp.product.entity.Product.builder().sku(histKey).name("Historical part")
       .category(current.getItems().getFirst().getProduct().getCategory()).defaultWarehouse(current.getWarehouse())
       .sellingPrice(n("10")).costPrice(n("1")).isActive(true).build());
   var previous = Invoice.builder().invoiceNumber("TRIP-RETURN-" + firstId).customer(current.getCustomer())
       .warehouse(current.getWarehouse()).status("COMPLETED").deliveryStatus("DELIVERED")
       .invoiceDate(current.getInvoiceDate().minusDays(1)).subtotal(n("50")).netTotal(n("50")).balanceAmount(n("50"))
       .items(new ArrayList<>()).build();
   previous.getItems().add(InvoiceItem.builder().invoice(previous).product(histProduct)
       .warehouse(current.getWarehouse()).quantity(n("5")).unitPrice(n("10")).costPrice(n("1")).totalPrice(n("50")).build());
   invoices.saveAndFlush(previous);
   return new long[]{previous.getItems().getFirst().getId(), histProduct.getId()};
  });
  var cash = completion.recordCollection(fixture.trip(), firstId, payment("30", "CASH"));
  var cheque = completion.recordCollection(fixture.trip(), secondId, payment("40", "CHEQUE"));
  var removed = completion.recordCollection(fixture.trip(), firstId, payment("5", "CASH"));
  completion.removeCollection(fixture.trip(), removed.id());
  completion.recordReturn(fixture.trip(), firstId,
      new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of(
          new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Line(historicalRef[0],n("2"),"RESTOCKABLE","Returned on route",historicalRef[1]))));

  principal("DELIVERY_VIEW");
  var preview = completion.preview(fixture.trip());
  assertEquals("IN_TRANSIT", preview.trip().getStatus());
  assertEquals(List.of(cash.id(), cheque.id()),preview.collections().stream().map(DeliveryCompletionService.RecordedCollection::id).toList());
  assertEquals(0,n("20").compareTo(preview.recordedReturns().getFirst().amount()));
  assertTrue(payments.findByInvoiceId(firstId).isEmpty());
  assertThrows(org.springframework.security.access.AccessDeniedException.class,
      () -> completion.recordCollection(fixture.trip(),firstId,payment("1","CASH")));

  principal("DELIVERY_MANAGE");
  var request = request(List.of(
      new InvoiceReconciliation(firstId,preview.invoices().getFirst().invoice().getRecordVersion(),List.of(),List.of(),""),
      new InvoiceReconciliation(secondId,preview.invoices().getLast().invoice().getRecordVersion(),List.of(),List.of(),"")));
  request.setReviewedCollectionIds(List.of(cash.id()));
  assertThrows(BusinessException.class,() -> completion.complete(fixture.trip(),request));
  request.setReviewedCollectionIds(List.of(cash.id(),cheque.id()));
  var returned = preview.recordedReturns().getFirst();
  request.setReviewedReturnVersions(Map.of(returned.id(),returned.version()));
  assertEquals("DELIVERED",completion.complete(fixture.trip(),request).getStatus());
  assertEquals(0,n("30").compareTo(payments.findByInvoiceId(firstId).getFirst().getAmount()));
  assertEquals(0,n("40").compareTo(payments.findByInvoiceId(secondId).getFirst().getAmount()));
  assertThrows(BusinessException.class,() -> completion.complete(fixture.trip(),request));
  assertEquals(1,payments.findByInvoiceId(firstId).size());
 }

 @Test void closesMixedTripWithPaymentTermsAndRequeuesTheUndeliveredInvoice() {
  var f = fixture(3);
  Long first = f.invoices().get(0);
  Long second = f.invoices().get(1);
  Long missed = f.invoices().get(2);
  var transfer = completion.recordCollection(f.trip(),first,payment("40","BANK_TRANSFER"));
  var incorrectCredit = completion.recordCollection(f.trip(),first,payment("59","CREDIT"));
  var billToBill = completion.recordCollection(f.trip(),second,payment("95","BILL_TO_BILL"));
  completion.recordCollection(f.trip(),missed,payment("10","CASH"));
  var firstDecision = completion.recordOutcome(f.trip(),first,new DeliveryCompletionService.OutcomeRequest("DELIVERED",null,null));
  var secondDecision = completion.recordOutcome(f.trip(),second,new DeliveryCompletionService.OutcomeRequest("DELIVERED",null,null));
  var finish = request(List.of(entry(f,0,null,List.of()),entry(f,1,null,List.of()),entry(f,2,null,List.of())));
  finish.setReviewedOutcomeVersions(Map.of(first,firstDecision.version(),second,secondDecision.version()));
  assertThrows(BusinessException.class,() -> completion.complete(f.trip(),finish));

  assertThrows(BusinessException.class,() -> completion.recordOutcome(f.trip(),missed,
      new DeliveryCompletionService.OutcomeRequest("NOT_DELIVERED",null,"   ")));
  var missedDecision = completion.recordOutcome(f.trip(),missed,
      new DeliveryCompletionService.OutcomeRequest("NOT_DELIVERED",null,"  Customer was unavailable  "));
  assertEquals("Customer was unavailable",missedDecision.reason());
  var preview = completion.preview(f.trip());
  assertEquals("IN_TRANSIT",preview.trip().getStatus());
  assertTrue(preview.collections().stream().noneMatch(row -> row.invoiceId().equals(missed)),
      "Marking Not Delivered should automatically clear any recorded collections for that invoice");
  assertTrue(preview.invoices().stream().anyMatch(row -> row.invoice().getId().equals(missed)));
  assertEquals(missedDecision,preview.outcomes().stream().filter(outcome -> outcome.invoiceId().equals(missed)).findFirst().orElseThrow());
  assertEquals("PENDING",invoiceService.getInvoiceById(missed).getDeliveryStatus());
  assertTrue(deliveryService.getPendingInvoicesForDelivery().stream().anyMatch(invoice -> invoice.getId().equals(missed)));
  assertThrows(BusinessException.class,() -> completion.recordCollection(f.trip(),missed,payment("1","CASH")));
  assertThrows(BusinessException.class,() -> completion.recordCollection(f.trip(),first,payment("1","CASH")));
  assertThrows(BusinessException.class,() -> completion.removeCollection(f.trip(),incorrectCredit.id()));
  assertThrows(BusinessException.class,() -> completion.recordReturn(f.trip(),first,
      new com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create(null,List.of())));
  finish.setReviewedOutcomeVersions(Map.of(first,firstDecision.version(),second,secondDecision.version(),missed,missedDecision.version()));
  finish.setReviewedCollectionIds(List.of(transfer.id(),incorrectCredit.id(),billToBill.id()));
  assertThrows(BusinessException.class,() -> completion.complete(f.trip(),finish));
  assertTrue(payments.findByInvoiceId(first).isEmpty(),"Incorrect terms must roll back posting");

  var reopened = completion.recordOutcome(f.trip(),first,new DeliveryCompletionService.OutcomeRequest("PENDING",firstDecision.version(),null));
  completion.removeCollection(f.trip(),incorrectCredit.id());
  var credit = completion.recordCollection(f.trip(),first,payment("60","CREDIT"));
  var reviewedFirst = completion.recordOutcome(f.trip(),first,new DeliveryCompletionService.OutcomeRequest("DELIVERED",reopened.version(),null));
  finish.setReviewedOutcomeVersions(Map.of(first,reviewedFirst.version(),second,secondDecision.version(),missed,missedDecision.version()));
  finish.setReviewedCollectionIds(List.of(transfer.id(),billToBill.id(),credit.id()));
  var result = completion.complete(f.trip(),finish);
  assertEquals("DELIVERED",result.getStatus());
  assertEquals(2,result.getTotalInvoicesCount());
  assertEquals("DELIVERED",invoiceService.getInvoiceById(first).getDeliveryStatus());
  assertEquals("DELIVERED",invoiceService.getInvoiceById(second).getDeliveryStatus());
  var requeued = invoiceService.getInvoiceById(missed);
  assertEquals("PENDING",requeued.getDeliveryStatus());
  assertNull(requeued.getDeliveryDate());
  assertTrue(deliveryService.getPendingInvoicesForDelivery().stream().anyMatch(invoice -> invoice.getId().equals(missed)));
  var history = deliveryService.getDeliveryById(f.trip());
  assertEquals(List.of(requeued.getInvoiceNumber()),history.getNotDeliveredInvoiceNumbers());
  assertEquals(List.of("CREDIT","BILL_TO_BILL"),history.getInvoicePaymentTerms().stream().map(DeliveryDto.InvoicePaymentTerms::method).toList());
  assertEquals(1,payments.findByInvoiceId(first).size());
  assertEquals(0,n("40").compareTo(payments.findByInvoiceId(first).getFirst().getAmount()));
  assertTrue(payments.findByInvoiceId(second).isEmpty());
  assertTrue(payments.findByInvoiceId(missed).isEmpty());
 }

 @Test void assignedAssistantCanReportArrivalAndOfficeUsesTheLatestReport() {
  var fixture = fixture(1);
  Long assistantId = tx.execute(status -> {
   String key = "arrival-assistant-" + fixture.trip();
   var assistant = users.save(User.builder().username(key).email(key + "@test.example")
       .fullName("Delivery Assistant").password("test").approvalStatus("APPROVED").build());
   trips.findById(fixture.trip()).orElseThrow().setAssistantStaff(assistant);
   return assistant.getId();
  });
  var trip = completion.preview(fixture.trip()).trip();
  var arrival = trip.getDepartureTime().plusHours(1);
  var request = new DeliveryCompletionService.ArrivalRequest(arrival,"Back at warehouse",trip.getRecordVersion());
  principal("DELIVERY_VIEW");
  assertThrows(org.springframework.security.access.AccessDeniedException.class,
      () -> completion.recordArrival(fixture.trip(),request));

  var authorities = List.of(new SimpleGrantedAuthority("DELIVERY_VIEW"));
  var assistant = com.nbh.erp.security.UserPrincipal.builder().id(assistantId)
      .username("arrival-assistant-" + fixture.trip()).active(true)
      .roles(List.of()).permissions(List.of("DELIVERY_VIEW")).authorities(authorities).build();
  SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
      assistant,null,authorities));
  assertThrows(BusinessException.class,() -> completion.recordArrival(fixture.trip(),
      new DeliveryCompletionService.ArrivalRequest(trip.getDepartureTime().minusMinutes(1),"",trip.getRecordVersion())));
  var reported = completion.recordArrival(fixture.trip(),request);
  assertEquals(arrival,reported.getReportedArrivalTime());
  assertEquals("Back at warehouse",reported.getArrivalRemarks());
  assertEquals("IN_TRANSIT",reported.getStatus());
  assertEquals(reported.getRecordVersion(),completion.recordArrival(fixture.trip(),request).getRecordVersion());
  assertThrows(org.springframework.security.access.AccessDeniedException.class,() -> completion.complete(fixture.trip(),null));

  principal("DELIVERY_MANAGE");
  var officeTrip = completion.preview(fixture.trip()).trip();
  assertEquals(arrival,officeTrip.getReportedArrivalTime());
  assertEquals("Back at warehouse",officeTrip.getArrivalRemarks());
  var finish = request(List.of(entry(fixture,0,null,List.of())));
  finish.setExpectedTripVersion(trip.getRecordVersion());
  assertThrows(BusinessException.class,() -> completion.complete(fixture.trip(),finish));
  finish.setExpectedTripVersion(officeTrip.getRecordVersion());
  finish.setReturnTime(officeTrip.getReportedArrivalTime());
  finish.setNotes(officeTrip.getArrivalRemarks());
  assertEquals("DELIVERED",completion.complete(fixture.trip(),finish).getStatus());
 }

 @Test void onlyTheNextUndeliveredInvoiceCarriesTheCustomerBalance(){
  var f=fixture(1);
  var source=invoiceService.getInvoiceById(f.invoices().getFirst());
  completion.complete(f.trip(),request(List.of(entry(f,0,null,List.of(payment("85","CASH"))))));
  assertEquals(0,n("10").compareTo(accounts.account(source.getCustomerId()).outstandingBalance()));
  assertEquals(0,invoiceService.getInvoiceById(source.getId()).getPreviousOutstandingBalance().signum());

  String username="carry-forward-"+source.getCustomerId();
  tx.executeWithoutResult(status->{
   var staff=users.save(User.builder().username(username).email(username+"@test.example")
       .fullName("Carry forward cashier").password("test").approvalStatus("APPROVED")
       .roles(Set.of(roles.findByName("ROLE_ADMIN").orElseThrow())).build());
   var group=groups.save(CustomerGroup.builder().groupCode(username).groupName("Carry forward")
       .assignedStaff(staff).build());
   customers.findById(source.getCustomerId()).orElseThrow().setCustomerGroup(group);
  });
  SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
      username,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

  var request=CreateInvoiceRequest.builder().customerId(source.getCustomerId()).warehouseId(f.warehouse())
      .paymentType("CREDIT")
      .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(f.product())
          .quantity(n("3")).unitPrice(n("10")).build()))
      .build();
  var next=invoiceService.createInvoice(request);
  var later=invoiceService.createInvoice(request);
  assertEquals(0,n("40").compareTo(next.getTotalAmountToPay()));
  assertEquals(next.getInvoiceNumber(),invoiceService.getInvoiceById(source.getId()).getCarriedToInvoiceNumber());
  assertEquals(0,n("30").compareTo(later.getTotalAmountToPay()));

  paymentService.processPayment(com.nbh.erp.payment.dto.CreatePaymentRequest.builder()
      .invoiceId(source.getId()).amount(n("15")).paymentMethod("CASH").build());
  assertEquals(0,n("5").compareTo(accounts.account(source.getCustomerId()).advanceBalance()));
  assertEquals(0,n("30").compareTo(invoiceService.getInvoiceById(next.getId()).getTotalAmountToPay()),"Paying source directly clears it from next");
  assertEquals(0,n("30").compareTo(invoiceService.getInvoiceById(later.getId()).getTotalAmountToPay()),"Advance created after later does not retroactively apply to later");
  assertEquals(0,invoiceService.getInvoiceById(source.getId()).getPreviousAdvanceBalance().signum());

  var third=invoiceService.createInvoice(request);
  assertEquals(0,n("25").compareTo(third.getTotalAmountToPay()),"Unassigned advance is added to the next created invoice");
  assertEquals(1,third.getCarriedAdvances().size());
  assertEquals(source.getInvoiceNumber(),third.getCarriedAdvances().getFirst().sourceInvoiceNumber());
  assertEquals(source.getInvoiceDate(),third.getCarriedAdvances().getFirst().sourceInvoiceDate());

  invoiceService.voidInvoice(third.getId(),"Cancelled before dispatch");
  var fourth=invoiceService.createInvoice(request);
  assertEquals(0,n("25").compareTo(fourth.getTotalAmountToPay()),"Voiding releases carried advance for next created invoice");
 }

 @Test void excessSalesReturnStaysPendingUntilDeliveryThenTransfersWithCollectionsToAdvance(){
  var delivered=fixture(1);var prior=invoiceService.getInvoiceById(delivered.invoices().getFirst());
  var customerId=prior.getCustomerId();
  tx.executeWithoutResult(status->{var bill=invoices.findById(prior.getId()).orElseThrow();bill.setCashDiscountAmount(BigDecimal.ZERO);bill.setNetTotal(n("6000"));bill.setSubtotal(n("6000"));bill.setPaidAmount(n("6000"));bill.setBalanceAmount(n("0"));bill.setStatus("PAID");bill.getItems().getFirst().setQuantity(n("10"));bill.getItems().getFirst().setUnitPrice(n("600"));bill.getItems().getFirst().setTotalPrice(n("6000"));invoices.save(bill);});
  completion.complete(delivered.trip(),request(List.of(entry(delivered,0,null,List.of()))));

  var ret=salesReturnService.createCustomerReturn(new com.nbh.erp.salesreturn.dto.CustomerReturnRequest(customerId,LocalDate.now(),"Excess return",
    List.of(new com.nbh.erp.salesreturn.dto.CustomerReturnRequest.ProductReturn(delivered.product(),n("10"),"DAMAGED","Excess")),
    List.of(new com.nbh.erp.salesreturn.dto.CustomerReturnRequest.ExpectedAllocation(prior.getItems().getFirst().getId(),n("10"))))).getFirst();

  Long inv1Id=tx.execute(status->{
   var customer=customers.findById(customerId).orElseThrow();
   var wh=warehouses.findById(delivered.warehouse()).orElseThrow();
   var prod=products.findById(delivered.product()).orElseThrow();
   var inv=Invoice.builder().invoiceNumber("EX-"+UUID.randomUUID().toString().substring(0,8)).customer(customer).warehouse(wh).invoiceDate(LocalDate.now()).status("COMPLETED").subtotal(n("5000")).netTotal(n("5000")).balanceAmount(n("5000")).stockDeducted(true).deliveryStatus("PENDING").items(new ArrayList<>()).build();
   inv.getItems().add(InvoiceItem.builder().invoice(inv).product(prod).warehouse(wh).quantity(n("5")).unitPrice(n("1000")).costPrice(n("1")).totalPrice(n("5000")).build());
   return invoices.saveAndFlush(inv).getId();
  });
  Long inv2Id=tx.execute(status->{
   var customer=customers.findById(customerId).orElseThrow();
   var wh=warehouses.findById(delivered.warehouse()).orElseThrow();
   var prod=products.findById(delivered.product()).orElseThrow();
   var inv=Invoice.builder().invoiceNumber("NX-"+UUID.randomUUID().toString().substring(0,8)).customer(customer).warehouse(wh).invoiceDate(LocalDate.now()).status("COMPLETED").subtotal(n("3000")).netTotal(n("3000")).balanceAmount(n("3000")).stockDeducted(true).deliveryStatus("PENDING").items(new ArrayList<>()).build();
   inv.getItems().add(InvoiceItem.builder().invoice(inv).product(prod).warehouse(wh).quantity(n("3")).unitPrice(n("1000")).costPrice(n("1")).totalPrice(n("3000")).build());
   return invoices.saveAndFlush(inv).getId();
  });

  credits.apply(ret.getCreditNoteId(),inv1Id,n("6000"));
  var beforeDelivery=invoiceService.getInvoiceById(inv1Id);
  assertEquals(0,n("0").compareTo(beforeDelivery.getBalanceAmount()));
  assertEquals(0,n("1000").compareTo(beforeDelivery.getPendingReturnCredit()));
  assertEquals(0,accounts.account(customerId).advanceBalance().signum(),"Pending return credit must not become customer advance before delivery");
  assertEquals(0,n("3000").compareTo(invoiceService.getInvoiceById(inv2Id).getTotalAmountToPay()),"Next pending invoice must not deduct undelivered return credit");

  Long trip2Id=tx.execute(status->{
   var wh=warehouses.findById(delivered.warehouse()).orElseThrow();
   var inv1=invoices.findById(inv1Id).orElseThrow();
   var trip=trips.save(Delivery.builder().deliveryNumber("TR-"+UUID.randomUUID().toString().substring(0,8)).warehouse(wh).status("IN_TRANSIT").departureTime(LocalDateTime.now().minusHours(1)).startOdometer(10d).invoices(new ArrayList<>(List.of(inv1))).build());
   inv1.setDelivery(trip);inv1.setDeliveryStatus("OUT_FOR_DELIVERY");invoices.save(inv1);
   return trip.getId();
  });

  assertEquals(0,n("1000").compareTo(completion.preview(trip2Id).invoices().getFirst().invoice().getPendingReturnCredit()));
  var inv1Rec=invoiceService.getInvoiceById(inv1Id);
  completion.complete(trip2Id,UpdateDeliveryStatusRequest.builder().returnTime(LocalDateTime.now()).endOdometer(20d)
    .reconciliation(List.of(new InvoiceReconciliation(inv1Id,inv1Rec.getRecordVersion(),List.of(),List.of(payment("500","CASH")),"Delivered with extra payment"))).build());

  var afterDelivery=invoiceService.getInvoiceById(inv1Id);
  assertEquals(0,afterDelivery.getPendingReturnCredit().signum());
  assertEquals(0,n("5000").compareTo(afterDelivery.getPaidAmount()));
  assertEquals(0,n("500").compareTo(accounts.account(customerId).advanceBalance()),"Advance balance includes only real cash overpayments, not sales return credit");
  assertEquals(0,n("1000").compareTo(credits.availableForCustomer(customerId)),"Unused return credit remains on the Credit Note");
  var nextAfterDelivery=invoiceService.getInvoiceById(inv2Id);
  assertEquals(0,n("500").compareTo(nextAfterDelivery.getCustomerAdvanceBalance()));
  assertEquals(0,n("3000").compareTo(nextAfterDelivery.getTotalAmountToPay()),"Pre-existing invoice does not claim advance created after it was created");

  Long inv3Id=tx.execute(status->{
   var customer=customers.findById(customerId).orElseThrow();
   var wh=warehouses.findById(delivered.warehouse()).orElseThrow();
   var prod=products.findById(delivered.product()).orElseThrow();
   var inv=Invoice.builder().invoiceNumber("N3-"+UUID.randomUUID().toString().substring(0,8)).customer(customer).warehouse(wh).invoiceDate(LocalDate.now()).status("COMPLETED").subtotal(n("3000")).netTotal(n("3000")).balanceAmount(n("3000")).stockDeducted(true).deliveryStatus("PENDING").items(new ArrayList<>()).build();
   inv.getItems().add(InvoiceItem.builder().invoice(inv).product(prod).warehouse(wh).quantity(n("3")).unitPrice(n("1000")).costPrice(n("1")).totalPrice(n("3000")).build());
   var saved=invoices.saveAndFlush(inv);
   accounts.claimCarryBalances(saved);
   return saved.getId();
  });
  var newlyCreated=invoiceService.getInvoiceById(inv3Id);
  assertEquals(0,n("500").compareTo(newlyCreated.getPreviousAdvanceBalance()));
  assertEquals(0,n("2500").compareTo(newlyCreated.getTotalAmountToPay()),"Newly created invoice claims the unassigned cash advance");

  var allocation=credits.allocations(ret.getCreditNoteId()).getFirst();
  credits.reverse(allocation.id(),"Reverse applied return credit after delivery");
  assertEquals(0,n("5000").compareTo(invoiceService.getInvoiceById(inv1Id).getBalanceAmount()));
  assertEquals(0,n("500").compareTo(accounts.account(customerId).advanceBalance()),"Cash advance remains unchanged after reversing return credit");
 }

 @Test void salesReturnDoesNotReduceDeliveredOutstandingOrCreateAdvanceBalance(){
  var f = fixture(1);
  Long invId = f.invoices().getFirst();
  completion.complete(f.trip(), request(List.of(entry(f, 0, null, List.of(payment("40", "CASH"))))));
  var inv = invoiceService.getInvoiceById(invId);
  assertEquals(0, n("55.00").compareTo(inv.getBalanceAmount()));
  assertEquals(0, n("55.00").compareTo(accounts.account(inv.getCustomerId()).outstandingBalance()));
  assertEquals(0, accounts.account(inv.getCustomerId()).advanceBalance().signum());

  var retReq = new com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest(
      invId, "CREDIT_NOTE", LocalDate.now(), "Damaged items",
      List.of(new com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest.CreateSalesReturnItemRequest(
          inv.getItems().getFirst().getId(), f.product(), n("2"), n("10"), "DAMAGED", "Damaged")));
  var created = salesReturnService.createSalesReturn(retReq);
  assertEquals(0, n("19.00").compareTo(created.getTotalAmount()));

  var afterReturn = invoiceService.getInvoiceById(invId);
  assertEquals(0, n("55.00").compareTo(afterReturn.getBalanceAmount()), "Delivered invoice balance must not subtract sales return");
  assertEquals(0, n("55.00").compareTo(accounts.account(inv.getCustomerId()).outstandingBalance()), "Outstanding reflects invoice total minus payment only");
  assertEquals(0, accounts.account(inv.getCustomerId()).advanceBalance().signum(), "Advance balance reflects payment excess only");
  assertEquals(0, n("19.00").compareTo(credits.availableForCustomer(inv.getCustomerId())), "Sales return stays as Credit Note for applying on an invoice");
 }

 @Test void settlesPreviousOutstandingInvoicesFirstWhenFlagEnabledAndLinksCrossInvoicePayments(){
  var firstTrip = fixture(1);
  Long priorId = firstTrip.invoices().getFirst();
  completion.complete(firstTrip.trip(), request(List.of(entry(firstTrip, 0, null, List.of(payment("45", "CASH"))))));
  var priorDelivered = invoiceService.getInvoiceById(priorId);
  assertEquals(0, n("50.00").compareTo(priorDelivered.getBalanceAmount()));
  assertEquals("PARTIAL", priorDelivered.getStatus());

  Long secondTripId = tx.execute(status -> {
   var prior = invoices.findById(priorId).orElseThrow();
   var nextTrip = trips.save(Delivery.builder().deliveryNumber("FIFO-" + UUID.randomUUID().toString().substring(0, 8))
       .warehouse(prior.getWarehouse()).status("IN_TRANSIT").departureTime(LocalDateTime.now().minusHours(1))
       .startOdometer(100d).invoices(new ArrayList<>()).build());
   var nextInv = Invoice.builder().invoiceNumber("FIFO-INV-" + nextTrip.getId()).customer(prior.getCustomer())
       .warehouse(prior.getWarehouse()).invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo")))
       .status("COMPLETED").subtotal(n("100")).cashDiscountAmount(n("5")).netTotal(n("95")).balanceAmount(n("95"))
       .stockDeducted(true).delivery(nextTrip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
   invoices.saveAndFlush(nextInv);
   accounts.claimCarryBalances(nextInv);
   nextTrip.getInvoices().add(nextInv);
   return nextTrip.getId();
  });

  var preview = completion.preview(secondTripId);
  var row = preview.invoices().getFirst();
  assertEquals(1, row.outstandingInvoices().size());
  assertEquals(priorDelivered.getInvoiceNumber(), row.outstandingInvoices().getFirst().invoiceNumber());
  assertEquals(0, n("50.00").compareTo(row.invoice().getPreviousOutstandingBalance()));
  assertEquals(0, n("145.00").compareTo(row.invoice().getTotalAmountToPay()));

  Long nextId = row.invoice().getId();
  completion.recordCollection(secondTripId, nextId, new InvoiceReconciliation.Collection(n("80.00"), "CASH", "", Boolean.TRUE));
  completion.recordCollection(secondTripId, nextId, new InvoiceReconciliation.Collection(n("65.00"), "CREDIT", ""));
  var deliveredDecision = completion.recordOutcome(secondTripId, nextId, new DeliveryCompletionService.OutcomeRequest("DELIVERED", null, null));

  var finish = request(List.of(new InvoiceReconciliation(nextId, row.invoice().getRecordVersion(), List.of(), List.of(), "")));
  finish.setReviewedOutcomeVersions(Map.of(nextId, deliveredDecision.version()));
  var savedCollections = completion.preview(secondTripId).collections();
  finish.setReviewedCollectionIds(savedCollections.stream().map(DeliveryCompletionService.RecordedCollection::id).toList());
  completion.complete(secondTripId, finish);

  var settledPrior = invoiceService.getInvoiceById(priorId);
  assertEquals("PAID", settledPrior.getStatus());
  assertEquals(0, settledPrior.getBalanceAmount().signum());
  assertEquals(0, n("95.00").compareTo(settledPrior.getPaidAmount()));
  assertTrue(settledPrior.getInvoicePayments().stream().anyMatch(p ->
      row.invoice().getInvoiceNumber().equals(p.sourceInvoiceNumber())
          && n("50.00").compareTo(p.amount()) == 0
          && n("80.00").compareTo(p.collectedAmount()) == 0));

  var settledCurrent = invoiceService.getInvoiceById(nextId);
  assertEquals("PARTIAL", settledCurrent.getStatus());
  assertEquals(0, n("30.00").compareTo(settledCurrent.getPaidAmount()));
  assertEquals(0, n("65.00").compareTo(settledCurrent.getBalanceAmount()));
  assertEquals(1, settledCurrent.getSettledOutstandingPayments().size());
  assertEquals(priorDelivered.getInvoiceNumber(), settledCurrent.getSettledOutstandingPayments().getFirst().invoiceNumber());
  assertEquals(0, n("50.00").compareTo(settledCurrent.getSettledOutstandingPayments().getFirst().amount()));
 }

 @Test void rejectsDeliveryIfPreviousOutstandingNotClearedAndMarksOverpaymentPaidMore(){
  var firstTrip = fixture(1);
  Long priorId = firstTrip.invoices().getFirst();
  completion.complete(firstTrip.trip(), request(List.of(entry(firstTrip, 0, null, List.of(payment("45", "CASH"))))));

  Long secondTripId = tx.execute(status -> {
   var prior = invoices.findById(priorId).orElseThrow();
   var nextTrip = trips.save(Delivery.builder().deliveryNumber("MIN-" + UUID.randomUUID().toString().substring(0, 8))
       .warehouse(prior.getWarehouse()).status("IN_TRANSIT").departureTime(LocalDateTime.now().minusHours(1))
       .startOdometer(100d).invoices(new ArrayList<>()).build());
   var nextInv = Invoice.builder().invoiceNumber("MIN-INV-" + nextTrip.getId()).customer(prior.getCustomer())
       .warehouse(prior.getWarehouse()).invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo")))
       .status("COMPLETED").subtotal(n("100")).cashDiscountAmount(n("5")).netTotal(n("95")).balanceAmount(n("95"))
       .stockDeducted(true).delivery(nextTrip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
   invoices.saveAndFlush(nextInv);
   accounts.claimCarryBalances(nextInv);
   nextTrip.getInvoices().add(nextInv);
   return nextTrip.getId();
  });

  var preview = completion.preview(secondTripId);
  Long nextId = preview.invoices().getFirst().invoice().getId();
  long version = preview.invoices().getFirst().invoice().getRecordVersion();
  var insufficient = completion.recordCollection(secondTripId, nextId, new InvoiceReconciliation.Collection(n("40.00"), "CASH", "", Boolean.TRUE));
  var credit = completion.recordCollection(secondTripId, nextId, new InvoiceReconciliation.Collection(n("95.00"), "CREDIT", ""));
  var deliveredDecision = completion.recordOutcome(secondTripId, nextId, new DeliveryCompletionService.OutcomeRequest("DELIVERED", null, null));
  var blockedFinish = request(List.of(new InvoiceReconciliation(nextId, version, List.of(), List.of(), "")));
  blockedFinish.setReviewedOutcomeVersions(Map.of(nextId, deliveredDecision.version()));
  blockedFinish.setReviewedCollectionIds(List.of(insufficient.id(), credit.id()));
  assertThrows(BusinessException.class, () -> completion.complete(secondTripId, blockedFinish),
      "Cannot complete delivery when previous outstanding remains unpaid");

  completion.recordOutcome(secondTripId, nextId, new DeliveryCompletionService.OutcomeRequest("PENDING", deliveredDecision.version(), null));
  completion.removeCollection(secondTripId, credit.id());
  var extra = completion.recordCollection(secondTripId, nextId, new InvoiceReconciliation.Collection(n("120.00"), "CASH", "", Boolean.TRUE));
  var readyDecision = completion.recordOutcome(secondTripId, nextId, new DeliveryCompletionService.OutcomeRequest("DELIVERED", 1L, null));
  var finish = request(List.of(new InvoiceReconciliation(nextId, version, List.of(), List.of(), "")));
  finish.setReviewedOutcomeVersions(Map.of(nextId, readyDecision.version()));
  finish.setReviewedCollectionIds(List.of(insufficient.id(), extra.id()));
  completion.complete(secondTripId, finish);

  var paidPrior = invoiceService.getInvoiceById(priorId);
  assertEquals("PAID", paidPrior.getStatus());
  assertEquals(0, paidPrior.getBalanceAmount().signum());
  var overpaidCurrent = invoiceService.getInvoiceById(nextId);
  assertEquals("PAID", overpaidCurrent.getStatus());
  assertEquals("PAID_MORE", overpaidCurrent.getPaymentStatus());
  assertEquals(0, n("15.00").compareTo(overpaidCurrent.getOverpaidAmount()));
 }

 @Test void addedOutstandingAndAdvanceOnlyClaimedByOneInvoiceAndOriginShown() {
  var f = fixture(1);
  stock.increaseStock(f.warehouse(), f.product(), n("100"), n("1"), "GRN", "EXTRA-" + f.warehouse(), "Extra test stock");
  Long inv1Id = f.invoices().getFirst();
  // Deliver inv1 with 45 paid -> 50 unpaid outstanding
  completion.complete(f.trip(), request(List.of(entry(f, 0, null, List.of(payment("45", "CASH"))))));
  var inv1 = invoiceService.getInvoiceById(inv1Id);
  Long customerId = inv1.getCustomerId();

  // Record an advance voucher for customer
  var adv1 = paymentService.processPayment(com.nbh.erp.payment.dto.CreatePaymentRequest.builder()
      .customerId(customerId).amount(n("20.00")).paymentType("ADVANCE").paymentMethod("CASH").build());

  // Assign staff access so createInvoice works cleanly
  String username = "carry-single-" + customerId;
  tx.executeWithoutResult(status -> {
   var staff = users.save(User.builder().username(username).email(username + "@test.example")
       .fullName("Carry Single").password("test").approvalStatus("APPROVED")
       .roles(Set.of(roles.findByName("ROLE_ADMIN").orElseThrow())).build());
   var group = groups.save(CustomerGroup.builder().groupCode(username).groupName("Carry Single")
       .assignedStaff(staff).build());
   customers.findById(customerId).orElseThrow().setCustomerGroup(group);
  });
  SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
      username, null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

  var req = CreateInvoiceRequest.builder().customerId(customerId).warehouseId(f.warehouse())
      .paymentType("CREDIT")
      .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(f.product())
          .quantity(n("10")).unitPrice(n("10")).build()))
      .build();

  // Creating inv2 claims both inv1 (50) and adv1 (20) -> 100 + 50 - 20 = 130
  var inv2 = invoiceService.createInvoice(req);
  assertEquals(0, n("50.00").compareTo(inv2.getPreviousOutstandingBalance()));
  assertEquals(0, n("20.00").compareTo(inv2.getPreviousAdvanceBalance()));
  assertEquals(0, n("130.00").compareTo(inv2.getTotalAmountToPay()));
  assertEquals(1, inv2.getCarriedOutstandings().size());
  assertEquals(inv1.getInvoiceNumber(), inv2.getCarriedOutstandings().getFirst().documentNumber());
  assertEquals(inv1.getInvoiceDate(), inv2.getCarriedOutstandings().getFirst().documentDate());
  assertEquals(1, inv2.getCarriedAdvances().size());
  assertEquals(adv1.getPaymentNumber(), inv2.getCarriedAdvances().getFirst().documentNumber());
  assertEquals(adv1.getPaymentDate(), inv2.getCarriedAdvances().getFirst().documentDate());

  // inv1 & adv1 now show "Added to inv2"
  assertEquals(inv2.getInvoiceNumber(), invoiceService.getInvoiceById(inv1Id).getCarriedToInvoiceNumber());
  assertEquals(inv2.getInvoiceNumber(), paymentService.getPaymentById(adv1.getId()).getCarriedToInvoiceNumber());

  // Creating inv3 does NOT add inv1 or adv1 again
  var inv3 = invoiceService.createInvoice(req);
  assertEquals(0, inv3.getPreviousOutstandingBalance().signum());
  assertEquals(0, inv3.getPreviousAdvanceBalance().signum());
  assertEquals(0, n("100.00").compareTo(inv3.getTotalAmountToPay()));
  assertTrue(inv3.getCarriedOutstandings().isEmpty());
  assertTrue(inv3.getCarriedAdvances().isEmpty());

  // New advance adv2 created after inv3 gets added to inv4
  var adv2 = paymentService.processPayment(com.nbh.erp.payment.dto.CreatePaymentRequest.builder()
      .customerId(customerId).amount(n("15.00")).paymentType("ADVANCE").paymentMethod("CASH").build());
  assertNull(paymentService.getPaymentById(adv2.getId()).getCarriedToInvoiceNumber());
  var inv4 = invoiceService.createInvoice(req);
  assertEquals(0, inv4.getPreviousOutstandingBalance().signum());
  assertEquals(0, n("15.00").compareTo(inv4.getPreviousAdvanceBalance()));
  assertEquals(0, n("85.00").compareTo(inv4.getTotalAmountToPay()));
  assertEquals(inv4.getInvoiceNumber(), paymentService.getPaymentById(adv2.getId()).getCarriedToInvoiceNumber());
 }

 @Test void unclaimedAdvancesReleasedOrCreatedOnEarlierTripAutoApplyOnNextDeliverySoCustomerNeverHasBothBalances() {
  var tripA = fixture(1);
  Long invAId = tripA.invoices().getFirst();
  var invA = invoiceService.getInvoiceById(invAId);
  Long customerId = invA.getCustomerId();

  // Existing advance claimed by invA before invB is created.
  paymentService.processPayment(com.nbh.erp.payment.dto.CreatePaymentRequest.builder()
      .customerId(customerId).amount(n("2.22")).paymentType("ADVANCE").paymentMethod("CASH").build());
  tx.executeWithoutResult(status -> accounts.claimCarryBalances(invoices.findById(invAId).orElseThrow()));

  // Create invB on a separate trip while invA is still undelivered (so invB claims no advances).
  Long tripBId = tx.execute(status -> {
   var ref = invoices.findById(invAId).orElseThrow();
   var nextTrip = trips.save(Delivery.builder().deliveryNumber("DUAL-" + UUID.randomUUID().toString().substring(0, 8))
       .warehouse(ref.getWarehouse()).status("IN_TRANSIT").departureTime(LocalDateTime.now().minusHours(1))
       .startOdometer(100d).invoices(new ArrayList<>()).build());
   var invB = Invoice.builder().invoiceNumber("DUAL-INV-" + nextTrip.getId()).customer(ref.getCustomer())
       .warehouse(ref.getWarehouse()).invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo")))
       .status("COMPLETED").subtotal(n("200.00")).cashDiscountAmount(n("4.49")).netTotal(n("195.51")).balanceAmount(n("195.51"))
       .stockDeducted(true).delivery(nextTrip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
   invoices.saveAndFlush(invB);
   accounts.claimCarryBalances(invB);
   nextTrip.getInvoices().add(invB);
   return nextTrip.getId();
  });

  // Deliver invA with overpayment (96 on 95): creates a new 1.00 advance AND releases the unused 2.22 advance.
  completion.complete(tripA.trip(), request(List.of(entry(tripA, 0, null, List.of(payment("96.00", "CASH"))))));
  assertEquals(0, n("3.22").compareTo(accounts.account(customerId).advanceBalance()));
  assertEquals(0, accounts.account(customerId).outstandingBalance().signum());

  // Deliver invB with 20.00 partial payment: both free advances (2.22 + 1.00 = 3.22) must auto-apply to invB.
  var previewB = completion.preview(tripBId);
  Long invBId = previewB.invoices().getFirst().invoice().getId();
  long versionB = previewB.invoices().getFirst().invoice().getRecordVersion();
  completion.complete(tripBId, request(List.of(new InvoiceReconciliation(invBId, versionB, List.of(), List.of(payment("20.00", "CASH")), ""))));

  var deliveredB = invoiceService.getInvoiceById(invBId);
  assertEquals(0, n("23.22").compareTo(deliveredB.getPaidAmount()));
  assertEquals(0, n("172.29").compareTo(deliveredB.getBalanceAmount()));
  assertEquals(0, n("172.29").compareTo(accounts.account(customerId).outstandingBalance()));
  assertEquals(0, accounts.account(customerId).advanceBalance().signum(), "Customer must not hold both advance and outstanding balances");
 }

}
