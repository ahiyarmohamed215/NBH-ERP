package com.nbh.erp.warehouse.dto;

import com.nbh.erp.warehouse.entity.Warehouse;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WarehouseDto {
    private Long id;
    private String code;
    private String name;
    private String address;
    private String remarks;
    private String phone;
    private String contactNumber;
    private String contactPerson;
    private Boolean isActive;
    private String status;
    private String statusReason;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Boolean getActive() {
        return isActive;
    }

    public static WarehouseDto from(Warehouse w) {
        return WarehouseDto.builder()
                .id(w.getId())
                .code(w.getCode())
                .name(w.getName())
                .address(w.getAddress())
                .remarks(w.getRemarks())
                .phone(w.getPhone())
                .contactNumber(w.getPhone())
                .contactPerson(w.getContactPerson())
                .isActive(w.getIsActive())
                .status(w.getStatus())
                .statusReason(w.getStatusReason())
                .createdAt(w.getCreatedAt())
                .updatedAt(w.getUpdatedAt())
                .build();
    }
}

