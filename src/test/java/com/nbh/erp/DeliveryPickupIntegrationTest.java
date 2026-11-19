package com.nbh.erp;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.delivery.dto.CreateDeliveryRequest;
import com.nbh.erp.delivery.service.DeliveryService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class DeliveryPickupIntegrationTest {
    @Autowired DeliveryService service;
    @Autowired CustomerRepository customers;
    @Autowired WarehouseRepository warehouses;
    @Autowired InvoiceRepository invoices;
    @Autowired EntityManager entities;

    @Test void pickupIdentityAndCollectedInvoicesSurviveReloadAndSearch() {
        var customer=customers.save(Customer.builder().customerCode("PICKUP-CUST-TEST").name("Pickup customer").build());
        var warehouse=warehouses.save(Warehouse.builder().code("PICKUP-WH-TEST").name("Pickup warehouse").build());
        var invoice=invoices.save(Invoice.builder().invoiceNumber("INV-PICKUP-DB-TEST").invoiceDate(LocalDate.now()).customer(customer).warehouse(warehouse).netTotal(new BigDecimal("250.00")).build());
        var created=service.createDelivery(CreateDeliveryRequest.builder().deliveryType("PICKUP").pickupName("Nimal Integration")
                .pickupNic("199012345678").pickupVehicleNumber("WP-CAB-1234").notes("Collected at counter").invoiceIds(List.of(invoice.getId())).build());
        entities.flush();entities.clear();
        var reloaded=service.getDeliveryById(created.getId());
        assertEquals("PICKUP",reloaded.getDeliveryType());assertEquals("DELIVERED",reloaded.getStatus());
        assertEquals("Nimal Integration",reloaded.getPickupName());assertEquals("199012345678",reloaded.getPickupNic());
        assertEquals("WP-CAB-1234",reloaded.getVehicleNumber());assertNotNull(reloaded.getPickupCollectedAt());
        assertEquals("DELIVERED",invoices.findById(invoice.getId()).orElseThrow().getDeliveryStatus());
        assertTrue(service.getPendingInvoicesForDelivery().stream().noneMatch(row->row.getId().equals(invoice.getId())));
        assertTrue(service.searchDeliveries(null,null,null,null,null,"Nimal Integration").stream().anyMatch(row->row.getId().equals(created.getId())));
    }
}
