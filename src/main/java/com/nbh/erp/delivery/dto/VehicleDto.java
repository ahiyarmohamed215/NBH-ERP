package com.nbh.erp.delivery.dto;

import com.nbh.erp.delivery.entity.Vehicle;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VehicleDto {
    private Long id;
    private String vehicleNumber;
    private String model;
    private String vehicleType;
    private Double capacityKg;
    private Long assignedStaffId;
    private String assignedStaffName;
    private String assignedStaffEmployeeCode;
    private String status;
    private Boolean deliveryAssigned;
    private Boolean deliveryInTransit;
    private String statusReason;
    private LocalDateTime serviceEndsAt;
    private Boolean isActive;
    private String notes;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static VehicleDto from(Vehicle v) {
        return VehicleDto.builder()
                .id(v.getId())
                .vehicleNumber(v.getVehicleNumber())
                .model(v.getModel())
                .vehicleType(v.getVehicleType())
                .capacityKg(v.getCapacityKg())
                .assignedStaffId(v.getAssignedStaff() != null ? v.getAssignedStaff().getId() : null)
                .assignedStaffName(v.getAssignedStaff() != null ? v.getAssignedStaff().getFullName() : null)
                .assignedStaffEmployeeCode(v.getAssignedStaff() != null ? v.getAssignedStaff().getEmployeeCode() : null)
                .status(v.getStatus())
                .statusReason(v.getStatusReason())
                .serviceEndsAt(v.getServiceEndsAt())
                .isActive(v.getIsActive())
                .notes(v.getNotes())
                .createdAt(v.getCreatedAt())
                .updatedAt(v.getUpdatedAt())
                .build();
    }
}
