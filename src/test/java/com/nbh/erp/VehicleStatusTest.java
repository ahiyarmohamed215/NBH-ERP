package com.nbh.erp;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.delivery.dto.CreateVehicleRequest;
import com.nbh.erp.delivery.dto.VehicleDto;
import com.nbh.erp.delivery.service.VehicleService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class VehicleStatusTest {

    @Autowired
    private VehicleService vehicleService;

    @Autowired
    private com.nbh.erp.user.repository.UserRepository userRepository;

    @BeforeEach
    void setUpSecurity() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "admin",
                        "password",
                        List.of(new SimpleGrantedAuthority("ROLE_ADMIN"), new SimpleGrantedAuthority("DELIVERY_MANAGE"))
                )
        );
    }

    @Test
    void testVehicleStatusTransitionsAndValidation() {
        String vehicleNumber = "TEST-VEH-" + System.currentTimeMillis();
        Long staffId = userRepository.save(com.nbh.erp.user.entity.User.builder()
                .username("vehicle-maintainer-test").email("vehicle-maintainer-test@example.com")
                .password("unused-in-test").fullName("Vehicle Maintainer")
                .isActive(true).approvalStatus("APPROVED").build()).getId();
        VehicleDto created = vehicleService.createVehicle(CreateVehicleRequest.builder()
                .vehicleNumber(vehicleNumber)
                .model("Tata Prima 2528.K")
                .vehicleType("TRUCK")
                .capacityKg(12000.0)
                .assignedStaffId(staffId)
                .status("DRAFT")
                .notes("New test vehicle")
                .build());

        assertNotNull(created.getId());
        assertEquals("AVAILABLE", created.getStatus());
        assertEquals(staffId, vehicleService.getVehicleById(created.getId()).getAssignedStaffId());

        // Change to IN_SERVICE
        var now = java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Colombo"));
        var serviceEnd = now.plusHours(2).withNano(0);
        assertThrows(BusinessException.class, () ->
                vehicleService.changeStatus(created.getId(), "IN_SERVICE", "Maintenance"));
        assertThrows(BusinessException.class, () ->
                vehicleService.changeStatus(created.getId(), "IN_SERVICE", "Maintenance", now.minusMinutes(1)));
        VehicleDto inService = vehicleService.changeStatus(created.getId(), "IN_SERVICE", "Scheduled 50,000km engine maintenance", serviceEnd);
        assertEquals("IN_SERVICE", inService.getStatus());
        assertEquals(serviceEnd, vehicleService.getVehicleById(created.getId()).getServiceEndsAt());
        assertTrue(vehicleService.getAvailableVehicles().stream().noneMatch(v -> v.getId().equals(created.getId())));
        vehicleRepository.findById(created.getId()).orElseThrow().setServiceEndsAt(now.minusMinutes(1));
        assertEquals("AVAILABLE", vehicleService.getVehicleById(created.getId()).getStatus());
        assertTrue(vehicleService.getAvailableVehicles().stream().anyMatch(v -> v.getId().equals(created.getId())));

        // Change to IN_GARAGE
        VehicleDto inGarage = vehicleService.changeStatus(created.getId(), "IN_GARAGE", "Parked at central workshop yard");
        assertEquals("IN_GARAGE", inGarage.getStatus());
        assertEquals("Parked at central workshop yard", vehicleService.getVehicleById(created.getId()).getStatusReason());
        VehicleDto edited = vehicleService.updateVehicle(created.getId(), CreateVehicleRequest.builder()
                .vehicleNumber(vehicleNumber).model("Updated truck").vehicleType("THREEWHEEL")
                .assignedStaffId(staffId).status("AVAILABLE").build());
        assertEquals("IN_GARAGE", edited.getStatus(), "Editing vehicle details preserves its status");
        assertEquals(staffId, edited.getAssignedStaffId());
        assertEquals("THREEWHEEL", edited.getVehicleType());
        assertEquals("Parked at central workshop yard", edited.getStatusReason());

        // Cannot change created vehicle back to DRAFT
        assertThrows(BusinessException.class, () ->
                vehicleService.changeStatus(created.getId(), "DRAFT", "Pending registration verification")
        );

        // Change back to AVAILABLE
        VehicleDto available = vehicleService.changeStatus(created.getId(), "AVAILABLE", "Vehicle passed inspection and ready for duty");
        assertEquals("AVAILABLE", available.getStatus());

        // Test invalid status
        assertThrows(BusinessException.class, () ->
                vehicleService.changeStatus(created.getId(), "INVALID_STATUS", "Some reason")
        );

        // Test blank reason
        assertThrows(BusinessException.class, () ->
                vehicleService.changeStatus(created.getId(), "IN_GARAGE", "   ")
        );

        VehicleDto draft = vehicleService.createVehicle(CreateVehicleRequest.builder().draft(true).model("Draft truck").build());
        for (String target : List.of("AVAILABLE", "IN_SERVICE", "IN_GARAGE", "INACTIVE")) {
            assertThrows(BusinessException.class, () -> vehicleService.changeStatus(draft.getId(), target, "Attempt to change draft"));
        }
        assertEquals("DRAFT", vehicleService.getVehicleById(draft.getId()).getStatus());
    }

    @Autowired jakarta.persistence.EntityManager em;
    @Autowired com.nbh.erp.delivery.service.DeliveryService deliveries;
    @Autowired com.nbh.erp.delivery.repository.VehicleRepository vehicleRepository;
    @Autowired com.nbh.erp.delivery.repository.DeliveryRepository deliveryRepository;

    @Test void scheduledAndRescheduledTripsReserveVehicleUntilCompletion() {
        String key="RESERVE-"+java.util.UUID.randomUUID().toString().substring(0,8);
        var customer=com.nbh.erp.customer.entity.Customer.builder().customerCode(key).name(key).isActive(true).build();em.persist(customer);
        var warehouse=com.nbh.erp.warehouse.entity.Warehouse.builder().code(key).name(key).build();em.persist(warehouse);
        var driver=com.nbh.erp.user.entity.User.builder().username(key+"-driver").email(key+"-driver@test.com").password("unused").isActive(true).approvalStatus("APPROVED").build();em.persist(driver);
        var assistant=com.nbh.erp.user.entity.User.builder().username(key+"-assistant").email(key+"-assistant@test.com").password("unused").isActive(true).approvalStatus("APPROVED").build();em.persist(assistant);
        var vehicle=com.nbh.erp.delivery.entity.Vehicle.builder().vehicleNumber(key).model("Truck").isActive(true).status("AVAILABLE").build();em.persist(vehicle);
        var route=com.nbh.erp.delivery.entity.DeliveryRoute.builder().routeCode(key).routeName(key).isActive(true).status("ACTIVE").build();em.persist(route);
        var invoice=com.nbh.erp.sales.entity.Invoice.builder().invoiceNumber(key).invoiceDate(java.time.LocalDate.now()).customer(customer).warehouse(warehouse).status("COMPLETED").netTotal(new java.math.BigDecimal("100")).balanceAmount(new java.math.BigDecimal("100")).build();em.persist(invoice);em.flush();
        var now = java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Colombo"));
        var serviceEnd = now.plusHours(2).withNano(0);
        vehicleService.changeStatus(vehicle.getId(), "IN_SERVICE", "Oil change", serviceEnd);
        var tripRequest = com.nbh.erp.delivery.dto.CreateDeliveryRequest.builder()
                .routeId(route.getId()).vehicleId(vehicle.getId()).driverId(driver.getId())
                .assistantStaffId(assistant.getId()).invoiceIds(List.of(invoice.getId()));
        assertThrows(BusinessException.class, () ->
                deliveries.createDelivery(tripRequest.plannedDeparture(serviceEnd.minusMinutes(1)).build()));
        var trip = deliveries.createDelivery(tripRequest.plannedDeparture(serviceEnd).build());
        assertEquals("IN_SERVICE", vehicleService.getVehicleById(vehicle.getId()).getStatus());
        assertEquals(serviceEnd, vehicle.getServiceEndsAt());
        assertThrows(BusinessException.class, () ->
                deliveries.rescheduleDelivery(trip.getId(), com.nbh.erp.delivery.dto.RescheduleDeliveryRequest.builder()
                        .newPlannedDeparture(serviceEnd.minusMinutes(1)).reason("Move earlier").build()));
        vehicle.setServiceEndsAt(now.minusMinutes(1));
        assertEquals("SCHEDULED",trip.getStatus());assertEquals("ON_DELIVERY",vehicleService.getVehicleById(vehicle.getId()).getStatus());
        assertTrue(vehicleService.getVehicleById(vehicle.getId()).getDeliveryAssigned());
        assertTrue(vehicleService.getAvailableVehicles().stream().noneMatch(v->v.getId().equals(vehicle.getId())));
        assertThrows(BusinessException.class,()->vehicleService.changeStatus(vehicle.getId(),"AVAILABLE","Release reserved vehicle"));
        // Legacy incorrect status must not make a reserved vehicle selectable or bookable.
        vehicle.setStatus("AVAILABLE");em.flush();
        assertEquals("ON_DELIVERY",vehicleService.getVehicleById(vehicle.getId()).getStatus());
        assertTrue(vehicleService.getAvailableVehicles().stream().noneMatch(v->v.getId().equals(vehicle.getId())));
        assertThrows(BusinessException.class,()->deliveries.createDelivery(com.nbh.erp.delivery.dto.CreateDeliveryRequest.builder().isDraft(true).vehicleId(vehicle.getId()).build()));

        var parked = vehicleService.changeStatus(vehicle.getId(), "IN_GARAGE", "Parked for inspection");
        assertEquals("IN_GARAGE", parked.getStatus());
        assertTrue(parked.getDeliveryAssigned());
        assertFalse(parked.getDeliveryInTransit());
        deliveries.rescheduleDelivery(trip.getId(),com.nbh.erp.delivery.dto.RescheduleDeliveryRequest.builder().newScheduledDate(java.time.LocalDate.now().plusDays(1)).reason("Customer requested tomorrow").build());
        assertEquals("IN_GARAGE",vehicle.getStatus());assertEquals(1,deliveryRepository.activeTripsForStaff(driver.getId()));
        deliveryRepository.findById(trip.getId()).orElseThrow().setPlannedDeparture(now.minusHours(2));
        assertThrows(BusinessException.class, () -> deliveries.dispatchDelivery(trip.getId(), null));
        assertEquals("ON_DELIVERY", vehicleService.changeStatus(vehicle.getId(), "AVAILABLE", "Inspection complete").getStatus());
        deliveries.dispatchDelivery(trip.getId(),com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest.builder().departureTime(java.time.LocalDateTime.now().minusHours(1)).build());
        assertEquals("ON_DELIVERY",vehicle.getStatus());
        assertTrue(vehicleService.getVehicleById(vehicle.getId()).getDeliveryInTransit());
        assertThrows(BusinessException.class, () -> vehicleService.changeStatus(vehicle.getId(), "IN_GARAGE", "Park"));
        deliveries.completeDelivery(trip.getId(),com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest.builder().returnTime(java.time.LocalDateTime.now()).build());
        assertEquals("AVAILABLE",vehicleService.getVehicleById(vehicle.getId()).getStatus());
        assertFalse(vehicleService.getVehicleById(vehicle.getId()).getDeliveryAssigned());
        assertTrue(vehicleService.getAvailableVehicles().stream().anyMatch(v->v.getId().equals(vehicle.getId())));
    }
}
