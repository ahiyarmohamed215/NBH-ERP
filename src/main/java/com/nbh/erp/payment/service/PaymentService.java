package com.nbh.erp.payment.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.payment.dto.CreatePaymentRequest;
import com.nbh.erp.payment.dto.PaymentDto;
import com.nbh.erp.payment.entity.Payment;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.sequence.service.DocumentSequenceService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {
    private final com.nbh.erp.common.service.IdempotencyService idempotency;

    private final PaymentRepository paymentRepository;
    private final InvoiceRepository invoiceRepository;
    private final CustomerRepository customerRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditLogService auditLogService;
    private final com.nbh.erp.customer.service.CustomerBalanceService customerBalances;
    private final com.nbh.erp.payment.repository.PaymentAllocationRepository allocations;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nbh.erp.salesreturn.repository.CreditAllocationRepository creditAllocations;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nbh.erp.salesreturn.repository.CreditNoteRepository creditNotes;

    private PaymentDto toDto(Payment payment) {
        var dto=PaymentDto.from(payment);
        if("ADVANCE".equals(payment.getPaymentType())) {
            var used=allocations.findByPaymentIdAndReversedFalse(payment.getId()).stream().map(com.nbh.erp.payment.entity.PaymentAllocation::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
            dto.setAllocatedAmount(used);dto.setAvailableAmount("COMPLETED".equals(payment.getStatus())?payment.getAmount().subtract(used).max(BigDecimal.ZERO):BigDecimal.ZERO);
            // Advances made before V71 did not persist their source. The split receipt was
            // written immediately before the advance; expose that verified pair without guessing.
            if(payment.getSourceInvoice()==null && payment.getId()!=null && payment.getId()>1
                    && payment.getNotes()!=null && payment.getNotes().contains("Excess collection retained as customer advance")) {
                paymentRepository.findById(payment.getId()-1).filter(source -> source.getInvoice()!=null
                        && "INVOICE_PAYMENT".equals(source.getPaymentType())
                        && source.getCustomer().getId().equals(payment.getCustomer().getId())
                        && source.getPaymentDate().equals(payment.getPaymentDate())
                        && source.getPaymentMethod().equals(payment.getPaymentMethod())).ifPresent(source -> {
                    dto.setSourceInvoiceId(source.getInvoice().getId());
                    dto.setSourceInvoiceNumber(source.getInvoice().getInvoiceNumber());
                    dto.setSourceInvoiceDate(source.getInvoice().getInvoiceDate());
                    dto.setSourceInvoiceAmount(source.getInvoice().getNetTotal());
                    dto.setSourcePaymentNumber(source.getPaymentNumber());
                    dto.setCollectedAmount(source.getAmount().add(payment.getAmount()));
                });
            }
            if (payment.getCarriedToInvoiceId() != null) {
                invoiceRepository.findById(payment.getCarriedToInvoiceId())
                        .ifPresent(inv -> dto.setCarriedToInvoiceNumber(inv.getInvoiceNumber()));
            }
        }
        return dto;
    }

    @Transactional(readOnly = true)
    public PagedResponse<PaymentDto> searchPayments(
            Long customerId,
            Long invoiceId,
            String paymentType,
            String paymentMethod,
            String status,
            LocalDate startDate,
            LocalDate endDate,
            String query,
            Pageable pageable
    ) {
        Page<PaymentDto> page = paymentRepository
                .searchPayments(customerId, invoiceId, paymentType, paymentMethod, status, startDate, endDate, query, pageable)
                .map(this::toDto);
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public PaymentDto getPaymentById(Long id) {
        Payment payment = paymentRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Payment", "id", id));
        CustomerRepository.requireActive(payment.getCustomer());
        return toDto(payment);
    }

    @Transactional
    public PaymentDto processPayment(CreatePaymentRequest request) {
        var ticket=idempotency.reserve("processPayment",request);
        if(ticket!=null && ticket.getResourceId()!=null) return getPaymentById(ticket.getResourceId());

        if ("DRAFT".equalsIgnoreCase(request.getStatus())) {
            var draftResult = saveDraftPayment(request);
            return idempotency.complete(ticket, draftResult.getId(), draftResult);
        }

        if (request.getAmount() == null || request.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException("Payment amount must be greater than zero");
        }

        var result=receive(request);return idempotency.complete(ticket,result.getId(),result);
    }

    private PaymentDto saveDraftPayment(CreatePaymentRequest request) {
        BigDecimal draftAmount = request.getAmount() != null ? request.getAmount() : BigDecimal.ZERO;
        if (draftAmount.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException("Payment amount cannot be negative");
        }
        Customer customer = null;
        if (request.getCustomerId() != null) {
            customer = customerRepository.findById(request.getCustomerId())
                    .orElseThrow(() -> new BusinessException("Unknown customer"));
        } else if (request.getCustomerName() != null && !request.getCustomerName().isBlank()) {
            String targetName = request.getCustomerName().trim();
            customer = customerRepository.findAll().stream()
                    .filter(c -> c.getName() != null && c.getName().equalsIgnoreCase(targetName))
                    .findFirst()
                    .orElse(null);
        }
        Invoice invoice = null;
        if (request.getInvoiceId() != null) {
            invoice = invoiceRepository.findById(request.getInvoiceId()).orElse(null);
        } else if (request.getInvoiceNumber() != null && !request.getInvoiceNumber().isBlank()) {
            invoice = invoiceRepository.findByNumberForUpdate(request.getInvoiceNumber().trim()).orElse(null);
        }
        if (customer == null && invoice != null) {
            customer = invoice.getCustomer();
        }
        if (customer == null) {
            throw new BusinessException("Customer is required to save a payment draft");
        }
        LocalDate paymentDate = request.getPaymentDate() != null ? request.getPaymentDate() : LocalDate.now();
        String method = request.getPaymentMethod() != null && !request.getPaymentMethod().isBlank()
                ? request.getPaymentMethod().trim().toUpperCase().replace(' ', '_') : "CASH";
        if (!java.util.Set.of("CASH", "CARD", "BANK_TRANSFER", "CHEQUE", "ONLINE").contains(method)) {
            throw new BusinessException("Invalid payment method");
        }
        String pType = request.getPaymentType() != null && !request.getPaymentType().isBlank()
                ? request.getPaymentType().trim().toUpperCase() : "INVOICE_PAYMENT";
        Payment payment = Payment.builder()
                .paymentNumber(sequenceService.generatePaymentNumber())
                .paymentType(pType)
                .invoice(invoice)
                .customer(customer)
                .amount(draftAmount)
                .paymentMethod(method)
                .referenceNumber(request.getReferenceNumber())
                .paymentDate(paymentDate)
                .status("DRAFT")
                .notes(request.getNotes())
                .build();
        Payment saved = paymentRepository.save(payment);
        return toDto(saved);
    }

    /** Called inside the delivery completion transaction; the trip lock prevents duplicate receipts. */
    @Transactional
    public PaymentDto receiveForDelivery(CreatePaymentRequest request){return receive(request);}

    @Transactional
    public PaymentDto receiveForDelivery(CreatePaymentRequest request, Invoice sourceInvoice, String sourcePaymentNumber, BigDecimal collectedAmount){
        return receive(request, sourceInvoice, sourcePaymentNumber, collectedAmount);
    }

    private PaymentDto receive(CreatePaymentRequest request){
        return receive(request,null,null,null);
    }

    private PaymentDto receive(CreatePaymentRequest request, Invoice sourceInvoice, String sourcePaymentNumber, BigDecimal collectedAmount){
        if(request.getAmount()==null || request.getAmount().signum()<=0)throw new BusinessException("Payment amount must be greater than zero");
        Invoice invoice = null;
        if(request.getInvoiceId()!=null) invoice=invoiceRepository.findByIdForUpdate(request.getInvoiceId()).orElseThrow(() -> new BusinessException("Unknown invoice"));
        else if(request.getInvoiceNumber()!=null && !request.getInvoiceNumber().isBlank()) invoice=invoiceRepository.findByNumberForUpdate(request.getInvoiceNumber().trim()).orElseThrow(() -> new BusinessException("Unknown invoice number"));
        Customer customer;
        if(invoice!=null) {
            if(!com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) throw new BusinessException("Invoice is not payable");
            if(request.getCustomerId()!=null && !request.getCustomerId().equals(invoice.getCustomer().getId())) throw new BusinessException("Customer does not match invoice");
            customer=customerRepository.findByIdForUpdate(invoice.getCustomer().getId()).orElseThrow();
            if(request.getPaymentType()!=null && !java.util.Set.of("INVOICE_PAYMENT","REFUND").contains(request.getPaymentType().toUpperCase(java.util.Locale.ROOT)))throw new BusinessException("Payment type does not match invoice selection");
            if(request.getAmount().compareTo(invoice.getBalanceAmount())>0) {
                if("REFUND".equalsIgnoreCase(request.getPaymentType()))throw new BusinessException("Refund exceeds the invoice balance");
                BigDecimal payable=invoice.getBalanceAmount().max(BigDecimal.ZERO), excess=request.getAmount().subtract(payable);
                PaymentDto receipt=payable.signum()>0?receive(copy(request,invoice.getId(),customer.getId(),payable,null)):null;
                PaymentDto advance=receive(copy(request,null,customer.getId(),excess,"ADVANCE"),invoice,receipt==null?null:receipt.getPaymentNumber(),request.getAmount());
                if(receipt==null)return advance;
                receipt.setAdvanceAmount(excess);receipt.setAdvancePaymentNumber(advance.getPaymentNumber());return receipt;
            }
            invoice.setPaidAmount(invoice.getPaidAmount().add(request.getAmount()));
            com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
            invoiceRepository.save(invoice);
        } else {
            if(request.getCustomerId()==null) throw new BusinessException("Select a valid customer for an advance");
            customer=customerRepository.findByIdForUpdate(request.getCustomerId()).orElseThrow(() -> new BusinessException("Unknown customer"));
        }
        if(!Boolean.TRUE.equals(customer.getIsActive())) throw new BusinessException("Customer is inactive");
        String pType;
        if ("REFUND".equalsIgnoreCase(request.getPaymentType())) {
            pType = "REFUND";
        } else {
            pType = invoice == null ? "ADVANCE" : "INVOICE_PAYMENT";
            if (request.getPaymentType() != null && !pType.equalsIgnoreCase(request.getPaymentType())) {
                throw new BusinessException("Payment type does not match invoice selection");
            }
        }

        String paymentNumber = "REFUND".equals(pType)
                ? sequenceService.generateRefundNumber()
                : sequenceService.generatePaymentNumber();

        LocalDate paymentDate = request.getPaymentDate() != null ? request.getPaymentDate() : LocalDate.now();
        String method = request.getPaymentMethod() != null && !request.getPaymentMethod().isBlank()
                ? request.getPaymentMethod().trim().toUpperCase().replace(' ','_') : "CASH";
        if(!java.util.Set.of("CASH","CARD","BANK_TRANSFER","CHEQUE","ONLINE").contains(method)) throw new BusinessException("Invalid payment method");

        Payment payment = Payment.builder()
                .paymentNumber(paymentNumber)
                .paymentType(pType)
                .invoice(invoice)
                .customer(customer)
                .amount(request.getAmount())
                .paymentMethod(method)
                .referenceNumber(request.getReferenceNumber())
                .paymentDate(paymentDate)
                .status("COMPLETED")
                .sourceInvoice(sourceInvoice)
                .sourcePaymentNumber(sourcePaymentNumber)
                .collectedAmount(collectedAmount)
                .notes(request.getNotes())
                .build();

        Payment saved = paymentRepository.save(payment);

        if ("ADVANCE".equals(pType) && sourceInvoice != null) {
            applyUnassignedAdvancesToUnassignedOutstandings(customer.getId());
        }

        customerBalances.reconcile(customer.getId());

        String username = SecurityUtils.getCurrentUsername().orElse("system");
        String auditAction = "REFUND".equals(pType) ? "PAYMENT_REFUND" : "PAYMENT_RECEIVE";
        auditLogService.log(
                auditAction,
                "Payment",
                saved.getPaymentNumber(),
                String.format("Payment %s of %s (%s) processed for customer '%s'%s via %s by %s",
                        saved.getPaymentNumber(),
                        saved.getAmount(),
                        pType,
                        customer.getName(),
                        invoice != null ? " (Invoice: " + invoice.getInvoiceNumber() + ")" : "",
                        saved.getPaymentMethod(),
                        username)
        );

        log.info("Payment receipt {} processed for amount {} (Invoice: {})",
                saved.getPaymentNumber(), saved.getAmount(), invoice != null ? invoice.getInvoiceNumber() : "Direct");

        return toDto(saved);
    }

    private CreatePaymentRequest copy(CreatePaymentRequest original,Long invoiceId,Long customerId,BigDecimal amount,String type) {
        return CreatePaymentRequest.builder().invoiceId(invoiceId).customerId(customerId).amount(amount).paymentType(type)
                .paymentMethod(original.getPaymentMethod()).paymentDate(original.getPaymentDate()).referenceNumber(original.getReferenceNumber())
                .notes((original.getNotes()==null?"":original.getNotes()+"; ")+(invoiceId==null?"Excess collection retained as customer advance":"Invoice collection")).build();
    }

    /** Return excess sales return credit carried on an undelivered invoice back to its CreditNote so Advance Balance reflects payments only. */
    @Transactional
    public BigDecimal settleReturnCreditAdvance(Invoice invoice, String deliveryNumber, LocalDate paymentDate) {
        if (invoice == null || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) {
            return BigDecimal.ZERO;
        }
        BigDecimal effectiveTotal = com.nbh.erp.sales.service.InvoiceBalances.effectiveTotal(invoice);
        BigDecimal surplus = invoice.getPaidAmount().subtract(effectiveTotal).max(BigDecimal.ZERO);
        if (surplus.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal released = BigDecimal.ZERO;
        if (creditAllocations != null && creditNotes != null) {
            var applied = new java.util.ArrayList<>(creditAllocations.findByInvoiceIdAndReversedFalseOrderByIdAsc(invoice.getId()));
            java.util.Collections.reverse(applied);
            for (var allocation : applied) {
                if (surplus.signum() <= 0) break;
                BigDecimal revert = surplus.min(allocation.getAmount());
                if (revert.signum() <= 0) continue;
                var note = creditNotes.lockById(allocation.getCreditNote().getId()).orElseThrow();
                note.setAppliedAmount(note.getAppliedAmount().subtract(revert).max(BigDecimal.ZERO));
                note.setStatus("ISSUED");
                creditNotes.save(note);
                if (revert.compareTo(allocation.getAmount()) == 0) {
                    allocation.setReversed(true);
                } else {
                    allocation.setAmount(allocation.getAmount().subtract(revert));
                }
                creditAllocations.save(allocation);
                surplus = surplus.subtract(revert);
                released = released.add(revert);
            }
        }
        invoice.setPaidAmount(effectiveTotal);
        com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
        invoiceRepository.save(invoice);
        customerBalances.reconcile(invoice.getCustomer().getId());
        if (released.signum() > 0) {
            auditLogService.log("RETURN_CREDIT_RELEASED", "Invoice", invoice.getInvoiceNumber(),
                    "Returned unused sales return credit " + released + " from " + invoice.getInvoiceNumber() + " to credit note(s) on delivery " + deliveryNumber);
        }
        return released;
    }

    /** Allocate existing, unspent advances once, using the same ledger as manual allocations. */
    @Transactional
    public BigDecimal applyAvailableAdvances(Long invoiceId) {
        return applyAvailableAdvances(invoiceId, java.util.List.of(invoiceId), java.util.List.of());
    }

    /** Offset any free, unclaimed advances against delivered, unclaimed outstanding invoices (FIFO) so a customer never holds both simultaneously. */
    @Transactional
    public BigDecimal applyUnassignedAdvancesToUnassignedOutstandings(Long customerId) {
        if (customerId == null) return BigDecimal.ZERO;
        BigDecimal totalApplied = BigDecimal.ZERO;
        for (var unpaid : invoiceRepository.lockUnassignedOutstandingOrderFifo(customerId, null)) {
            if (unpaid.getBalanceAmount() == null || unpaid.getBalanceAmount().signum() <= 0) continue;
            BigDecimal applied = applyAvailableAdvances(unpaid.getId(), java.util.List.of(), java.util.List.of());
            if (applied.signum() <= 0) break;
            totalApplied = totalApplied.add(applied);
        }
        return totalApplied;
    }

    @Transactional
    public BigDecimal applyAvailableAdvances(Long invoiceId, java.util.Collection<Long> allowedCarryTargets, java.util.Collection<Long> tripSourceInvoiceIds) {
        Invoice invoice=invoiceRepository.findByIdForUpdate(invoiceId).orElseThrow();
        if(!com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus()))throw new BusinessException("Only posted invoices can use customer advances");
        customerRepository.findByIdForUpdate(invoice.getCustomer().getId()).orElseThrow();
        BigDecimal applied=BigDecimal.ZERO;
        var targets=allowedCarryTargets==null?java.util.Set.of(invoiceId):new java.util.HashSet<>(allowedCarryTargets);
        var candidates=paymentRepository.findByCustomerId(invoice.getCustomer().getId()).stream()
                .filter(p->"ADVANCE".equals(p.getPaymentType()) && "COMPLETED".equals(p.getStatus())
                        && !"CREDIT_NOTE".equals(p.getPaymentMethod())
                        && (p.getNotes()==null || !p.getNotes().startsWith("Advance deposit credited from Sales Return"))
                        && (p.getCarriedToInvoiceId()==null || targets.contains(p.getCarriedToInvoiceId())))
                .sorted(java.util.Comparator
                        .comparing((Payment p)->p.getCarriedToInvoiceId()!=null && targets.contains(p.getCarriedToInvoiceId())?0:1)
                        .thenComparing(Payment::getId))
                .toList();
        for(var candidate:candidates) {
            if(invoice.getBalanceAmount().signum()<=0)break;
            var payment=paymentRepository.findByIdForUpdate(candidate.getId()).orElseThrow();
            if(!"COMPLETED".equals(payment.getStatus()))continue;
            var used=allocations.findByPaymentIdAndReversedFalse(payment.getId()).stream().map(com.nbh.erp.payment.entity.PaymentAllocation::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
            var amount=payment.getAmount().subtract(used).max(BigDecimal.ZERO).min(invoice.getBalanceAmount());
            if(amount.signum()<=0)continue;
            var allocation=new com.nbh.erp.payment.entity.PaymentAllocation();allocation.setPayment(payment);allocation.setInvoice(invoice);allocation.setAmount(amount);allocations.save(allocation);
            invoice.setPaidAmount(invoice.getPaidAmount().add(amount));com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);invoiceRepository.save(invoice);
            applied=applied.add(amount);auditLogService.log("ADVANCE_ALLOCATE","Payment",payment.getPaymentNumber(),"Applied "+amount+" on delivery to "+invoice.getInvoiceNumber());
        }
        customerBalances.reconcile(invoice.getCustomer().getId());return applied;
    }

    @Transactional
    public PaymentDto voidPayment(Long id, String reason) {
        Payment payment = paymentRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Payment", "id", id));

        if (!SecurityUtils.isAdministrator()
                && !SecurityUtils.hasRole("ROLE_MANAGER")
                && !SecurityUtils.hasRole("ROLE_DIRECTOR")
                && !SecurityUtils.hasAuthority("SALES_VOID")) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Access Denied: Only supervisors, managers, or personnel with SALES_VOID can void customer payments."
            );
        }

        if ("VOIDED".equalsIgnoreCase(payment.getStatus())) {
            throw new BusinessException("Payment " + payment.getPaymentNumber() + " is already voided.");
        }

        if (reason == null || reason.trim().isBlank()) throw new BusinessException("A reversal reason is required");
        if (reason.trim().length() > 1000) throw new BusinessException("Reversal reason cannot exceed 1000 characters");
        Customer customer=customerRepository.findByIdForUpdate(payment.getCustomer().getId()).orElseThrow();
        if(payment.getInvoice()!=null) reverseInvoicePayment(payment.getInvoice().getId(),payment.getAmount());
        for(var allocation:allocations.findByPaymentIdAndReversedFalse(payment.getId())) {
            reverseInvoicePayment(allocation.getInvoice().getId(),allocation.getAmount());

            allocation.setReversed(true); allocations.save(allocation);
        }


        payment.setStatus("VOIDED");
        payment.setCarriedToInvoiceId(null);
        String voidNote = String.format(" [VOIDED on %s: %s]", LocalDate.now(), reason != null ? reason : "Manual void");
        payment.setNotes(payment.getNotes() != null ? payment.getNotes() + voidNote : voidNote);
        Payment saved = paymentRepository.save(payment);
        customerBalances.reconcile(customer.getId());

        String username = SecurityUtils.getCurrentUsername().orElse("system");
        auditLogService.log(
                "PAYMENT_VOID",
                "Payment",
                saved.getPaymentNumber(),
                String.format("Payment %s voided by %s. Reason: %s",
                        saved.getPaymentNumber(), username, reason != null ? reason : "No reason provided")
        );

        log.info("Payment receipt {} voided.", saved.getPaymentNumber());
        return toDto(saved);
    }

    private void reverseInvoicePayment(Long id, BigDecimal amount) {
        Invoice invoice=invoiceRepository.findByIdForUpdate(id).orElseThrow();
        if(!com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus()) || invoice.getPaidAmount().compareTo(amount)<0)
            throw new BusinessException("Payment has been refunded or invoice is closed; reverse dependent transactions first");
        invoice.setPaidAmount(invoice.getPaidAmount().subtract(amount));
        com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
        invoiceRepository.save(invoice);
    }
    @Transactional
    public PaymentDto allocateAdvance(Long paymentId, Long invoiceId, BigDecimal amount) {
        var ticket=idempotency.reserve("allocateAdvance",paymentId+"|"+invoiceId+"|"+amount);
        if(ticket!=null && ticket.getResourceId()!=null) return getPaymentById(ticket.getResourceId());
        if(amount!=null) amount=amount.setScale(2,java.math.RoundingMode.UNNECESSARY);
        Payment payment=paymentRepository.findByIdForUpdate(paymentId).orElseThrow(() -> new BusinessException("Unknown payment"));
        if(!"ADVANCE".equals(payment.getPaymentType()) || !"COMPLETED".equals(payment.getStatus())) throw new BusinessException("An active advance is required");
        var invoice=invoiceRepository.findByIdForUpdate(invoiceId).orElseThrow(() -> new BusinessException("Unknown invoice"));
        if(!payment.getCustomer().getId().equals(invoice.getCustomer().getId()) || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) throw new BusinessException("Invoice/customer mismatch");
        BigDecimal used=allocations.findByPaymentIdAndReversedFalse(paymentId).stream().map(com.nbh.erp.payment.entity.PaymentAllocation::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        if(amount==null || amount.signum()<=0 || amount.compareTo(payment.getAmount().subtract(used))>0 || amount.compareTo(invoice.getBalanceAmount())>0) throw new BusinessException("Allocation exceeds available credit or invoice balance");
        customerRepository.findByIdForUpdate(payment.getCustomer().getId()).orElseThrow();
        var allocation=new com.nbh.erp.payment.entity.PaymentAllocation();
        allocation.setPayment(payment); allocation.setInvoice(invoice); allocation.setAmount(amount); allocations.save(allocation);

        invoice.setPaidAmount(invoice.getPaidAmount().add(amount)); com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
        invoiceRepository.save(invoice); customerBalances.reconcile(payment.getCustomer().getId());
        auditLogService.log("ADVANCE_ALLOCATE","Payment",payment.getPaymentNumber(),"Allocated "+amount+" to "+invoice.getInvoiceNumber());
        return idempotency.complete(ticket,paymentId,toDto(payment));
    }
}
