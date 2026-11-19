package com.nbh.erp;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.entity.DeliveryRoute;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.entity.Invoice;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class InvoiceCustomerRouteDtoTest {
 @Test void customerRouteIsAvailableInBothHeldBillRepresentations(){
  var route=DeliveryRoute.builder().id(17L).routeCode("DR-17").routeName("Customer route").build();
  var customer=Customer.builder().id(3L).name("Customer").phone("0771234567").deliveryRoute(route).build();
  var invoice=Invoice.builder().warehouse(com.nbh.erp.warehouse.entity.Warehouse.builder().id(1L).code("WH").name("Warehouse").build()).customer(customer).build();
  for(var dto:java.util.List.of(InvoiceDto.from(invoice),InvoiceDto.fromSummary(invoice))){
   assertEquals("0771234567",dto.getCustomerPhone());assertEquals(17L,dto.getCustomerDeliveryRouteId());assertEquals("Customer route",dto.getCustomerDeliveryRouteName());assertEquals("DR-17",dto.getCustomerDeliveryRouteCode());
  }
 }
 @Test void customerRouteIsNotConfusedWithAnInvoicesAssignedDeliveryRoute(){
  var customer=Customer.builder().deliveryRoute(DeliveryRoute.builder().id(17L).routeName("Customer route").build()).build();
  var invoice=Invoice.builder().warehouse(com.nbh.erp.warehouse.entity.Warehouse.builder().id(1L).code("WH").name("Warehouse").build()).customer(customer).delivery(Delivery.builder().route(DeliveryRoute.builder().id(18L).routeName("Dispatch route").build()).build()).build();
  var dto=InvoiceDto.from(invoice);assertEquals(17L,dto.getCustomerDeliveryRouteId());assertEquals("Dispatch route",dto.getDeliveryRouteName());
 }
 @Test void invoiceContainsActualTripStatusEvenBeforeDeparture(){
  var invoice=Invoice.builder().warehouse(com.nbh.erp.warehouse.entity.Warehouse.builder().id(1L).code("WH").name("Warehouse").build()).customer(Customer.builder().build()).deliveryStatus("OUT_FOR_DELIVERY").delivery(Delivery.builder().status("SCHEDULED").deliveryType("DELIVERY").build()).build();
  for(var dto:java.util.List.of(InvoiceDto.from(invoice),InvoiceDto.fromSummary(invoice))){assertEquals("SCHEDULED",dto.getDeliveryTripStatus());assertEquals("DELIVERY",dto.getDeliveryType());}
 }
 @Test void customersWithoutRoutesRemainUnassigned(){
  var dto=InvoiceDto.from(Invoice.builder().warehouse(com.nbh.erp.warehouse.entity.Warehouse.builder().id(1L).code("WH").name("Warehouse").build()).customer(Customer.builder().build()).build());assertNull(dto.getCustomerDeliveryRouteId());
 }
}
