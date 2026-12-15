package com.nbh.erp.delivery.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.delivery.dto.CreateDeliveryRequest;
import com.nbh.erp.delivery.dto.RescheduleDeliveryRequest;
import com.nbh.erp.delivery.dto.DeliveryDto;
import com.nbh.erp.delivery.dto.DeliverySummaryDto;
import com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.entity.DeliveryRoute;
import com.nbh.erp.delivery.entity.Vehicle;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.delivery.repository.DeliveryRouteRepository;
import com.nbh.erp.delivery.repository.VehicleRepository;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class DeliveryService {
    private final com.nbh.erp.common.service.IdempotencyService idempotency;

    private final DeliveryRepository deliveryRepository;
    private final com.nbh.erp.salesreturn.repository.SalesReturnRepository returnRepository;
    private final com.nbh.erp.salesreturn.service.CreditNoteService returnCredits;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nbh.erp.customer.service.CustomerAccountService customerAccounts;

    @Transactional(readOnly=true)
    public List<com.nbh.erp.delivery.dto.RejectedReturnDto> pendingRejected(List<Long> invoiceIds) {
        return pendingRejected(invoiceIds, null);
    }

    @Transactional(readOnly=true)
    public List<com.nbh.erp.delivery.dto.RejectedReturnDto> pendingRejected(List<Long> invoiceIds, Long deliveryId) {
        if(invoiceIds==null || invoiceIds.isEmpty())return List.of();
        var customers=invoiceRepository.findAllById(invoiceIds).stream().filter(i->Boolean.TRUE.equals(i.getCustomer().getIsActive()))
                .map(i->i.getCustomer().getId()).distinct().toList();
        if (customers.isEmpty()) return List.of();
        var customerSet = new HashSet<>(customers);
        Map<Long, com.nbh.erp.salesreturn.entity.SalesReturn> combined = new LinkedHashMap<>();
        for (var r : returnRepository.pendingRejected(customers)) {
            combined.put(r.getId(), r);
        }
        if (deliveryId != null) {
            for (var r : returnRepository.findByRejectedDeliveryIdOrderByIdAsc(deliveryId)) {
                if (!"CANCELLED".equalsIgnoreCase(r.getStatus()) && !"CANCELED".equalsIgnoreCase(r.getStatus())
                        && r.getCustomer() != null && customerSet.contains(r.getCustomer().getId())
                        && r.getItems().stream().anyMatch(i -> "REJECTED".equals(i.getConditionType()))) {
                    combined.put(r.getId(), r);
                }
            }
        }
        return combined.values().stream()
                .sorted(Comparator.comparing(com.nbh.erp.salesreturn.entity.SalesReturn::getId))
                .map(com.nbh.erp.delivery.dto.RejectedReturnDto::from)
                .toList();
    }
    private final com.nbh.erp.customer.service.CustomerBalanceService customerBalances;
    private final com.nbh.erp.payment.service.PaymentService customerPayments;
    private final DeliveryRouteRepository routeRepository;
    private final VehicleRepository vehicleRepository;
    private final UserRepository userRepository;
    private final WarehouseRepository warehouseRepository;
    private final InvoiceRepository invoiceRepository;
    private final AuditLogService auditLogService;
    private final com.nbh.erp.sequence.service.DocumentSequenceService sequences;

    @Transactional(readOnly = true)
    public List<DeliveryDto> searchDeliveries(String status, Long routeId, Long vehicleId, LocalDate startDate, LocalDate endDate, String search) {
        return deliveryRepository.searchDeliveries(status, routeId, vehicleId, startDate, endDate, search)
                .stream()
                .map(d -> enrichDelivery(d, DeliveryDto.from(d, true)))
                .toList();
    }

    @Transactional(readOnly = true)
    public DeliveryDto getDeliveryById(Long id) {
        Delivery d = deliveryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        var dto = enrichDelivery(d, DeliveryDto.from(d, true));
        if ("IN_TRANSIT".equals(d.getStatus()) || "DELIVERED".equals(d.getStatus())) {
            dto.setNotDeliveredInvoiceNumbers(deliveryRepository.notDeliveredInvoiceNumbers(id));
        }
        if ("DELIVERED".equals(d.getStatus())) {
            var invoiceNumbers = new HashMap<Long, String>();
            d.getInvoices().forEach(invoice -> invoiceNumbers.put(invoice.getId(), invoice.getInvoiceNumber()));
            dto.setInvoicePaymentTerms(deliveryRepository.invoicePaymentTerms(id).stream()
                    .filter(terms -> invoiceNumbers.containsKey(terms.getInvoiceId()))
                    .map(terms -> new DeliveryDto.InvoicePaymentTerms(invoiceNumbers.get(terms.getInvoiceId()), terms.getMethod(), terms.getAmount()))
                    .toList());
        }
        return dto;
    }

    @Transactional(readOnly = true)
    public List<InvoiceDto> getPendingInvoicesForDelivery() {
        return invoiceRepository.findAll().stream()
                .filter(inv -> Boolean.TRUE.equals(inv.getCustomer().getIsActive()))
                .filter(inv -> com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(inv.getStatus()) &&
                        (inv.getDelivery() == null || "PENDING".equalsIgnoreCase(inv.getDeliveryStatus())))
                .map(InvoiceDto::from)
                .toList();
    }

    private static final Set<String> EDITABLE_STATUSES = Set.of("DRAFT", "SCHEDULED", "RESCHEDULED");
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Colombo");
    private static final DateTimeFormatter MESSAGE_DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    static LocalDateTime nowInBusinessZone() {
        return LocalDateTime.now(BUSINESS_ZONE);
    }

    private static LocalDateTime effectivePlannedStart(Delivery trip) {
        if (trip == null) return null;
        if (trip.getPlannedDeparture() != null) return trip.getPlannedDeparture();
        if (trip.getRescheduledDate() != null) return trip.getRescheduledDate().atStartOfDay();
        if (trip.getScheduledDate() != null) return trip.getScheduledDate().atStartOfDay();
        return trip.getDepartureTime();
    }

    static boolean windowsOverlap(LocalDateTime aStart, LocalDateTime aEnd, LocalDateTime bStart, LocalDateTime bEnd) {
        if (aStart == null || bStart == null) return true;
        boolean aBeforeBEnd = bEnd == null || aStart.isBefore(bEnd);
        boolean bBeforeAEnd = aEnd == null || bStart.isBefore(aEnd);
        return aBeforeBEnd && bBeforeAEnd;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto createDelivery(CreateDeliveryRequest req) {
        var ticket = idempotency.reserve("createDelivery", req);
        if (ticket != null && ticket.getResourceId() != null) return getDeliveryById(ticket.getResourceId());

        ResolvedDeliveryInput input = resolveDeliveryInput(req, null);
        Delivery delivery = Delivery.builder()
                .deliveryNumber(sequences.getNextNumber(input.pickup ? "PKP" : "DEL"))
                .build();
        applyResolvedFields(delivery, input, input.isDraft ? "DRAFT" : input.pickup ? "DELIVERED" : "SCHEDULED");

        Delivery saved = persistDeliveryChanges(delivery, input, List.of());

        auditLogService.log(
                input.isDraft ? "DELIVERY_DRAFT_CREATE" : input.pickup ? "DELIVERY_PICKUP" : "DELIVERY_CREATE",
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' created (Status: %s)", saved.getDeliveryNumber(), saved.getStatus())
        );

        return idempotency.complete(ticket, saved.getId(), enrichDelivery(saved, DeliveryDto.from(saved, true)));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto updateDelivery(Long id, CreateDeliveryRequest req) {
        Delivery existing = deliveryRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        String previousStatus = existing.getStatus() == null ? "" : existing.getStatus().trim().toUpperCase(Locale.ROOT);
        boolean editablePickup = "PICKUP".equalsIgnoreCase(existing.getDeliveryType()) && "DELIVERED".equals(previousStatus);
        if (!EDITABLE_STATUSES.contains(previousStatus) && !editablePickup) {
            throw new BusinessException("Only draft, scheduled, rescheduled, or pickup delivery trips can be edited");
        }
        boolean wasDraft = "DRAFT".equals(previousStatus);
        if (!wasDraft && req.isDraft()) {
            throw new BusinessException("Only draft delivery trips can be saved as draft");
        }

        ResolvedDeliveryInput input = resolveDeliveryInput(req, existing);
        if (!wasDraft) {
            String existingType = existing.getDeliveryType() == null || existing.getDeliveryType().isBlank()
                    ? "DELIVERY" : existing.getDeliveryType().trim().toUpperCase(Locale.ROOT);
            if (!existingType.equals(input.deliveryType)) {
                throw new BusinessException("Cannot change delivery type after scheduling");
            }
        }

        Vehicle previousVehicle = existing.getVehicle();
        List<Invoice> previousInvoices = existing.getInvoices() != null ? new ArrayList<>(existing.getInvoices()) : List.of();
        String nextStatus = input.isDraft
                ? "DRAFT"
                : wasDraft ? (input.pickup ? "DELIVERED" : "SCHEDULED") : previousStatus;

        applyResolvedFields(existing, input, nextStatus);
        Delivery saved = persistDeliveryChanges(existing, input, previousInvoices);

        if (previousVehicle != null
                && (input.vehicle == null || !Objects.equals(previousVehicle.getId(), input.vehicle.getId()))
                && !wasDraft) {
            releaseVehicleIfUnassigned(previousVehicle, saved.getId());
        }

        String auditAction = input.isDraft ? "DELIVERY_DRAFT_UPDATE"
                : (wasDraft && input.pickup) ? "DELIVERY_PICKUP"
                : wasDraft ? "DELIVERY_SCHEDULE_FROM_DRAFT" : "DELIVERY_UPDATE";
        auditLogService.log(
                auditAction,
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' updated (Status: %s)", saved.getDeliveryNumber(), saved.getStatus())
        );

        return enrichDelivery(saved, DeliveryDto.from(saved, true));
    }

    private record ResolvedDeliveryInput(
            boolean isDraft,
            String deliveryType,
            boolean pickup,
            String pickupName,
            String pickupNic,
            String pickupVehicle,
            LocalDateTime collectedAt,
            User driver,
            User assistantStaff,
            Vehicle vehicle,
            DeliveryRoute route,
            Warehouse warehouse,
            List<Invoice> selectedInvoices,
            String specialInvoiceIds,
            String draftInvoiceIds,
            List<Long> rejectedReturnIds,
            BigDecimal totalAmount,
            LocalDate scheduledDate,
            LocalDateTime plannedDeparture,
            LocalDateTime plannedArrival,
            CreateDeliveryRequest req
    ) {}

    private ResolvedDeliveryInput resolveDeliveryInput(CreateDeliveryRequest req, Delivery existing) {
        Long existingId = existing != null ? existing.getId() : null;
        boolean wasDraft = existing != null && "DRAFT".equalsIgnoreCase(existing.getStatus());
        boolean isDraft = req.isDraft();
        String deliveryType = req.getDeliveryType() == null || req.getDeliveryType().isBlank()
                ? "DELIVERY" : req.getDeliveryType().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("DELIVERY", "PICKUP").contains(deliveryType)) throw new BusinessException("Choose Delivery or Pickup");
        boolean pickup = "PICKUP".equals(deliveryType);
        String pickupName = req.getPickupName() == null ? null : req.getPickupName().trim();
        String pickupNic = req.getPickupNic() == null ? null : req.getPickupNic().trim().toUpperCase(Locale.ROOT);
        String pickupVehicle = req.getPickupVehicleNumber() == null ? null : req.getPickupVehicleNumber().trim().toUpperCase(Locale.ROOT);
        if (pickup) {
            if (req.getRouteId() != null || req.getVehicleId() != null || req.getDriverId() != null || req.getAssistantStaffId() != null) {
                throw new BusinessException("Pickup does not use a delivery route, fleet vehicle or delivery crew");
            }
            if (pickupName != null && pickupName.length() > 100) throw new BusinessException("Pickup person's name must be 100 characters or fewer");
            if (pickupNic != null && pickupNic.length() > 12) throw new BusinessException("NIC must be 12 characters or fewer");
            if (pickupVehicle != null && pickupVehicle.length() > 50) throw new BusinessException("Pickup vehicle number must be 50 characters or fewer");
            if (req.getNotes() != null && req.getNotes().length() > 5000) throw new BusinessException("Remarks must be 5000 characters or fewer");
            if (!isDraft) {
                if (pickupName == null || pickupName.isBlank()) throw new BusinessException("Enter the pickup person's name");
                if (pickupNic == null || !pickupNic.matches("(?:\\d{9}[VX]|\\d{12})")) throw new BusinessException("Enter a valid NIC: 9 digits followed by V/X, or 12 digits");
                if (pickupVehicle == null || pickupVehicle.isBlank()) throw new BusinessException("Enter the pickup vehicle number");
            }
        }

        LocalDateTime plannedDeparture = !pickup
                ? (req.getPlannedDeparture() != null
                        ? req.getPlannedDeparture()
                        : (req.getScheduledDate() != null ? req.getScheduledDate().atStartOfDay() : null))
                : null;
        LocalDateTime plannedArrival = !pickup ? req.getPlannedArrival() : null;
        LocalDate scheduledDate = !pickup
                ? (plannedDeparture != null ? plannedDeparture.toLocalDate() : req.getScheduledDate())
                : null;

        if (isDraft) {
            boolean hasAny = req.getWarehouseId() != null
                    || req.getRouteId() != null
                    || req.getVehicleId() != null
                    || req.getDriverId() != null
                    || req.getAssistantStaffId() != null
                    || scheduledDate != null
                    || plannedDeparture != null
                    || plannedArrival != null
                    || (req.getNotes() != null && !req.getNotes().trim().isEmpty())
                    || req.getStartOdometer() != null
                    || (req.getInvoiceIds() != null && !req.getInvoiceIds().isEmpty())
                    || (req.getSpecialInvoiceIds() != null && !req.getSpecialInvoiceIds().isEmpty());
            hasAny = hasAny || (pickup && ((pickupName != null && !pickupName.isBlank()) || (pickupNic != null && !pickupNic.isBlank()) || (pickupVehicle != null && !pickupVehicle.isBlank())));
            if (!hasAny) {
                throw new BusinessException("Fill at least one input before saving a delivery draft");
            }
            if (plannedDeparture != null && plannedArrival != null && plannedArrival.isBefore(plannedDeparture)) {
                throw new BusinessException("Planned arrival cannot be before planned departure");
            }
        } else {
            if (!pickup && (req.getDriverId() == null || req.getAssistantStaffId() == null)) {
                throw new BusinessException("Primary driver and assistant staff are required");
            }
            if (!pickup && plannedDeparture == null) {
                throw new BusinessException("Planned departure is required");
            }
            if (!pickup && req.getPlannedDeparture() != null
                    && (existing == null || wasDraft || !Objects.equals(plannedDeparture, existing.getPlannedDeparture()))
                    && plannedDeparture.isBefore(nowInBusinessZone().minusMinutes(1))) {
                throw new BusinessException("Planned departure cannot be in the past");
            }
            if (!pickup && plannedArrival != null && !plannedArrival.isAfter(plannedDeparture)) {
                throw new BusinessException("Planned arrival must be after planned departure");
            }
            if (req.getInvoiceIds() == null || req.getInvoiceIds().isEmpty()) {
                throw new BusinessException("At least one valid invoice must be selected for delivery");
            }
        }

        if (req.getDriverId() != null && req.getAssistantStaffId() != null && req.getDriverId().equals(req.getAssistantStaffId())) {
            throw new BusinessException("Primary driver and assistant staff must be two different staff members");
        }

        User driver = resolveAssignedStaff(req.getDriverId(), "User (Driver)", isDraft, existingId, plannedDeparture, plannedArrival);
        User assistantStaff = resolveAssignedStaff(req.getAssistantStaffId(), "User (Assistant Staff)", isDraft, existingId, plannedDeparture, plannedArrival);
        Vehicle vehicle = resolveAssignedVehicle(req.getVehicleId(), existing, wasDraft, isDraft, plannedDeparture, plannedArrival);

        DeliveryRoute route = null;
        if (req.getRouteId() != null) {
            route = routeRepository.findById(req.getRouteId()).orElse(null);
            if (route == null) throw new BusinessException("Unknown route");
            if (route.isDeleted() || !Boolean.TRUE.equals(route.getIsActive()) || !"ACTIVE".equals(route.getStatus())) {
                throw new BusinessException("Route is not available");
            }
        }

        Warehouse warehouse = null;
        if (req.getWarehouseId() != null) {
            warehouse = warehouseRepository.findById(req.getWarehouseId()).orElse(null);
            if (warehouse == null) throw new BusinessException("Unknown warehouse");
        }

        List<Invoice> selectedInvoices = List.of();
        if (req.getInvoiceIds() != null && !req.getInvoiceIds().isEmpty()) {
            selectedInvoices = req.getInvoiceIds().stream().distinct().sorted()
                    .map(invId -> invoiceRepository.findByIdForUpdate(invId).orElseThrow(() -> new BusinessException("Unknown invoice: " + invId)))
                    .toList();
            if (warehouse == null) {
                var distinctWarehouseIds = selectedInvoices.stream()
                        .map(Invoice::getWarehouse)
                        .filter(Objects::nonNull)
                        .map(Warehouse::getId)
                        .distinct()
                        .toList();
                if (distinctWarehouseIds.size() == 1) {
                    warehouse = selectedInvoices.get(0).getWarehouse();
                }
            }
            for (Invoice inv : selectedInvoices) {
                com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer());
                boolean ownedByThisDelivery = existingId != null && inv.getDelivery() != null && existingId.equals(inv.getDelivery().getId());
                if (!isDraft && (!com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(inv.getStatus())
                        || (inv.getDelivery() != null && !ownedByThisDelivery))) {
                    throw new BusinessException(String.format("Invoice '%s' is already in transit under delivery trip '%s'",
                            inv.getInvoiceNumber(), inv.getDelivery() != null ? inv.getDelivery().getDeliveryNumber() : "ineligible"));
                }
            }
        }

        if (pickup && req.getRejectedReturnIds() != null && !req.getRejectedReturnIds().isEmpty()) {
            throw new BusinessException("Schedule rejected goods on a delivery trip");
        }

        BigDecimal totalAmount = selectedInvoices.stream()
                .map(Invoice::getNetTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        String specialInvoiceIds = formatIdCsv(req.getSpecialInvoiceIds());
        String draftInvoiceIds = isDraft ? formatIdCsv(selectedInvoices.stream().map(Invoice::getId).toList()) : null;
        LocalDateTime collectedAt = pickup && !isDraft
                ? (existing != null && existing.getPickupCollectedAt() != null ? existing.getPickupCollectedAt() : LocalDateTime.now())
                : null;
        List<Long> rejectedReturnIds = req.getRejectedReturnIds() == null
                ? List.of()
                : req.getRejectedReturnIds().stream().distinct().sorted().toList();

        return new ResolvedDeliveryInput(
                isDraft, deliveryType, pickup, pickupName, pickupNic, pickupVehicle, collectedAt,
                driver, assistantStaff, vehicle, route, warehouse, selectedInvoices,
                specialInvoiceIds, draftInvoiceIds, rejectedReturnIds, totalAmount,
                scheduledDate, plannedDeparture, plannedArrival, req
        );
    }

    private User resolveAssignedStaff(Long staffId, String roleLabel, boolean isDraft, Long existingId,
                                      LocalDateTime windowStart, LocalDateTime windowEnd) {
        if (staffId == null) return null;
        if (!isDraft) {
            userRepository.findByIdForUpdate(staffId).orElseThrow(() -> new BusinessException("Unknown staff member"));
            List<Delivery> activeTrips = existingId != null
                    ? deliveryRepository.findActiveTripsForStaffExcluding(staffId, existingId)
                    : deliveryRepository.findActiveTripsForStaff(staffId);
            boolean overlaps = activeTrips.stream()
                    .anyMatch(trip -> windowsOverlap(effectivePlannedStart(trip), trip.getPlannedArrival(), windowStart, windowEnd));
            if (overlaps) {
                throw new BusinessException("Staff member is already assigned to an overlapping active trip");
            }
        }
        User staff = userRepository.findById(staffId)
                .orElseThrow(() -> new ResourceNotFoundException(roleLabel, "id", staffId));
        if (!Boolean.TRUE.equals(staff.getIsActive()) || staff.isDeleted()) {
            throw new BusinessException("Assigned staff must be active");
        }
        return staff;
    }

    private Vehicle resolveAssignedVehicle(Long vehicleId, Delivery existing, boolean wasDraft, boolean isDraft,
                                           LocalDateTime windowStart, LocalDateTime windowEnd) {
        if (vehicleId == null) return null;
        Vehicle vehicle = vehicleRepository.findByIdForUpdate(vehicleId).orElse(null);
        if (vehicle == null) throw new BusinessException("Unknown vehicle");
        Long existingId = existing != null ? existing.getId() : null;
        boolean sameActiveVehicle = existing != null && !wasDraft && existing.getVehicle() != null
                && Objects.equals(existing.getVehicle().getId(), vehicle.getId());
        List<Delivery> activeTrips = existingId != null
                ? deliveryRepository.findActiveTripsForVehicleExcluding(vehicle.getId(), existingId)
                : deliveryRepository.findActiveTripsForVehicle(vehicle.getId());
        LocalDateTime now = nowInBusinessZone();
        String status = vehicle.effectiveStatus(now);
        boolean statusAllowed = "AVAILABLE".equals(status)
                || ("IN_SERVICE".equals(status) && windowStart != null && vehicle.getServiceEndsAt() != null
                    && !windowStart.isBefore(vehicle.getServiceEndsAt()))
                || ("ON_DELIVERY".equals(status) && (sameActiveVehicle || isDraft || !activeTrips.isEmpty()));
        boolean overlaps = activeTrips.stream()
                .anyMatch(trip -> windowsOverlap(effectivePlannedStart(trip), trip.getPlannedArrival(), windowStart, windowEnd));
        if (vehicle.isDeleted() || !Boolean.TRUE.equals(vehicle.getIsActive()) || !statusAllowed || overlaps) {
            throw new BusinessException("Vehicle is not available for the selected schedule window");
        }
        return vehicle;
    }

    private void applyResolvedFields(Delivery delivery, ResolvedDeliveryInput in, String status) {
        CreateDeliveryRequest req = in.req;
        delivery.setDeliveryType(in.deliveryType);
        delivery.setPickupName(in.pickup ? in.pickupName : null);
        delivery.setPickupNic(in.pickup ? in.pickupNic : null);
        delivery.setPickupCollectedAt(in.collectedAt);
        delivery.setWarehouse(in.warehouse);
        delivery.setRoute(in.route);
        delivery.setVehicle(in.vehicle);
        delivery.setVehicleNumber(in.pickup ? in.pickupVehicle : in.vehicle != null ? in.vehicle.getVehicleNumber() : null);
        delivery.setDriver(in.driver);
        delivery.setAssistantStaff(in.assistantStaff);
        delivery.setScheduledDate(in.pickup ? (in.collectedAt != null ? in.collectedAt.toLocalDate() : null) : in.scheduledDate);
        delivery.setPlannedDeparture(in.pickup ? null : in.plannedDeparture);
        delivery.setPlannedArrival(in.pickup ? null : in.plannedArrival);
        delivery.setReturnTime(req.getReturnTime());
        delivery.setStatus(status);
        delivery.setTotalInvoicesCount(in.selectedInvoices.size());
        delivery.setTotalAmount(in.totalAmount);
        delivery.setStartOdometer(req.getStartOdometer());
        delivery.setEndOdometer(req.getEndOdometer());
        delivery.setGpsTrackingCode(req.getGpsTrackingCode());
        delivery.setNotes(req.getNotes());
        delivery.setSpecialInvoiceIds(in.specialInvoiceIds);
        delivery.setDraftInvoiceIds(in.draftInvoiceIds);
    }

    private Delivery persistDeliveryChanges(Delivery delivery, ResolvedDeliveryInput in, List<Invoice> previousInvoices) {
        Delivery saved = deliveryRepository.save(delivery);
        syncRejectedReturns(saved, in);

        Set<Long> selectedIds = in.selectedInvoices.stream().map(Invoice::getId).collect(java.util.stream.Collectors.toSet());
        for (Invoice prevInv : previousInvoices) {
            if (prevInv.getId() != null && (in.isDraft || !selectedIds.contains(prevInv.getId()))) {
                prevInv.setDelivery(null);
                prevInv.setDeliveryStatus("PENDING");
                prevInv.setDeliveryDate(null);
                invoiceRepository.save(prevInv);
            }
        }

        if (!in.isDraft) {
            for (Invoice inv : in.selectedInvoices) {
                com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer());
                inv.setDelivery(saved);
                inv.setDeliveryStatus(in.pickup ? "DELIVERED" : "SCHEDULED");
                if (in.pickup) inv.setDeliveryDate(in.collectedAt.toLocalDate());
                invoiceRepository.save(inv);
                if (in.pickup) {
                    customerPayments.settleReturnCreditAdvance(inv, saved.getDeliveryNumber(), in.collectedAt.toLocalDate());
                    customerPayments.applyAvailableAdvances(inv.getId());
                    if (customerAccounts != null) {
                        customerAccounts.releaseUnusedCarriedBalancesAfterDelivery(inv.getId());
                    }
                }
            }
            if (in.vehicle != null) {
                in.vehicle.updateDeliveryStatus("ON_DELIVERY", nowInBusinessZone());
                vehicleRepository.save(in.vehicle);
            }
        }

        saved.setInvoices(new ArrayList<>(in.selectedInvoices));
        if (in.pickup && !in.isDraft) {
            in.selectedInvoices.stream().map(i -> i.getCustomer().getId()).distinct().forEach(customerId -> {
                customerPayments.applyUnassignedAdvancesToUnassignedOutstandings(customerId);
                customerBalances.reconcile(customerId);
            });
        }
        return saved;
    }

    private void syncRejectedReturns(Delivery saved, ResolvedDeliveryInput in) {
        Set<Long> requested = new HashSet<>(in.rejectedReturnIds);
        List<com.nbh.erp.salesreturn.entity.SalesReturn> existingReturns = saved.getId() != null
                ? returnRepository.findByRejectedDeliveryIdOrderByIdAsc(saved.getId())
                : List.of();
        for (var prev : existingReturns) {
            if (!requested.contains(prev.getId())) {
                prev.setRejectedDelivery(null);
                returnRepository.save(prev);
                saved.getRejectedReturns().remove(prev);
            }
        }
        if (in.rejectedReturnIds.isEmpty()) return;

        var customers = in.selectedInvoices.stream().map(i -> i.getCustomer().getId()).collect(java.util.stream.Collectors.toSet());
        for (Long returnId : in.rejectedReturnIds) {
            var record = returnRepository.findByIdForUpdate(returnId).orElseThrow(() -> new BusinessException("Sales return not found"));
            boolean alreadyOnThis = record.getRejectedDelivery() != null && Objects.equals(record.getRejectedDelivery().getId(), saved.getId());
            if ("CANCELLED".equals(record.getStatus()) || !customers.contains(record.getCustomer().getId())
                    || record.getItems().stream().noneMatch(i -> "REJECTED".equals(i.getConditionType()))
                    || (!alreadyOnThis && record.getRejectedDelivery() != null && !"CANCELLED".equals(record.getRejectedDelivery().getStatus()))) {
                throw new BusinessException("Rejected return is unavailable or its customer has no invoice on this delivery. Refresh the rejected returns.");
            }
            record.setRejectedDelivery(saved);
            returnRepository.save(record);
            if (saved.getRejectedReturns().stream().noneMatch(r -> Objects.equals(r.getId(), record.getId()))) {
                saved.getRejectedReturns().add(record);
            }
        }
    }

    private static String formatIdCsv(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return null;
        return ids.stream().filter(Objects::nonNull).distinct().map(String::valueOf)
                .collect(java.util.stream.Collectors.joining(","));
    }

    private static List<Long> parseIdCsv(String csv) {
        if (csv == null || csv.isBlank()) return List.of();
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(Long::valueOf)
                .distinct()
                .toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto dispatchDelivery(Long id, UpdateDeliveryStatusRequest req) {
        Delivery delivery = deliveryRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        delivery.getInvoices().forEach(inv -> com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer()));

        if ("CANCELLED".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Cannot dispatch a cancelled delivery trip");
        }
        if ("DELIVERED".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Delivery trip has already been completed");
        }

        if(!"SCHEDULED".equals(delivery.getStatus()) && !"RESCHEDULED".equals(delivery.getStatus())) throw new BusinessException("Only scheduled or rescheduled trips can be dispatched");
        if(delivery.getRoute()==null || delivery.getRoute().isDeleted() || !Boolean.TRUE.equals(delivery.getRoute().getIsActive()) || !"ACTIVE".equals(delivery.getRoute().getStatus()))throw new BusinessException("Choose an active delivery route before dispatch");
        LocalDateTime now = nowInBusinessZone();
        Vehicle vehicle = delivery.getVehicle() == null ? null
                : vehicleRepository.findByIdForUpdate(delivery.getVehicle().getId()).orElse(null);
        if (vehicle == null || !Boolean.TRUE.equals(vehicle.getIsActive())
                || !Set.of("AVAILABLE", "ON_DELIVERY").contains(vehicle.effectiveStatus(now))) {
            throw new BusinessException("Assigned vehicle is not available for dispatch");
        }
        if (deliveryRepository.findActiveTripsForVehicleExcluding(vehicle.getId(), delivery.getId()).stream()
                .anyMatch(trip -> "IN_TRANSIT".equals(trip.getStatus()))) {
            throw new BusinessException("Assigned vehicle is still in transit on another delivery");
        }
        if(delivery.getDriver()==null || delivery.getAssistantStaff()==null || !Boolean.TRUE.equals(delivery.getDriver().getIsActive()) || delivery.getDriver().isDeleted() || !Boolean.TRUE.equals(delivery.getAssistantStaff().getIsActive()) || delivery.getAssistantStaff().isDeleted())throw new BusinessException("Driver and assistant must both be active before dispatch");
        if(delivery.getDriver().getId().equals(delivery.getAssistantStaff().getId()))throw new BusinessException("Primary driver and assistant staff must be two different staff members");
        LocalDateTime plannedStart = effectivePlannedStart(delivery);
        if (plannedStart != null && now.isBefore(plannedStart)) {
            throw new BusinessException("Delivery cannot be dispatched until planned departure (" + plannedStart.format(MESSAGE_DATE_TIME) + ") has passed");
        }
        LocalDateTime departTime = (req != null && req.getDepartureTime() != null)
                ? req.getDepartureTime()
                : now;

        if (req != null && req.getPlannedArrival() != null) {
            if (!req.getPlannedArrival().isAfter(departTime)) {
                throw new BusinessException("Planned arrival must be after actual departure");
            }
            delivery.setPlannedArrival(req.getPlannedArrival());
        }
        delivery.setDepartureTime(departTime);
        delivery.setStatus("IN_TRANSIT");

        if (req != null && req.getStartOdometer() != null) {
            delivery.setStartOdometer(req.getStartOdometer());
        }
        if (req != null && req.getNotes() != null) {
            delivery.setNotes(req.getNotes().isBlank() ? null : req.getNotes().trim());
        }

        if (delivery.getVehicle() != null && !delivery.getVehicle().isDeleted()) {
            delivery.getVehicle().updateDeliveryStatus("ON_DELIVERY", now);
            vehicleRepository.save(delivery.getVehicle());
        }

        for (Invoice inv : delivery.getInvoices()) {
            inv.setDeliveryStatus("OUT_FOR_DELIVERY");
            invoiceRepository.save(inv);
        }

        Delivery saved = deliveryRepository.save(delivery);


        auditLogService.log(
                "DELIVERY_DISPATCH",
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' dispatched on route at %s", saved.getDeliveryNumber(), departTime)
        );

        return enrichDelivery(saved, DeliveryDto.from(saved, true));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto completeDelivery(Long id, UpdateDeliveryStatusRequest req) {
        return completeDelivery(id, req, Set.of());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto completeDelivery(Long id, UpdateDeliveryStatusRequest req, Set<Long> notDelivered) {
        Delivery delivery = deliveryRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        delivery.getInvoices().forEach(inv -> com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer()));

        if ("CANCELLED".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Cannot complete a cancelled delivery trip");
        }

        if(!"IN_TRANSIT".equals(delivery.getStatus())) throw new BusinessException("Only in-transit trips can be completed");
        LocalDateTime retTime = (req != null && req.getReturnTime() != null)
                ? req.getReturnTime()
                : nowInBusinessZone();

        if (delivery.getDepartureTime() != null && retTime.isBefore(delivery.getDepartureTime())) {
            throw new BusinessException("Actual arrival must be at or after departure");
        }
        if(req!=null && req.getEndOdometer()!=null && delivery.getStartOdometer()!=null && req.getEndOdometer()<delivery.getStartOdometer()) throw new BusinessException("Odometer cannot decrease");
        delivery.setReturnTime(retTime);
        delivery.setStatus("DELIVERED");

        if (delivery.getDepartureTime() == null) {
            delivery.setDepartureTime(retTime.minusHours(2));
        }

        long minutes = Duration.between(delivery.getDepartureTime(), retTime).toMinutes();
        delivery.setTripDurationMinutes((int) Math.max(1, minutes));

        if (req != null && req.getEndOdometer() != null) {
            delivery.setEndOdometer(req.getEndOdometer());
        }
        if (req != null && req.getGpsLastLocation() != null) {
            delivery.setGpsLastLocation(req.getGpsLastLocation());
        }

        releaseVehicleIfUnassigned(delivery.getVehicle(), delivery.getId());

        var affectedCustomers = delivery.getInvoices().stream().map(i -> i.getCustomer().getId()).distinct().toList();
        for (Invoice inv : delivery.getInvoices().stream().sorted(java.util.Comparator.comparing(Invoice::getId)).toList()) {
            if (notDelivered.contains(inv.getId())) {
                inv.setDelivery(null);
                inv.setDeliveryStatus("PENDING");
                inv.setDeliveryDate(null);
            } else {
                inv.setDeliveryStatus("DELIVERED");
                inv.setDeliveryDate(retTime.toLocalDate());
            }
            invoiceRepository.save(inv);
        }
        if (!notDelivered.isEmpty()) {
            delivery.getInvoices().removeIf(invoice -> notDelivered.contains(invoice.getId()));
            delivery.setTotalInvoicesCount(delivery.getInvoices().size());
            delivery.setTotalAmount(delivery.getInvoices().stream().map(Invoice::getNetTotal).reduce(BigDecimal.ZERO, BigDecimal::add));
        }

        Delivery saved = deliveryRepository.save(delivery);

        affectedCustomers.forEach(customerBalances::reconcile);

        auditLogService.log(
                "DELIVERY_COMPLETE",
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' completed successfully (Trip duration: %d mins)",
                        saved.getDeliveryNumber(), saved.getTripDurationMinutes())
        );

        var result = DeliveryDto.from(saved, true);
        if (!notDelivered.isEmpty()) result.setNotDeliveredInvoiceNumbers(deliveryRepository.notDeliveredInvoiceNumbers(id));
        return result;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto rescheduleDelivery(Long id, RescheduleDeliveryRequest req) {
        Delivery delivery = deliveryRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        delivery.getInvoices().forEach(inv -> com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer()));

        if ("CANCELLED".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Cannot reschedule a cancelled delivery trip");
        }
        if ("DELIVERED".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Cannot reschedule an already completed delivery trip");
        }
        if ("IN_TRANSIT".equalsIgnoreCase(delivery.getStatus())) {
            throw new BusinessException("Cannot reschedule a trip that is already in transit");
        }

        LocalDate requestedScheduledDate = req == null ? null : (req.getNewScheduledDate() != null
                ? req.getNewScheduledDate()
                : (req.getNewPlannedDeparture() != null ? req.getNewPlannedDeparture().toLocalDate() : null));
        if (req == null || requestedScheduledDate == null) {
            throw new BusinessException("New scheduled date or planned departure is required");
        }
        if (req.getReason() == null || req.getReason().trim().isEmpty()) {
            throw new BusinessException("Reason for rescheduling is required");
        }

        LocalDateTime existingPlannedStart = effectivePlannedStart(delivery);
        LocalDateTime newPlannedDeparture = req.getNewPlannedDeparture() != null
                ? req.getNewPlannedDeparture()
                : (delivery.getPlannedDeparture() != null
                        ? requestedScheduledDate.atTime(delivery.getPlannedDeparture().toLocalTime())
                        : requestedScheduledDate.atStartOfDay());
        if (req.getNewPlannedDeparture() != null && newPlannedDeparture.isBefore(nowInBusinessZone().minusMinutes(1))) {
            throw new BusinessException("Planned departure cannot be in the past");
        }
        LocalDateTime newPlannedArrival = req.getNewPlannedArrival() != null
                ? req.getNewPlannedArrival()
                : (delivery.getPlannedArrival() != null && existingPlannedStart != null
                        ? newPlannedDeparture.plus(Duration.between(existingPlannedStart, delivery.getPlannedArrival()))
                        : null);
        if (newPlannedArrival != null && !newPlannedArrival.isAfter(newPlannedDeparture)) {
            throw new BusinessException("Planned arrival must be after planned departure");
        }
        if (delivery.getVehicle() != null) {
            Vehicle vehicle = vehicleRepository.findByIdForUpdate(delivery.getVehicle().getId())
                    .orElseThrow(() -> new BusinessException("Assigned vehicle is unavailable"));
            if ("IN_SERVICE".equals(vehicle.effectiveStatus(nowInBusinessZone()))
                    && (vehicle.getServiceEndsAt() == null || newPlannedDeparture.isBefore(vehicle.getServiceEndsAt()))) {
                throw new BusinessException("Assigned vehicle is still in service at the new departure time");
            }
            boolean vehicleConflict = deliveryRepository.findActiveTripsForVehicleExcluding(vehicle.getId(), delivery.getId())
                    .stream()
                    .anyMatch(trip -> windowsOverlap(effectivePlannedStart(trip), trip.getPlannedArrival(), newPlannedDeparture, newPlannedArrival));
            if (vehicleConflict) {
                throw new BusinessException("Vehicle is already assigned to an overlapping active trip");
            }
        }
        for (User member : Arrays.asList(delivery.getDriver(), delivery.getAssistantStaff())) {
            if (member == null || member.getId() == null) continue;
            boolean staffConflict = deliveryRepository.findActiveTripsForStaffExcluding(member.getId(), delivery.getId())
                    .stream()
                    .anyMatch(trip -> windowsOverlap(effectivePlannedStart(trip), trip.getPlannedArrival(), newPlannedDeparture, newPlannedArrival));
            if (staffConflict) {
                throw new BusinessException("Assigned staff is already on an overlapping active trip");
            }
        }

        delivery.setStatus("RESCHEDULED");
        delivery.setRescheduleReason(req.getReason().trim());
        delivery.setRescheduledDate(requestedScheduledDate);
        delivery.setRescheduledAt(nowInBusinessZone());
        delivery.setScheduledDate(requestedScheduledDate);
        delivery.setPlannedDeparture(newPlannedDeparture);
        delivery.setPlannedArrival(newPlannedArrival);

        for (Invoice inv : delivery.getInvoices()) {
            inv.setDeliveryStatus("RESCHEDULED");
            invoiceRepository.save(inv);
        }

        if (req.getNotes() != null && !req.getNotes().trim().isEmpty()) {
            delivery.setNotes(req.getNotes().trim());
        }

        if (delivery.getVehicle() != null && !delivery.getVehicle().isDeleted()) {
            delivery.getVehicle().updateDeliveryStatus("ON_DELIVERY", nowInBusinessZone());
            vehicleRepository.save(delivery.getVehicle());
        }

        Delivery saved = deliveryRepository.save(delivery);


        auditLogService.log(
                "DELIVERY_RESCHEDULE",
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' rescheduled to %s. Reason: %s",
                        saved.getDeliveryNumber(), requestedScheduledDate, req.getReason().trim())
        );

        return enrichDelivery(saved, DeliveryDto.from(saved, true));
    }

    private void releaseVehicleIfUnassigned(Vehicle assignment, Long deliveryId) {
        if (assignment == null) return;
        vehicleRepository.findByIdForUpdate(assignment.getId()).ifPresent(vehicle -> {
            if (vehicleRepository.activeDeliveryCountExcluding(vehicle.getId(), deliveryId) == 0) {
                vehicle.updateDeliveryStatus("AVAILABLE", nowInBusinessZone());
                vehicleRepository.save(vehicle);
            }
        });
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DeliveryDto cancelDelivery(Long id, UpdateDeliveryStatusRequest req) {
        Delivery delivery = deliveryRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Delivery", "id", id));
        delivery.getInvoices().forEach(inv -> com.nbh.erp.customer.repository.CustomerRepository.requireActive(inv.getCustomer()));

        String previousStatus = delivery.getStatus() == null ? "" : delivery.getStatus().trim().toUpperCase(Locale.ROOT);
        boolean isPickup = "PICKUP".equalsIgnoreCase(delivery.getDeliveryType());
        if ("DELIVERED".equals(previousStatus) && !isPickup) {
            throw new BusinessException("Cannot cancel an already completed delivery trip");
        }
        if ("CANCELLED".equals(previousStatus)) throw new BusinessException("Trip already cancelled");
        if ("IN_TRANSIT".equals(previousStatus) && deliveryRepository.hasRecordedCollections(id)) {
            throw new BusinessException("Remove the recorded trip payments before cancelling this delivery");
        }
        delivery.setStatus("CANCELLED");
        delivery.setCancellationDate(nowInBusinessZone());
        delivery.setCancellationReason(req != null && req.getCancellationReason() != null
                ? req.getCancellationReason()
                : "Cancelled by distribution controller");

        if (!"DRAFT".equals(previousStatus)) {
            releaseVehicleIfUnassigned(delivery.getVehicle(), delivery.getId());
        }

        List<Long> affectedCustomerIds = "DELIVERED".equals(previousStatus)
                ? delivery.getInvoices().stream().map(i -> i.getCustomer().getId()).distinct().toList()
                : List.of();

        List<Invoice> linkedInvoices = delivery.getInvoices() != null ? new ArrayList<>(delivery.getInvoices()) : List.of();
        if (!linkedInvoices.isEmpty()) {
            delivery.setDraftInvoiceIds(formatIdCsv(linkedInvoices.stream().map(Invoice::getId).toList()));
        }

        // Release invoices back to PENDING so they can be rescheduled or re-collected
        for (Invoice inv : linkedInvoices) {
            inv.setDelivery(null);
            inv.setDeliveryStatus("PENDING");
            inv.setDeliveryDate(null);
            invoiceRepository.save(inv);
        }

        Delivery saved = deliveryRepository.save(delivery);
        if (saved == null) saved = delivery;
        if (!linkedInvoices.isEmpty()) {
            saved.setInvoices(linkedInvoices);
        }
        affectedCustomerIds.forEach(customerBalances::reconcile);


        auditLogService.log(
                "DELIVERY_CANCEL",
                "Delivery",
                saved.getDeliveryNumber(),
                String.format("Delivery trip '%s' cancelled. Reason: %s", saved.getDeliveryNumber(), saved.getCancellationReason())
        );

        return enrichDelivery(saved, DeliveryDto.from(saved, true));
    }

    @Transactional(readOnly = true)
    public DeliverySummaryDto getSummaryMetrics() {
        long total = deliveryRepository.count();
        long scheduled = deliveryRepository.countByStatus("SCHEDULED");
        long inTransit = deliveryRepository.countByStatus("IN_TRANSIT");
        long delivered = deliveryRepository.countByStatus("DELIVERED");
        long cancelled = deliveryRepository.countByStatus("CANCELLED");
        long rescheduled = deliveryRepository.countByStatus("RESCHEDULED");
        long today = deliveryRepository.countByScheduledDate(LocalDate.now());

        long pendingInvoices = invoiceRepository.findAll().stream()
                .filter(inv -> com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(inv.getStatus()) &&
                        (inv.getDelivery() == null || "PENDING".equalsIgnoreCase(inv.getDeliveryStatus())))
                .count();

        BigDecimal deliveredAmount = deliveryRepository.findByStatus("DELIVERED").stream()
                .map(Delivery::getTotalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return DeliverySummaryDto.builder()
                .totalDeliveries(total)
                .scheduledCount(scheduled)
                .inTransitCount(inTransit)
                .deliveredCount(delivered)
                .cancelledCount(cancelled)
                .rescheduledCount(rescheduled)
                .todayDeliveriesCount(today)
                .pendingInvoicesForDeliveryCount(pendingInvoices)
                .totalDeliveredAmount(deliveredAmount)
                .build();
    }

    private DeliveryDto enrichDelivery(Delivery d, DeliveryDto dto) {
        if (d == null || dto == null) return dto;
        Map<Long, Invoice> byId = new HashMap<>();
        if (d.getInvoices() != null) {
            for (Invoice inv : d.getInvoices()) {
                if (inv != null && inv.getId() != null) byId.put(inv.getId(), inv);
            }
        }
        boolean isDraftStatus = "DRAFT".equalsIgnoreCase(d.getStatus());
        boolean isCancelledStatus = "CANCELLED".equalsIgnoreCase(d.getStatus());
        if ((isDraftStatus || isCancelledStatus)
                && (dto.getInvoices() == null || dto.getInvoices().isEmpty())
                && d.getDraftInvoiceIds() != null && !d.getDraftInvoiceIds().isBlank()) {
            List<Long> snapshotIds = parseIdCsv(d.getDraftInvoiceIds());
            if (!snapshotIds.isEmpty()) {
                List<Invoice> snapshotInvoices = invoiceRepository.findAllById(snapshotIds).stream()
                        .filter(inv -> inv.getCustomer() != null && Boolean.TRUE.equals(inv.getCustomer().getIsActive()))
                        .filter(inv -> !isDraftStatus || (com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(inv.getStatus())
                                && (inv.getDelivery() == null || "PENDING".equalsIgnoreCase(inv.getDeliveryStatus()))))
                        .sorted(Comparator.comparing(Invoice::getId))
                        .toList();
                dto.setInvoiceIds(snapshotInvoices.stream().map(Invoice::getId).toList());
                dto.setInvoiceNumbers(snapshotInvoices.stream().map(Invoice::getInvoiceNumber).toList());
                dto.setInvoices(snapshotInvoices.stream().map(InvoiceDto::from).toList());
                dto.setTotalInvoicesCount(snapshotInvoices.size());
                dto.setTotalAmount(snapshotInvoices.stream()
                        .map(Invoice::getNetTotal)
                        .filter(Objects::nonNull)
                        .reduce(BigDecimal.ZERO, BigDecimal::add));
                snapshotInvoices.forEach(inv -> byId.put(inv.getId(), inv));
            }
        }
        if (dto.getInvoices() == null || dto.getInvoices().isEmpty()) return dto;
        for (InvoiceDto invDto : dto.getInvoices()) {
            if (customerAccounts != null) {
                customerAccounts.enrich(invDto);
            }
            Invoice entity = byId.get(invDto.getId());
            if (entity == null) continue;
            var sources = invoiceRepository.findByMergedInvoiceId(entity.getId()).stream()
                    .filter(b -> "MERGED".equals(b.getStatus()))
                    .toList();
            if (!sources.isEmpty()) {
                var sections = com.nbh.erp.sales.dto.InvoiceWarehouseSection.from(sources);
                invDto.setWarehouseSections(sections);
                invDto.setSourceHeldNumbers(sources.stream().map(Invoice::getHeldNumber).toList());
                invDto.setSourceHeldBills(sources.stream().map(b -> new InvoiceDto.HeldBillSource(
                        b.getId(), b.getHeldNumber(),
                        "VOIDED".equals(entity.getStatus()) ? "INVOICE_CANCELLED" : "INVOICE_CREATED",
                        b.getNetTotal(), b.getRecordVersion())).toList());
                BigDecimal entityDiscount = entity.getDiscountAmount() == null ? BigDecimal.ZERO : entity.getDiscountAmount();
                BigDecimal sourceDiscount = sources.stream()
                        .map(b -> b.getDiscountAmount() == null ? BigDecimal.ZERO : b.getDiscountAmount())
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                invDto.setOverallDiscountAmount(entityDiscount.subtract(sourceDiscount));
                if (invDto.getWarehousePacking() == null || invDto.getWarehousePacking().isEmpty()) {
                    Map<Long, List<com.nbh.erp.sales.dto.InvoicePacking>> grouped = new LinkedHashMap<>();
                    for (var sec : sections) {
                        if (sec.warehouseId() != null && sec.packing() != null) {
                            grouped.computeIfAbsent(sec.warehouseId(), k -> new ArrayList<>()).add(sec.packing());
                        }
                    }
                    if (!grouped.isEmpty()) {
                        Map<Long, com.nbh.erp.sales.dto.InvoicePacking> combined = new LinkedHashMap<>();
                        grouped.forEach((whId, list) -> combined.put(whId, com.nbh.erp.sales.dto.InvoicePacking.sum(list)));
                        invDto.setWarehousePacking(combined);
                    }
                }
            }
        }
        return dto;
    }
}
