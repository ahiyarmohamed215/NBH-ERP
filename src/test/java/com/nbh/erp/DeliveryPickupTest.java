package com.nbh.erp;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.service.IdempotencyService;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.delivery.dto.CreateDeliveryRequest;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.*;
import com.nbh.erp.delivery.service.DeliveryService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sequence.service.DocumentSequenceService;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DeliveryPickupTest {
    private DeliveryRepository deliveries;
    private InvoiceRepository invoices;
    private VehicleRepository vehicles;
    private UserRepository users;
    private DeliveryRouteRepository routes;
    private DeliveryService service;
    private Invoice invoice;

    @BeforeEach void setup() {
        deliveries=mock(DeliveryRepository.class);invoices=mock(InvoiceRepository.class);
        vehicles=mock(VehicleRepository.class);users=mock(UserRepository.class);routes=mock(DeliveryRouteRepository.class);
        var idempotency=mock(IdempotencyService.class);var sequence=mock(DocumentSequenceService.class);
        when(idempotency.complete(any(),any(),any())).thenAnswer(call->call.getArgument(2));
        when(sequence.getNextNumber("DEL")).thenReturn("DEL-PICKUP-001");
        when(deliveries.save(any())).thenAnswer(call->{Delivery delivery=call.getArgument(0);delivery.setId(12L);return delivery;});
        service=new DeliveryService(idempotency,deliveries, mock(com.nbh.erp.salesreturn.repository.SalesReturnRepository.class), mock(com.nbh.erp.salesreturn.service.CreditNoteService.class), mock(com.nbh.erp.customer.service.CustomerBalanceService.class), mock(com.nbh.erp.payment.service.PaymentService.class),routes,vehicles,users,mock(WarehouseRepository.class),invoices,mock(AuditLogService.class),sequence);
        invoice=Invoice.builder().id(31L).invoiceNumber("INV-PICK-31").status("COMPLETED")
                .customer(Customer.builder().id(2L).customerCode("C-2").name("Pickup customer").isActive(true).build())
                .warehouse(Warehouse.builder().id(1L).code("WH-1").name("Main warehouse").build())
                .netTotal(new BigDecimal("250.00")).build();
        when(invoices.findByIdForUpdate(31L)).thenReturn(Optional.of(invoice));
    }

    private CreateDeliveryRequest request() {
        return CreateDeliveryRequest.builder().deliveryType("PICKUP").pickupName("  Nimal Silva  ")
                .pickupNic(" 901234567v ").pickupVehicleNumber(" wp-cab-1234 ")
                .invoiceIds(List.of(31L)).notes("Customer collected at the counter").build();
    }

    @Test void pickupCompletesSelectedInvoicesWithoutFleetOrCrew() {
        var pickup=service.createDelivery(request());
        assertEquals("PICKUP",pickup.getDeliveryType());assertEquals("DELIVERED",pickup.getStatus());
        assertEquals("Nimal Silva",pickup.getPickupName());assertEquals("901234567V",pickup.getPickupNic());
        assertEquals("WP-CAB-1234",pickup.getVehicleNumber());assertNotNull(pickup.getPickupCollectedAt());
        assertEquals(new BigDecimal("250.00"),pickup.getTotalAmount());assertEquals(List.of(31L),pickup.getInvoiceIds());
        assertEquals("DELIVERED",invoice.getDeliveryStatus());assertEquals(pickup.getId(),invoice.getDelivery().getId());
        assertEquals(pickup.getPickupCollectedAt().toLocalDate(),invoice.getDeliveryDate());
        assertNull(pickup.getDriverId());assertNull(pickup.getAssistantStaffId());assertNull(pickup.getRouteId());assertNull(pickup.getVehicleId());
        verify(invoices).findByIdForUpdate(31L);verifyNoInteractions(vehicles,users,routes);
        // Locking and checking the invoice prevents the same order being handed over twice.
        assertThrows(BusinessException.class,()->service.createDelivery(request()));
    }

    @Test void pickupValidatesIdentityVehicleAndEligibleInvoice() {
        var missingName=request();missingName.setPickupName(" ");assertThrows(BusinessException.class,()->service.createDelivery(missingName));
        var badNic=request();badNic.setPickupNic("invalid");assertThrows(BusinessException.class,()->service.createDelivery(badNic));
        var missingVehicle=request();missingVehicle.setPickupVehicleNumber(" ");assertThrows(BusinessException.class,()->service.createDelivery(missingVehicle));
        var withCrew=request();withCrew.setDriverId(1L);assertThrows(BusinessException.class,()->service.createDelivery(withCrew));
        var noInvoice=request();noInvoice.setInvoiceIds(List.of());assertThrows(BusinessException.class,()->service.createDelivery(noInvoice));
        invoice.setStatus("CANCELLED");assertThrows(BusinessException.class,()->service.createDelivery(request()));
        verify(deliveries,never()).save(any());assertNull(invoice.getDelivery());
    }

    @Test void pickupAcceptsTwelveDigitNic() {
        var req=request();req.setPickupNic("199012345678");
        assertEquals("DELIVERED",service.createDelivery(req).getStatus());
    }

    @Test void pickupMigrationPreservesExistingDeliveries() throws Exception {
        try (var connection=java.sql.DriverManager.getConnection("jdbc:h2:mem:pickup-migration;MODE=MySQL");var statement=connection.createStatement()) {
            statement.execute("CREATE TABLE deliveries(id BIGINT PRIMARY KEY, delivery_number VARCHAR(50))");
            statement.execute("INSERT INTO deliveries VALUES(1,'LEGACY-DELIVERY')");
            try(var sql=getClass().getResourceAsStream("/db/migration/V60__delivery_pickup.sql")) {
                assertNotNull(sql);
                for(String part:new String(sql.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8).split(";"))if(!part.isBlank())statement.execute(part);
            }
            try(var rows=statement.executeQuery("SELECT delivery_type,pickup_name,pickup_nic,pickup_collected_at FROM deliveries WHERE id=1")) {
                assertTrue(rows.next());assertEquals("DELIVERY",rows.getString(1));assertNull(rows.getString(2));assertNull(rows.getString(3));assertNull(rows.getTimestamp(4));
            }
        }
    }

    @Test void pickupAcceptsNewNicAndSupportsPartialDraftsWithoutCollectingInvoices() {
        var req=request();req.setPickupNic("199012345678");req.setIsDraft(true);
        var draft=service.createDelivery(req);
        assertEquals("DRAFT",draft.getStatus());assertNull(draft.getPickupCollectedAt());
        assertEquals("199012345678",draft.getPickupNic());assertNull(invoice.getDelivery());assertNull(invoice.getDeliveryDate());
        verify(invoices,never()).save(any());
        var partial=CreateDeliveryRequest.builder().deliveryType("PICKUP").pickupName("Collector").isDraft(true).build();
        assertEquals("DRAFT",service.createDelivery(partial).getStatus());
        assertThrows(BusinessException.class,()->service.createDelivery(CreateDeliveryRequest.builder().deliveryType("PICKUP").isDraft(true).build()));
    }
}
