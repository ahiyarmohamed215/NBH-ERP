package com.nbh.erp.quotation.dto;

import jakarta.validation.constraints.*;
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
public class CreateQuotationFromHeldRequest {

    @NotNull(message = "Select an existing customer")
    private Long customerId;

    @NotEmpty(message = "Select at least one warehouse-reviewed onhold bill")
    @Size(max = 100, message = "Select at most 100 warehouse-reviewed onhold bills")
    private List<@NotNull Long> heldBillIds;

    private LocalDate quotationDate;

    private LocalDateTime validUntil;

    @DecimalMin(value = "0.00", message = "Overall discount must be between 0% and 20%")
    @DecimalMax(value = "20.00", message = "Overall discount must be between 0% and 20%")
    @Digits(integer = 2, fraction = 2, message = "Overall discount supports up to two decimal places")
    private BigDecimal discountPercent;

    @Size(max = 2000, message = "Remarks must be 2000 characters or fewer")
    private String notes;

    @Size(max = 2000, message = "Terms must be 2000 characters or fewer")
    private String terms;

    @Pattern(regexp = "^(?i)(DRAFT|CREATED)?$", message = "Status must be DRAFT or CREATED")
    private String status;

    public void setValidUntil(Object val) {
        if (val == null) {
            this.validUntil = null;
        } else if (val instanceof LocalDateTime ldt) {
            this.validUntil = ldt;
        } else if (val instanceof LocalDate ld) {
            this.validUntil = ld.atTime(23, 59, 59);
        } else {
            String text = val.toString().trim();
            if (text.isBlank() || "null".equalsIgnoreCase(text)) {
                this.validUntil = null;
            } else if (text.length() == 10) {
                this.validUntil = LocalDate.parse(text).atTime(23, 59, 59);
            } else {
                this.validUntil = LocalDateTime.parse(text);
            }
        }
    }
}
