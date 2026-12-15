package com.nbh.erp.pdf.controller;

import com.nbh.erp.pdf.service.PdfGenerationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/pdf")
@RequiredArgsConstructor
@Tag(name = "PDF Generation", description = "Printable and downloadable PDF documents generation APIs")
public class PdfController {

    private final PdfGenerationService pdfService;
    private final com.nbh.erp.sales.service.InvoiceService invoiceService;
    private final com.nbh.erp.customer.service.CustomerService customerService;
    private final com.nbh.erp.user.repository.UserRepository userRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nbh.erp.quotation.service.QuotationService quotationService;

    @GetMapping("/invoices/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('SALES')")
    @Operation(summary = "Generate and stream or download PDF for sales invoice")
    public ResponseEntity<byte[]> getInvoicePdf(
            @PathVariable String id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        var bill = invoiceService.findEntityByIdOrPublicId(id);
        invoiceService.enforceAccess(bill);
        byte[] pdf = pdfService.generateInvoicePdf(bill.getId());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        boolean warehouseReview = bill.getInvoiceNumber() == null || java.util.Set.of(
                "YET_TO_PRINT", "HELD", "SENT_TO_WAREHOUSE", "STOCK_ADJUSTED", "POS_ONHOLD")
                .contains(java.util.Objects.toString(bill.getStatus(), "").toUpperCase(java.util.Locale.ROOT));
        String filename = warehouseReview
                ? "Onhold Bill WH Review Copy-" + java.time.LocalDate.now(java.time.ZoneId.of("Asia/Colombo")) + "-" + bill.getHeldNumber() + ".pdf"
                : "invoice-" + id + ".pdf";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"" + filename + "\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/quotations/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('QUOTATION')")
    @Operation(summary = "Generate and stream or download PDF for customer quotation")
    public ResponseEntity<byte[]> getQuotationPdf(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "true") boolean download
    ) {
        var quotation = quotationService.getQuotationById(id);
        byte[] pdf = pdfService.generateQuotationPdf(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        String safeNumber = java.util.Objects.toString(quotation.getQuotationNumber(), "QT-" + id)
                .replaceAll("[^A-Za-z0-9._-]", "_");
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"Quotation-" + safeNumber + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/grns/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('GRN')")
    @Operation(summary = "Generate and stream or download PDF for GRN intake")
    public ResponseEntity<byte[]> getGrnPdf(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        byte[] pdf = pdfService.generateGrnPdf(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"grn-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/gtns/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('GTN')")
    @Operation(summary = "Generate and stream or download PDF for GTN transfer")
    public ResponseEntity<byte[]> getGtnPdf(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        byte[] pdf = pdfService.generateGtnPdf(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"gtn-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/customers/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Generate and stream or download PDF for customer profile & statement")
    public ResponseEntity<byte[]> getCustomerPdf(
            @PathVariable String id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        var customer = customerService.findEntityByIdOrPublicId(id);
        com.nbh.erp.customer.repository.CustomerRepository.requireActive(customer);
        byte[] pdf = pdfService.generateCustomerPdf(customer.getId());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"customer-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/customers")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Generate and stream or download PDF for full customer directory")
    public ResponseEntity<byte[]> getCustomerListPdf(
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        byte[] pdf = pdfService.generateCustomerListPdf();

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"customers-directory.pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/customer-groups/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Generate and stream or download PDF for customer group roster")
    public ResponseEntity<byte[]> getCustomerGroupPdf(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        byte[] pdf = pdfService.generateCustomerGroupPdf(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"customer-group-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/customers/{id}/history")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Generate and stream or download PDF for customer ledger history")
    public ResponseEntity<byte[]> getCustomerHistoryPdf(
            @PathVariable String id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        var customer = customerService.findEntityByIdOrPublicId(id);
        com.nbh.erp.customer.repository.CustomerRepository.requireActive(customer);
        byte[] pdf = pdfService.generateCustomerHistoryPdf(customer.getId());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"customer-ledger-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/employees")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Generate and stream or download PDF for employee directory")
    public ResponseEntity<byte[]> getEmployeeListPdf(
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        byte[] pdf = pdfService.generateEmployeeListPdf();

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"employees-directory.pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    @GetMapping("/employees/{id}")
    @PreAuthorize("isAuthenticated()")
    @Operation(summary = "Generate and stream or download PDF for employee profile card")
    public ResponseEntity<byte[]> getEmployeePdf(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "false") boolean download
    ) {
        var emp = userRepository.findById(id)
                .orElseThrow(() -> new com.nbh.erp.common.exception.ResourceNotFoundException("User", "id", id));

        boolean isSelf = com.nbh.erp.security.SecurityUtils.getCurrentUserId()
                .map(uid -> uid.equals(id)).orElse(false);
        boolean canManageUsers = com.nbh.erp.security.SecurityUtils.isAdministrator()
                || com.nbh.erp.security.SecurityUtils.hasAuthority("USER_MANAGE")
                || com.nbh.erp.security.SecurityUtils.hasRole("ROLE_MANAGER")
                || com.nbh.erp.security.SecurityUtils.hasRole("ROLE_DIRECTOR");

        if (!isSelf && !canManageUsers) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Access Denied: You are not authorized to download this employee card."
            );
        }

        if (com.nbh.erp.security.SecurityUtils.isSuperAdmin(emp) && !com.nbh.erp.security.SecurityUtils.isSuperAdmin()) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Access Denied: Only a Super Administrator can download Super Administrator profile cards."
            );
        }

        byte[] pdf = pdfService.generateEmployeePdf(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String disposition = download ? "attachment" : "inline";
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"employee-" + id + ".pdf\"");

        return ResponseEntity.ok().headers(headers).body(pdf);
    }
}
