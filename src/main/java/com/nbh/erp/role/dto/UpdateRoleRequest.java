package com.nbh.erp.role.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateRoleRequest {

    private String name;

    private String roleCode;

    private String description;

    private String status;

    private List<String> permissions;

    private List<Long> employeeIds;
}
