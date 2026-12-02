package com.nbh.erp;

import com.nbh.erp.category.repository.CategoryRepository;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customergroup.entity.CustomerGroup;
import com.nbh.erp.customergroup.repository.CustomerGroupRepository;
import com.nbh.erp.delivery.dto.CreateDeliveryRequest;
import com.nbh.erp.delivery.dto.RescheduleDeliveryRequest;
import com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest;
import com.nbh.erp.delivery.entity.DeliveryRoute;
import com.nbh.erp.delivery.entity.Vehicle;
import com.nbh.erp.delivery.repository.DeliveryRouteRepository;
import com.nbh.erp.delivery.repository.VehicleRepository;
import com.nbh.erp.delivery.service.DeliveryService;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.role.entity.Permission;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.PermissionRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.dto.InvoicePacking;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.HeldWarehouseWorkflow;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class DeliveryWarehouseAndLoadingSheetTest {

    @Autowired DeliveryService deliveryService;
    @Autowired InvoiceService invoiceService;
    @Autowired HeldWarehouseWorkflow heldWorkflow;
    @Autowired StockService stockService;
    @Autowired CustomerRepository customers;
    @Autowired WarehouseRepository warehouses;
    @Autowired CategoryRepository categories;
    @Autowired ProductRepository products;
    @Autowired DeliveryRouteRepository routes;
    @Autowired VehicleRepository vehicles;
    @Autowired com.nbh.erp.delivery.repository.DeliveryRepository deliveryRepository;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PermissionRepository permissions;
    @Autowired CustomerGroupRepository groups;
    @Autowired InvoiceRepository invoiceRepository;
    @Autowired TransactionTemplate tx;

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allowsMultiWarehouseInvoicesOnSingleTripAndEnrichesPerWarehousePacking() {
        String key = "DW-" + UUID.randomUUID().toString().substring(0, 8);
        var setup = tx.execute(status -> {
            var posPerm = permissions.findByName("SALES_CREATE")
                    .orElseGet(() -> permissions.save(Permission.builder().name("SALES_CREATE").module("SALES").build()));
            var role = roles.save(Role.builder().name("ROLE_DW_" + key).permissions(new HashSet<>(Set.of(posPerm))).build());
            var posStaff = users.saveAndFlush(User.builder().username("pos-" + key).password("x").fullName("POS " + key)
                    .email("pos-" + key + "@test.example").approvalStatus("APPROVED").isActive(true)
                    .roles(new HashSet<>(Set.of(role))).build());
            var group = groups.saveAndFlush(CustomerGroup.builder().groupCode("G-" + key).groupName("Group " + key)
                    .assignedStaff(posStaff).isActive(true).build());

            var wh1 = warehouses.save(Warehouse.builder().code(key + "-1").name("Main " + key).isActive(true).build());
            var wh2 = warehouses.save(Warehouse.builder().code(key + "-2").name("Branch " + key).isActive(true).build());
            var route = routes.save(DeliveryRoute.builder().routeCode("R-" + key).routeName("Route " + key).status("ACTIVE").isActive(true).build());
            var customer = customers.save(Customer.builder().customerCode("C-" + key).name("Cust " + key)
                    .creditLimit(new BigDecimal("100000")).deliveryRoute(route)
                    .customerGroup(group).customerGroups(new HashSet<>(Set.of(group)))
                    .isActive(true).build());
            var cat = categories.save(com.nbh.erp.category.entity.Category.builder().code(key).name(key).build());
            var product = products.save(Product.builder().sku("SKU-" + key).name("Item " + key).category(cat)
                    .defaultWarehouse(wh1).sellingPrice(new BigDecimal("100")).costPrice(new BigDecimal("50")).isActive(true).build());
            stockService.increaseStock(wh1.getId(), product.getId(), new BigDecimal("50"), new BigDecimal("50"), "GRN", key, "Init WH1");
            stockService.increaseStock(wh2.getId(), product.getId(), new BigDecimal("50"), new BigDecimal("50"), "GRN", key, "Init WH2");

            var driver = users.save(User.builder().username("drv-" + key).password("x").fullName("Driver " + key).isActive(true).build());
            var assistant = users.save(User.builder().username("ast-" + key).password("x").fullName("Assistant " + key).isActive(true).build());
            var vehicle = vehicles.save(Vehicle.builder().vehicleNumber("TRK-" + key).model("Lorry").vehicleType("TRUCK").status("AVAILABLE").isActive(true).build());
            var principal = UserPrincipal.create(posStaff);
            return Map.<String, Object>of(
                    "ids", new Long[]{wh1.getId(), wh2.getId(), route.getId(), customer.getId(), product.getId(), driver.getId(), assistant.getId(), vehicle.getId()},
                    "principal", principal
            );
        });

        var principal = (UserPrincipal) setup.get("principal");
        var authorities = new ArrayList<org.springframework.security.core.GrantedAuthority>(principal.getAuthorities());
        for (String extra : List.of("ROLE_ADMIN", "SALES_EDIT", "SALES_VIEW_ALL", "DELIVERY_MANAGE")) {
            authorities.add(new SimpleGrantedAuthority(extra));
        }
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));

        Long[] ids = (Long[]) setup.get("ids");
        Long wh1Id = ids[0], wh2Id = ids[1], routeId = ids[2], customerId = ids[3], productId = ids[4], driverId = ids[5], assistantId = ids[6], vehicleId = ids[7];

        // Held bill #1 spanning TWO warehouses (wh1 + wh2)
        var heldReq = CreateInvoiceRequest.builder()
                .customerId(customerId).warehouseId(wh1Id).invoiceDate(LocalDate.now()).hold(true).reserveStock(true)
                .items(List.of(
                        CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(productId).warehouseId(wh1Id).quantity(new BigDecimal("2")).unitPrice(new BigDecimal("100")).build(),
                        CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(productId).warehouseId(wh2Id).quantity(new BigDecimal("3")).unitPrice(new BigDecimal("100")).build()
                )).build();
        var createdHeld = invoiceService.createInvoice(heldReq);
        var sent = heldWorkflow.send(createdHeld.getId(), new HeldWarehouseWorkflow.SendRequest(createdHeld.getRecordVersion(), null, true));
        var reviewed = heldWorkflow.review(sent.getId(), new HeldWarehouseWorkflow.ReviewRequest(
                sent.getRecordVersion(),
                "Packed per warehouse",
                sent.getItems().stream().map(i -> new HeldWarehouseWorkflow.ReviewLine(i.getId(), i.getQuantity(), null)).toList(),
                Map.of(
                        wh1Id, new InvoicePacking(2, 1, 0, 0),
                        wh2Id, new InvoicePacking(3, 2, 1, 0)
                )
        ));
        var multiWhInvoice = invoiceService.completeHeldInvoices(
                List.of(reviewed.getId()),
                Map.of(reviewed.getId(), reviewed.getRecordVersion()),
                null
        ).getFirst();

        // Direct finalized invoice #2 from wh2
        var wh2Direct = invoiceService.createInvoice(CreateInvoiceRequest.builder()
                .customerId(customerId).warehouseId(wh2Id).invoiceDate(LocalDate.now()).hold(false).paymentType("CREDIT")
                .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(productId).warehouseId(wh2Id).quantity(new BigDecimal("1")).unitPrice(new BigDecimal("100")).build()))
                .build());

        // Create single delivery combining multi-warehouse invoice + wh2 invoice with explicit wh1Id (should NOT fail)
        var delivery = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .warehouseId(wh1Id)
                .routeId(routeId)
                .vehicleId(vehicleId)
                .driverId(driverId)
                .assistantStaffId(assistantId)
                .scheduledDate(LocalDate.now())
                .invoiceIds(List.of(multiWhInvoice.getId(), wh2Direct.getId()))
                .build());

        assertNotNull(delivery.getId());
        var fetched = deliveryService.getDeliveryById(delivery.getId());
        assertEquals(2, fetched.getInvoices().size());
        var loadedMulti = fetched.getInvoices().stream().filter(i -> i.getId().equals(multiWhInvoice.getId())).findFirst().orElseThrow();
        assertNotNull(loadedMulti.getWarehouseSections());
        assertEquals(2, loadedMulti.getWarehouseSections().size());
        assertEquals(2, loadedMulti.getWarehousePacking().get(wh1Id).boxes());
        assertEquals(3, loadedMulti.getWarehousePacking().get(wh2Id).boxes());
        assertEquals(1, loadedMulti.getWarehousePacking().get(wh2Id).pBags());
    }

    @Test
    void draftScheduledAndRescheduledDeliveriesCanBeEditedAndLockedStatusesRejected() {
        String key = "ED-" + UUID.randomUUID().toString().substring(0, 8);
        var setup = tx.execute(status -> {
            var posPerm = permissions.findByName("SALES_CREATE")
                    .orElseGet(() -> permissions.save(Permission.builder().name("SALES_CREATE").module("SALES").build()));
            var role = roles.save(Role.builder().name("ROLE_ED_" + key).permissions(new HashSet<>(Set.of(posPerm))).build());
            var posStaff = users.saveAndFlush(User.builder().username("pos-" + key).password("x").fullName("POS " + key)
                    .email("pos-" + key + "@test.example").approvalStatus("APPROVED").isActive(true)
                    .roles(new HashSet<>(Set.of(role))).build());
            var group = groups.saveAndFlush(CustomerGroup.builder().groupCode("G-" + key).groupName("Group " + key)
                    .assignedStaff(posStaff).isActive(true).build());

            var wh1 = warehouses.save(Warehouse.builder().code(key + "-1").name("Depot " + key).isActive(true).build());
            var route = routes.save(DeliveryRoute.builder().routeCode("R-" + key).routeName("Route " + key).status("ACTIVE").isActive(true).build());
            var customer = customers.save(Customer.builder().customerCode("C-" + key).name("Cust " + key)
                    .creditLimit(new BigDecimal("100000")).deliveryRoute(route)
                    .customerGroup(group).customerGroups(new HashSet<>(Set.of(group)))
                    .isActive(true).build());
            var cat = categories.save(com.nbh.erp.category.entity.Category.builder().code(key).name(key).build());
            var product = products.save(Product.builder().sku("SKU-" + key).name("Item " + key).category(cat)
                    .defaultWarehouse(wh1).sellingPrice(new BigDecimal("100")).costPrice(new BigDecimal("50")).isActive(true).build());
            stockService.increaseStock(wh1.getId(), product.getId(), new BigDecimal("50"), new BigDecimal("50"), "GRN", key, "Init");

            var driver1 = users.save(User.builder().username("drv1-" + key).password("x").fullName("Driver 1 " + key).isActive(true).build());
            var driver2 = users.save(User.builder().username("drv2-" + key).password("x").fullName("Driver 2 " + key).isActive(true).build());
            var assistant = users.save(User.builder().username("ast-" + key).password("x").fullName("Assistant " + key).isActive(true).build());
            var vehicle1 = vehicles.save(Vehicle.builder().vehicleNumber("V1-" + key).model("Van").vehicleType("VAN").status("AVAILABLE").isActive(true).build());
            var vehicle2 = vehicles.save(Vehicle.builder().vehicleNumber("V2-" + key).model("Truck").vehicleType("TRUCK").status("AVAILABLE").isActive(true).build());
            var principal = UserPrincipal.create(posStaff);
            return Map.<String, Object>of(
                    "ids", new Long[]{wh1.getId(), route.getId(), customer.getId(), product.getId(), driver1.getId(), driver2.getId(), assistant.getId(), vehicle1.getId(), vehicle2.getId()},
                    "principal", principal
            );
        });

        var principal = (UserPrincipal) setup.get("principal");
        var authorities = new ArrayList<org.springframework.security.core.GrantedAuthority>(principal.getAuthorities());
        for (String extra : List.of("ROLE_ADMIN", "SALES_EDIT", "SALES_VIEW_ALL", "DELIVERY_MANAGE")) {
            authorities.add(new SimpleGrantedAuthority(extra));
        }
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, authorities));

        Long[] ids = (Long[]) setup.get("ids");
        Long whId = ids[0], routeId = ids[1], customerId = ids[2], productId = ids[3], driver1Id = ids[4], driver2Id = ids[5], assistantId = ids[6], v1Id = ids[7], v2Id = ids[8];

        var inv1 = invoiceService.createInvoice(CreateInvoiceRequest.builder()
                .customerId(customerId).warehouseId(whId).invoiceDate(LocalDate.now()).hold(false).paymentType("CREDIT")
                .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(productId).warehouseId(whId).quantity(new BigDecimal("1")).unitPrice(new BigDecimal("100")).build()))
                .build());
        var inv2 = invoiceService.createInvoice(CreateInvoiceRequest.builder()
                .customerId(customerId).warehouseId(whId).invoiceDate(LocalDate.now()).hold(false).paymentType("CREDIT")
                .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder().productId(productId).warehouseId(whId).quantity(new BigDecimal("2")).unitPrice(new BigDecimal("100")).build()))
                .build());

        // 1. Create DRAFT with one invoice, edit DRAFT, then finalize DRAFT -> SCHEDULED
        var draft = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v1Id).notes("Initial draft").invoiceIds(List.of(inv1.getId())).isDraft(true).build());
        assertEquals("DRAFT", draft.getStatus());
        assertEquals(List.of(inv1.getId()), deliveryService.getDeliveryById(draft.getId()).getInvoiceIds());

        var updatedDraft = deliveryService.updateDelivery(draft.getId(), CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v1Id).driverId(driver1Id).assistantStaffId(assistantId)
                .scheduledDate(LocalDate.now()).notes("Updated draft").invoiceIds(List.of(inv1.getId(), inv2.getId())).isDraft(true).build());
        assertEquals("DRAFT", updatedDraft.getStatus());
        assertEquals(2, updatedDraft.getInvoices().size());

        var scheduled = deliveryService.updateDelivery(draft.getId(), CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v1Id).driverId(driver1Id).assistantStaffId(assistantId)
                .scheduledDate(LocalDate.now()).notes("Scheduled trip").invoiceIds(List.of(inv1.getId(), inv2.getId())).isDraft(false).build());
        assertEquals("SCHEDULED", scheduled.getStatus());
        assertEquals("ON_DELIVERY", vehicles.findById(v1Id).orElseThrow().getStatus());

        // 2. Edit SCHEDULED: revert inv2 back to PENDING, swap vehicle to v2Id (v1Id becomes AVAILABLE), swap driver
        var editedScheduled = deliveryService.updateDelivery(scheduled.getId(), CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).driverId(driver2Id).assistantStaffId(assistantId)
                .scheduledDate(LocalDate.now().plusDays(1)).notes("Swapped vehicle & driver").invoiceIds(List.of(inv1.getId())).isDraft(false).build());
        assertEquals("SCHEDULED", editedScheduled.getStatus());
        assertEquals(v2Id, editedScheduled.getVehicleId());
        assertEquals(driver2Id, editedScheduled.getDriverId());
        assertEquals("AVAILABLE", vehicles.findById(v1Id).orElseThrow().getStatus());
        assertEquals("ON_DELIVERY", vehicles.findById(v2Id).orElseThrow().getStatus());
        assertEquals("PENDING", invoiceRepository.findById(inv2.getId()).orElseThrow().getDeliveryStatus());
        assertNull(invoiceRepository.findById(inv2.getId()).orElseThrow().getDelivery());

        // Scheduled trip cannot be turned back into DRAFT
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.updateDelivery(scheduled.getId(), CreateDeliveryRequest.builder()
                        .routeId(routeId).vehicleId(v2Id).invoiceIds(List.of(inv1.getId())).isDraft(true).build()));

        // 3. Reschedule then edit RESCHEDULED (keeps RESCHEDULED status and same active vehicle)
        deliveryService.rescheduleDelivery(scheduled.getId(), RescheduleDeliveryRequest.builder()
                .newScheduledDate(LocalDate.now().plusDays(2)).reason("Customer request").build());
        var futureDep = java.time.LocalDateTime.now().plusDays(3);
        var editedRescheduled = deliveryService.updateDelivery(scheduled.getId(), CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                .plannedDeparture(futureDep).plannedArrival(futureDep.plusHours(4))
                .notes("Edited rescheduled").invoiceIds(List.of(inv1.getId(), inv2.getId())).isDraft(false).build());
        assertEquals("RESCHEDULED", editedRescheduled.getStatus());
        assertEquals("Edited rescheduled", editedRescheduled.getNotes());
        assertEquals(2, editedRescheduled.getInvoices().size());

        // 4. Reject creating with past plannedDeparture; reject dispatch until planned departure has passed, then allow after it passes; reject edits once IN_TRANSIT or CANCELLED
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.createDelivery(CreateDeliveryRequest.builder()
                        .routeId(routeId).vehicleId(v1Id).driverId(driver2Id).assistantStaffId(assistantId)
                        .plannedDeparture(java.time.LocalDateTime.now().minusHours(2))
                        .invoiceIds(List.of(inv2.getId())).isDraft(false).build()));
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.dispatchDelivery(scheduled.getId(), new UpdateDeliveryStatusRequest()));
        var pastDep = java.time.LocalDateTime.now().minusMinutes(15);
        tx.executeWithoutResult(status -> {
            var entity = deliveryRepository.findById(scheduled.getId()).orElseThrow();
            entity.setPlannedDeparture(pastDep);
            entity.setPlannedArrival(pastDep.plusHours(4));
            deliveryRepository.save(entity);
        });
        deliveryService.dispatchDelivery(scheduled.getId(), UpdateDeliveryStatusRequest.builder()
                .departureTime(pastDep.plusMinutes(5)).notes("Dispatched on time").build());
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.updateDelivery(scheduled.getId(), CreateDeliveryRequest.builder()
                        .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                        .scheduledDate(LocalDate.now().plusDays(3)).invoiceIds(List.of(inv1.getId())).isDraft(false).build()));

        deliveryService.cancelDelivery(scheduled.getId(), new UpdateDeliveryStatusRequest());
        var reloadedCancelled = deliveryService.getDeliveryById(scheduled.getId());
        assertEquals(2, reloadedCancelled.getInvoices().size(), "Cancelled delivery preserves invoice snapshot for viewing");
        assertNotNull(reloadedCancelled.getCancellationDate());
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.updateDelivery(scheduled.getId(), CreateDeliveryRequest.builder()
                        .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                        .scheduledDate(LocalDate.now().plusDays(3)).invoiceIds(List.of(inv1.getId())).isDraft(false).build()));

        // 5. Draft delivery can also be cancelled directly without touching vehicles locked elsewhere
        var draftToCancel = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).notes("Temp draft").isDraft(true).build());
        var cancelReq = new UpdateDeliveryStatusRequest();
        cancelReq.setCancellationReason("Draft discarded");
        var cancelledDraft = deliveryService.cancelDelivery(draftToCancel.getId(), cancelReq);
        assertEquals("CANCELLED", cancelledDraft.getStatus());
        assertEquals("Draft discarded", cancelledDraft.getCancellationReason());

        // 6. Schedule two non-overlapping deliveries for SAME vehicle/driver/assistant using plannedArrival window
        var firstTripDep = java.time.LocalDateTime.now().plusHours(2);
        var firstTripArr = firstTripDep.plusHours(4);
        var firstTrip = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                .plannedDeparture(firstTripDep).plannedArrival(firstTripArr)
                .invoiceIds(List.of(inv1.getId())).isDraft(false).build());
        assertEquals(firstTripArr, firstTrip.getPlannedArrival());

        // Overlapping window before firstTripArr must be rejected
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.createDelivery(CreateDeliveryRequest.builder()
                        .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                        .plannedDeparture(firstTripDep.plusHours(2)).plannedArrival(firstTripArr.plusHours(3))
                        .invoiceIds(List.of(inv2.getId())).isDraft(false).build()));

        // Scheduling after firstTripArr succeeds for the same vehicle, driver, and assistant
        var secondTrip = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                .plannedDeparture(firstTripArr.plusMinutes(30)).plannedArrival(firstTripArr.plusHours(4))
                .invoiceIds(List.of(inv2.getId())).isDraft(false).build());
        assertEquals("SCHEDULED", secondTrip.getStatus());
        deliveryService.cancelDelivery(secondTrip.getId(), new UpdateDeliveryStatusRequest());
        deliveryService.cancelDelivery(firstTrip.getId(), new UpdateDeliveryStatusRequest());

        // 7. Delivered non-pickup delivery trip rejects cancellation (vehicle still becomes AVAILABLE once no active trip remains)
        var deliveredDep = java.time.LocalDateTime.now().plusHours(1);
        var deliveredTrip = deliveryService.createDelivery(CreateDeliveryRequest.builder()
                .routeId(routeId).vehicleId(v2Id).driverId(driver1Id).assistantStaffId(assistantId)
                .plannedDeparture(deliveredDep).plannedArrival(deliveredDep.plusHours(4))
                .invoiceIds(List.of(inv1.getId())).isDraft(false).build());
        tx.executeWithoutResult(status -> {
            var entity = deliveryRepository.findById(deliveredTrip.getId()).orElseThrow();
            entity.setPlannedDeparture(java.time.LocalDateTime.now().minusHours(3));
            deliveryRepository.save(entity);
        });
        deliveryService.dispatchDelivery(deliveredTrip.getId(), UpdateDeliveryStatusRequest.builder()
                .departureTime(java.time.LocalDateTime.now().minusHours(2)).build());
        deliveryService.completeDelivery(deliveredTrip.getId(), UpdateDeliveryStatusRequest.builder()
                .returnTime(java.time.LocalDateTime.now()).build());
        assertEquals("AVAILABLE", vehicles.findById(v2Id).orElseThrow().getStatus());
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () ->
                deliveryService.cancelDelivery(deliveredTrip.getId(), new UpdateDeliveryStatusRequest()));
    }
}
