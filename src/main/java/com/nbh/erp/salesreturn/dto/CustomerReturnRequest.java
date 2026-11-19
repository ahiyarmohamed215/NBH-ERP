package com.nbh.erp.salesreturn.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record CustomerReturnRequest(@NotNull Long customerId, @NotNull LocalDate returnDate,
        @NotBlank @Size(max=2000) String reason, @NotEmpty @Size(max=100) List<@Valid ProductReturn> items, @NotNull List<@Valid ExpectedAllocation> expectedAllocations) {
    public record ExpectedAllocation(@NotNull Long invoiceItemId,@NotNull @Positive BigDecimal quantity) {}
    public record ProductReturn(@NotNull Long productId, @NotNull @Positive @Digits(integer=12,fraction=3) BigDecimal quantity,
                                @NotNull @Pattern(regexp="RESTOCKABLE|DAMAGED|REJECTED") String conditionType, @Size(max=200) String reason) {
        public ProductReturn(Long productId,BigDecimal quantity,String conditionType){this(productId,quantity,conditionType,null);}
    }
}
