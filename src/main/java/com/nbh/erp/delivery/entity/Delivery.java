package com.nbh.erp.delivery.entity;

import com.nbh.erp.common.entity.BaseEntity;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.warehouse.entity.Warehouse;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "deliveries", indexes = {
        @Index(name = "idx_del_number", columnList = "delivery_number"),
        @Index(name = "idx_del_status", columnList = "status"),
        @Index(name = "idx_del_date", columnList = "scheduled_date")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Delivery extends BaseEntity {
    @OneToMany(mappedBy="rejectedDelivery")
    @Builder.Default
    private java.util.List<com.nbh.erp.salesreturn.entity.SalesReturn> rejectedReturns = new java.util.ArrayList<>();

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "delivery_number", nullable = false, unique = true, length = 50)
    private String deliveryNumber; // e.g. DEL-20261001-001

    @Column(name = "delivery_type", nullable = false, length = 20)
    @Builder.Default
    private String deliveryType = "DELIVERY";

    @Column(name = "pickup_name", length = 100)
    private String pickupName;

    @Column(name = "pickup_nic", length = 12)
    private String pickupNic;

    @Column(name = "pickup_collected_at")
    private LocalDateTime pickupCollectedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "warehouse_id")
    private Warehouse warehouse;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "route_id")
    private DeliveryRoute route;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_id")
    private Vehicle vehicle;

    @Column(name = "vehicle_number", length = 50)
    private String vehicleNumber;

    // Two Assigned Staff Members
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "driver_id")
    private User driver; // Staff 1: Driver / Lead Dispatcher

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assistant_staff_id")
    private User assistantStaff; // Staff 2: Delivery Assistant / Helper

    // Journey Timings
    @Column(name = "scheduled_date")
    private LocalDate scheduledDate;

    @Column(name = "planned_departure")
    private LocalDateTime plannedDeparture;

    @Column(name = "planned_arrival")
    private LocalDateTime plannedArrival;

    @Column(name = "departure_time")
    private LocalDateTime departureTime; // Actual departure time (set on dispatch)

    @Column(name = "return_time")
    private LocalDateTime returnTime; // Actual return time (set on completion)

    @Column(name = "reported_arrival_time")
    private LocalDateTime reportedArrivalTime;

    @Column(name = "arrival_remarks", length = 1000)
    private String arrivalRemarks;

    @Column(name = "trip_duration_minutes")
    private Integer tripDurationMinutes; // Computed duration in minutes

    // Lifecycle: SCHEDULED, IN_TRANSIT, DELIVERED, CANCELLED
    @Column(nullable = false, length = 30)
    @Builder.Default
    private String status = "SCHEDULED";

    @Column(name = "total_invoices_count")
    @Builder.Default
    private Integer totalInvoicesCount = 0;

    @Column(name = "total_amount", precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal totalAmount = BigDecimal.ZERO;

    @Column(name = "start_odometer")
    private Double startOdometer;

    @Column(name = "end_odometer")
    private Double endOdometer;

    @Column(name = "gps_tracking_code", length = 100)
    private String gpsTrackingCode;

    @Column(name = "gps_last_location", length = 255)
    private String gpsLastLocation;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "cancellation_reason", columnDefinition = "TEXT")
    private String cancellationReason;

    @Column(name = "cancellation_date")
    private LocalDateTime cancellationDate;

    @Column(name = "reschedule_reason", columnDefinition = "TEXT")
    private String rescheduleReason;

    @Column(name = "rescheduled_date")
    private LocalDate rescheduledDate;

    @Column(name = "rescheduled_at")
    private LocalDateTime rescheduledAt;

    @Column(name = "special_invoice_ids", columnDefinition = "TEXT")
    private String specialInvoiceIds;

    @Column(name = "draft_invoice_ids", columnDefinition = "TEXT")
    private String draftInvoiceIds;

    @OneToMany(mappedBy = "delivery")
    @Builder.Default
    private List<Invoice> invoices = new ArrayList<>();
}
