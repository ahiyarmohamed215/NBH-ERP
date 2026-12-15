package com.nbh.erp.quotation.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.nbh.erp.common.util.FlexibleDateTimeDeserializer;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateQuotationRequest {

    private Long customerId;
    private String customerName;
    private String customerPhone;
    private String customerEmail;
    private String customerAddress;

    private LocalDate quotationDate;

    private LocalDateTime validUntil;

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
            } else if (text.length() == 16) {
                this.validUntil = LocalDateTime.parse(text);
            } else {
                this.validUntil = LocalDateTime.parse(text);
            }
        }
    }

    public static class CreateQuotationRequestBuilder {
        public CreateQuotationRequestBuilder validUntil(LocalDate date) {
            this.validUntil = date != null ? date.atTime(23, 59, 59) : null;
            return this;
        }

        public CreateQuotationRequestBuilder validUntil(LocalDateTime dateTime) {
            this.validUntil = dateTime;
            return this;
        }
    }

    private BigDecimal discountAmount;
    private BigDecimal taxAmount;
    private BigDecimal totalAmount;

    private String status;
    private String notes;
    private String terms;

    @Builder.Default
    private List<CreateQuotationItemRequest> items = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateQuotationItemRequest {
        private Long productId;
        private String productSku;
        private String productName;
        private BigDecimal quantity;
        private BigDecimal unitPrice;
        private BigDecimal discountRate;
        private BigDecimal discountAmount;
        private BigDecimal totalPrice;

        public static class CreateQuotationItemRequestBuilder {
            public CreateQuotationItemRequestBuilder quantity(Integer value) {
                this.quantity = value != null ? BigDecimal.valueOf(value) : null;
                return this;
            }

            public CreateQuotationItemRequestBuilder quantity(BigDecimal value) {
                this.quantity = value;
                return this;
            }
        }
    }
}
