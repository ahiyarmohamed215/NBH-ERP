package com.nbh.erp.delivery.dto;

import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.sales.dto.InvoiceDto;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DeliveryDto {
    private Long id;
    private Long recordVersion;
    private String deliveryNumber;
    private String deliveryType;
    private String pickupName;
    private String pickupNic;
    private LocalDateTime pickupCollectedAt;

    private Long warehouseId;
    private String warehouseCode;
    private String warehouseName;

    private Long routeId;
    private String routeCode;
    private String routeName;

    private Long vehicleId;
    private String vehicleNumber;
    private String vehicleModel;

    // Assigned Staff 1: Driver
    private Long driverId;
    private String driverName;
    private String driverPhone;

    // Assigned Staff 2: Delivery Assistant / Helper
    private Long assistantStaffId;
    private String assistantStaffName;
    private String assistantStaffPhone;

    private LocalDate scheduledDate;
    private LocalDateTime plannedDeparture;
    private LocalDateTime plannedArrival;
    private LocalDateTime departureTime;
    private LocalDateTime returnTime;
    private LocalDateTime reportedArrivalTime;
    private String arrivalRemarks;
    private Integer tripDurationMinutes;

    private String status;
    private Integer totalInvoicesCount;
    private BigDecimal totalAmount;

    private Double startOdometer;
    private Double endOdometer;
    private String gpsTrackingCode;
    private String gpsLastLocation;

    private String notes;
    private String cancellationReason;
    private LocalDateTime cancellationDate;
    private String rescheduleReason;
    private LocalDate rescheduledDate;
    private LocalDateTime rescheduledAt;

    private List<RejectedReturnDto> rejectedReturns;
    private List<Long> invoiceIds;
    private List<Long> specialInvoiceIds;
    private List<String> invoiceNumbers;
    private List<String> notDeliveredInvoiceNumbers;
    private List<InvoicePaymentTerms> invoicePaymentTerms;
    private List<InvoiceDto> invoices;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public record InvoicePaymentTerms(String invoiceNumber, String method, BigDecimal amount) {}

    public static DeliveryDto from(Delivery d) {
        return from(d, false);
    }

    public static DeliveryDto from(Delivery d, boolean includeInvoices) {
        List<Long> invIds = d.getInvoices() != null
                ? d.getInvoices().stream().filter(i -> Boolean.TRUE.equals(i.getCustomer().getIsActive())).map(com.nbh.erp.sales.entity.Invoice::getId).toList()
                : List.of();

        List<String> invNums = d.getInvoices() != null
                ? d.getInvoices().stream().filter(i -> Boolean.TRUE.equals(i.getCustomer().getIsActive())).map(com.nbh.erp.sales.entity.Invoice::getInvoiceNumber).toList()
                : List.of();

        List<InvoiceDto> invDtos = (includeInvoices && d.getInvoices() != null)
                ? d.getInvoices().stream().filter(i -> Boolean.TRUE.equals(i.getCustomer().getIsActive())).map(InvoiceDto::from).toList()
                : List.of();

        List<Long> specInvIds = List.of();
        if (d.getSpecialInvoiceIds() != null && !d.getSpecialInvoiceIds().isBlank()) {
            specInvIds = java.util.Arrays.stream(d.getSpecialInvoiceIds().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .map(Long::valueOf)
                    .toList();
        }

        String driverName = d.getDriver() != null
                ? (d.getDriver().getFullName() != null ? d.getDriver().getFullName() : d.getDriver().getUsername()) : null;
        String driverPhone = d.getDriver() != null ? d.getDriver().getPhone() : null;

        String assistantName = d.getAssistantStaff() != null
                ? (d.getAssistantStaff().getFullName() != null ? d.getAssistantStaff().getFullName() : d.getAssistantStaff().getUsername()) : null;
        String assistantPhone = d.getAssistantStaff() != null ? d.getAssistantStaff().getPhone() : null;

        return DeliveryDto.builder()
                .id(d.getId())
                .recordVersion(d.getRecordVersion())
                .rejectedReturns(d.getRejectedReturns().stream().filter(r -> !"CANCELLED".equals(r.getStatus())).map(RejectedReturnDto::from).toList())
                .deliveryNumber(d.getDeliveryNumber())
                .deliveryType(d.getDeliveryType())
                .pickupName(d.getPickupName())
                .pickupNic(d.getPickupNic())
                .pickupCollectedAt(d.getPickupCollectedAt())
                .warehouseId(d.getWarehouse() != null ? d.getWarehouse().getId() : null)
                .warehouseCode(d.getWarehouse() != null ? d.getWarehouse().getCode() : null)
                .warehouseName(d.getWarehouse() != null ? d.getWarehouse().getName() : null)
                .routeId(d.getRoute() != null ? d.getRoute().getId() : null)
                .routeCode(d.getRoute() != null ? d.getRoute().getRouteCode() : null)
                .routeName(d.getRoute() != null ? d.getRoute().getRouteName() : null)
                .vehicleId(d.getVehicle() != null ? d.getVehicle().getId() : null)
                .vehicleNumber(d.getVehicle() != null ? d.getVehicle().getVehicleNumber() : d.getVehicleNumber())
                .vehicleModel(d.getVehicle() != null ? d.getVehicle().getModel() : null)
                .driverId(d.getDriver() != null ? d.getDriver().getId() : null)
                .driverName(driverName)
                .driverPhone(driverPhone)
                .assistantStaffId(d.getAssistantStaff() != null ? d.getAssistantStaff().getId() : null)
                .assistantStaffName(assistantName)
                .assistantStaffPhone(assistantPhone)
                .scheduledDate(d.getScheduledDate())
                .plannedDeparture(d.getPlannedDeparture())
                .plannedArrival(d.getPlannedArrival())
                .departureTime(d.getDepartureTime())
                .returnTime(d.getReturnTime())
                .reportedArrivalTime(d.getReportedArrivalTime())
                .arrivalRemarks(d.getArrivalRemarks())
                .tripDurationMinutes(d.getTripDurationMinutes())
                .status(d.getStatus())
                .totalInvoicesCount(d.getTotalInvoicesCount() != null ? d.getTotalInvoicesCount() : invIds.size())
                .totalAmount(d.getTotalAmount())
                .startOdometer(d.getStartOdometer())
                .endOdometer(d.getEndOdometer())
                .gpsTrackingCode(d.getGpsTrackingCode())
                .gpsLastLocation(d.getGpsLastLocation())
                .notes(d.getNotes())
                .cancellationReason(d.getCancellationReason())
                .cancellationDate(d.getCancellationDate())
                .rescheduleReason(d.getRescheduleReason())
                .rescheduledDate(d.getRescheduledDate())
                .rescheduledAt(d.getRescheduledAt())
                .invoiceIds(invIds)
                .specialInvoiceIds(specInvIds)
                .invoiceNumbers(invNums)
                .invoices(invDtos)
                .createdAt(d.getCreatedAt())
                .updatedAt(d.getUpdatedAt())
                .build();
    }
}
