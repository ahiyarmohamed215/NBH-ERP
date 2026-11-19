package com.nbh.erp.common.publicid;

import lombok.RequiredArgsConstructor;
import lombok.Setter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * Controlled, one-time administrative maintenance runner for public ID backfill.
 * Exposes NO permanent HTTP endpoint.
 *
 * Triggerable safely via either:
 * 1) CLI argument: --backfill-public-ids or --app.maintenance.backfill-public-ids=true
 * 2) Environment variable: APP_MAINTENANCE_BACKFILL_PUBLIC_IDS=true
 *
 * Runs AFTER DataInitializer (Order 100), executes in bounded transactional batches,
 * logs detailed progress to journald/console, and leaves zero permanent attack surface.
 * When invoked in standalone maintenance mode (with --backfill-public-ids and non-web type),
 * terminates cleanly upon completion with an appropriate process exit code.
 */
@Slf4j
@Component
@Order(100)
@RequiredArgsConstructor
public class PublicIdBackfillRunner implements ApplicationRunner {

    private final PublicIdBackfillService backfillService;

    @Autowired(required = false)
    private ConfigurableApplicationContext applicationContext;

    @Value("${app.maintenance.backfill-public-ids:false}")
    private boolean backfillEnabled;

    @Value("${app.maintenance.backfill-batch-size:500}")
    private int batchSize;

    @Setter
    private boolean exitJvmOnComplete = true;

    @Override
    public void run(ApplicationArguments args) {
        boolean cliRequested = args != null && (args.containsOption("backfill-public-ids")
                || args.containsOption("app.maintenance.backfill-public-ids"));

        if (!backfillEnabled && !cliRequested) {
            return;
        }

        boolean isTest = applicationContext != null
                && applicationContext.getEnvironment().acceptsProfiles(Profiles.of("test"));

        log.info("================================================================================");
        log.info(">>> [MAINTENANCE] Starting Public ID Backfill Maintenance Task (batch size: {})", batchSize);
        log.info("================================================================================");

        PublicIdBackfillService.OverallBackfillReport report = null;
        try {
            report = backfillService.backfillAll(batchSize);

            log.info("--------------------------------------------------------------------------------");
            log.info(">>> [MAINTENANCE] Invoices backfilled: {} (remaining unassigned: {})",
                    report.getInvoices().getTotalUpdated(), report.getInvoices().getRemainingUnassigned());
            log.info(">>> [MAINTENANCE] Products backfilled: {} (remaining unassigned: {})",
                    report.getProducts().getTotalUpdated(), report.getProducts().getRemainingUnassigned());
            log.info(">>> [MAINTENANCE] Customers backfilled: {} (remaining unassigned: {})",
                    report.getCustomers().getTotalUpdated(), report.getCustomers().getRemainingUnassigned());
            log.info(">>> [MAINTENANCE] Total records updated: {}", report.getTotalUpdated());
            log.info(">>> [MAINTENANCE] Backfill Status: {}", report.isComplete() ? "COMPLETE (100%)" : "INCOMPLETE (ERRORS)");
            log.info("================================================================================");

            if (!report.isComplete()) {
                log.warn(">>> [MAINTENANCE WARNING] Some records could not be assigned. Review error logs above.");
            }
        } catch (Exception e) {
            log.error(">>> [MAINTENANCE ERROR] Public ID backfill failed with unexpected exception: {}", e.getMessage(), e);
            if (cliRequested && exitJvmOnComplete && !isTest && applicationContext != null) {
                SpringApplication.exit(applicationContext, () -> 1);
                System.exit(1);
            }
            return;
        }

        if (cliRequested && exitJvmOnComplete && !isTest && applicationContext != null) {
            int exitCode = (report != null && report.isComplete()) ? 0 : 1;
            log.info(">>> [MAINTENANCE] Standalone maintenance task completed with code {}. Shutting down.", exitCode);
            SpringApplication.exit(applicationContext, () -> exitCode);
            System.exit(exitCode);
        }
    }
}
