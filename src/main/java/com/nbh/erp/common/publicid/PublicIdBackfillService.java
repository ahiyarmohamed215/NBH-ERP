package com.nbh.erp.common.publicid;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import jakarta.persistence.EntityManager;
import lombok.Builder;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Restartable, idempotent Java-based backfill service for pilot entities.
 * Processes unassigned records in bounded transactional chunks using the standard PublicIdGenerator.
 * Uses direct SQL updates to bypass JPA's updatable=false constraint on public_id fields.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PublicIdBackfillService {

    private final InvoiceRepository invoiceRepository;
    private final ProductRepository productRepository;
    private final CustomerRepository customerRepository;
    private final PublicIdGenerator idGenerator;
    private final PlatformTransactionManager transactionManager;
    private final EntityManager entityManager;
    private final JdbcTemplate jdbcTemplate;

    public static final int DEFAULT_BATCH_SIZE = 500;

    @Data
    @Builder
    public static class BackfillStats {
        private String entityName;
        private long totalScanned;
        private long totalUpdated;
        private long totalSkipped;
        private long totalErrors;
        private long remainingUnassigned;
        private long elapsedMillis;
    }

    @Data
    @Builder
    public static class OverallBackfillReport {
        private BackfillStats invoices;
        private BackfillStats products;
        private BackfillStats customers;
        private long totalUpdated;
        private boolean isComplete;
    }

    public OverallBackfillReport backfillAll(int batchSize) {
        int effectiveBatch = batchSize > 0 ? batchSize : DEFAULT_BATCH_SIZE;
        log.info("Starting public ID backfill for pilot entities with batch size {}", effectiveBatch);

        BackfillStats invStats = backfillInvoices(effectiveBatch);
        BackfillStats prdStats = backfillProducts(effectiveBatch);
        BackfillStats cusStats = backfillCustomers(effectiveBatch);

        boolean complete = invStats.getRemainingUnassigned() == 0
                && prdStats.getRemainingUnassigned() == 0
                && cusStats.getRemainingUnassigned() == 0;

        long total = invStats.getTotalUpdated() + prdStats.getTotalUpdated() + cusStats.getTotalUpdated();
        log.info("Public ID backfill finished. Total updated: {}. Complete: {}", total, complete);

        return OverallBackfillReport.builder()
                .invoices(invStats)
                .products(prdStats)
                .customers(cusStats)
                .totalUpdated(total)
                .isComplete(complete)
                .build();
    }

    public BackfillStats backfillInvoices(int batchSize) {
        long start = System.currentTimeMillis();
        long updated = 0;
        long errors = 0;
        TransactionTemplate txTemplate = new TransactionTemplate(transactionManager);
        Set<Long> failedIds = new HashSet<>();

        while (true) {
            final List<Invoice> batch = txTemplate.execute(status ->
                    invoiceRepository.findByPublicIdIsNullOrderByIdAsc(PageRequest.of(0, batchSize)));

            if (batch == null || batch.isEmpty()) {
                break;
            }

            // Guard against infinite loop if remaining records cannot be updated
            long actionableInBatch = batch.stream().filter(i -> !failedIds.contains(i.getId())).count();
            if (actionableInBatch == 0) {
                log.warn("All {} remaining invoices in batch have previously failed. Exiting loop.", batch.size());
                break;
            }

            for (Invoice invoice : batch) {
                if (failedIds.contains(invoice.getId())) {
                    continue;
                }

                boolean assigned = false;
                for (int attempt = 1; attempt <= 3; attempt++) {
                    try {
                        String newPublicId = idGenerator.generate("inv");
                        int affected = jdbcTemplate.update(
                                "UPDATE invoices SET public_id = ? WHERE id = ? AND public_id IS NULL",
                                newPublicId, invoice.getId());
                        if (affected > 0) {
                            updated++;
                        }
                        assigned = true;
                        break;
                    } catch (DataIntegrityViolationException ex) {
                        log.warn("Public ID collision on attempt {} for invoice ID {}, retrying...", attempt, invoice.getId());
                    } catch (Exception ex) {
                        log.error("Failed to backfill invoice ID {}: {}", invoice.getId(), ex.getMessage());
                        break;
                    }
                }

                if (!assigned) {
                    failedIds.add(invoice.getId());
                    errors++;
                }
            }
            log.info("Backfilled {} invoices so far...", updated);
        }

        long remaining = invoiceRepository.countByPublicIdIsNull();
        return BackfillStats.builder()
                .entityName("Invoice")
                .totalUpdated(updated)
                .totalErrors(errors)
                .remainingUnassigned(remaining)
                .elapsedMillis(System.currentTimeMillis() - start)
                .build();
    }

    public BackfillStats backfillProducts(int batchSize) {
        long start = System.currentTimeMillis();
        long updated = 0;
        long errors = 0;
        TransactionTemplate txTemplate = new TransactionTemplate(transactionManager);
        Set<Long> failedIds = new HashSet<>();

        while (true) {
            final List<Product> batch = txTemplate.execute(status ->
                    productRepository.findByPublicIdIsNullOrderByIdAsc(PageRequest.of(0, batchSize)));

            if (batch == null || batch.isEmpty()) {
                break;
            }

            long actionableInBatch = batch.stream().filter(p -> !failedIds.contains(p.getId())).count();
            if (actionableInBatch == 0) {
                log.warn("All {} remaining products in batch have previously failed. Exiting loop.", batch.size());
                break;
            }

            for (Product product : batch) {
                if (failedIds.contains(product.getId())) {
                    continue;
                }

                boolean assigned = false;
                for (int attempt = 1; attempt <= 3; attempt++) {
                    try {
                        String newPublicId = idGenerator.generate("prd");
                        int affected = jdbcTemplate.update(
                                "UPDATE products SET public_id = ? WHERE id = ? AND public_id IS NULL",
                                newPublicId, product.getId());
                        if (affected > 0) {
                            updated++;
                        }
                        assigned = true;
                        break;
                    } catch (DataIntegrityViolationException ex) {
                        log.warn("Public ID collision on attempt {} for product ID {}, retrying...", attempt, product.getId());
                    } catch (Exception ex) {
                        log.error("Failed to backfill product ID {}: {}", product.getId(), ex.getMessage());
                        break;
                    }
                }

                if (!assigned) {
                    failedIds.add(product.getId());
                    errors++;
                }
            }
            log.info("Backfilled {} products so far...", updated);
        }

        long remaining = productRepository.countByPublicIdIsNull();
        return BackfillStats.builder()
                .entityName("Product")
                .totalUpdated(updated)
                .totalErrors(errors)
                .remainingUnassigned(remaining)
                .elapsedMillis(System.currentTimeMillis() - start)
                .build();
    }

    public BackfillStats backfillCustomers(int batchSize) {
        long start = System.currentTimeMillis();
        long updated = 0;
        long errors = 0;
        TransactionTemplate txTemplate = new TransactionTemplate(transactionManager);
        Set<Long> failedIds = new HashSet<>();

        while (true) {
            final List<Customer> batch = txTemplate.execute(status ->
                    customerRepository.findByPublicIdIsNullOrderByIdAsc(PageRequest.of(0, batchSize)));

            if (batch == null || batch.isEmpty()) {
                break;
            }

            long actionableInBatch = batch.stream().filter(c -> !failedIds.contains(c.getId())).count();
            if (actionableInBatch == 0) {
                log.warn("All {} remaining customers in batch have previously failed. Exiting loop.", batch.size());
                break;
            }

            for (Customer customer : batch) {
                if (failedIds.contains(customer.getId())) {
                    continue;
                }

                boolean assigned = false;
                for (int attempt = 1; attempt <= 3; attempt++) {
                    try {
                        String newPublicId = idGenerator.generate("cus");
                        int affected = jdbcTemplate.update(
                                "UPDATE customers SET public_id = ? WHERE id = ? AND public_id IS NULL",
                                newPublicId, customer.getId());
                        if (affected > 0) {
                            updated++;
                        }
                        assigned = true;
                        break;
                    } catch (DataIntegrityViolationException ex) {
                        log.warn("Public ID collision on attempt {} for customer ID {}, retrying...", attempt, customer.getId());
                    } catch (Exception ex) {
                        log.error("Failed to backfill customer ID {}: {}", customer.getId(), ex.getMessage());
                        break;
                    }
                }

                if (!assigned) {
                    failedIds.add(customer.getId());
                    errors++;
                }
            }
            log.info("Backfilled {} customers so far...", updated);
        }

        long remaining = customerRepository.countByPublicIdIsNull();
        return BackfillStats.builder()
                .entityName("Customer")
                .totalUpdated(updated)
                .totalErrors(errors)
                .remainingUnassigned(remaining)
                .elapsedMillis(System.currentTimeMillis() - start)
                .build();
    }
}
