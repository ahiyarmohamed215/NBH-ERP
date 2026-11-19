package com.nbh.erp.role.dto;

import com.nbh.erp.role.entity.Role;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RoleDto {
    private Long id;
    private String name;
    private String roleCode;
    private String description;
    private String status;
    private String statusReason;
    private Boolean isActive;
    private Integer employeeCount;
    private List<Long> employeeIds;
    private List<String> permissions;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static RoleDto from(Role role) {
        return from(role, null);
    }

    public static RoleDto from(Role role, List<Long> employeeIds) {
        String status = role.getStatus() != null ? role.getStatus() : "ACTIVE";
        boolean active = !"INACTIVE".equalsIgnoreCase(status);
        List<Long> empIds = employeeIds != null ? employeeIds : List.of();
        return RoleDto.builder()
                .id(role.getId())
                .name(role.getName())
                .roleCode(role.getRoleCode())
                .description(role.getDescription())
                .status(status)
                .statusReason(role.getStatusReason())
                .isActive(active)
                .employeeCount(empIds.size())
                .employeeIds(empIds)
                .permissions(role.getPermissions() != null
                        ? role.getPermissions().stream().map(p -> p.getName()).collect(Collectors.toList())
                        : List.of())
                .createdAt(role.getCreatedAt())
                .updatedAt(role.getUpdatedAt())
                .build();
    }
}
