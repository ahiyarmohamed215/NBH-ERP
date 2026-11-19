# Registration validation release review

This change has not been deployed. Never run test suites against staging RDS.

Files in this registration change:

- Frontend: `frontend/src/views/SignupView.jsx`, `frontend/src/views/AuthViews.css`,
  `frontend/src/utils/authValidation.js`.
- Backend: `auth/dto/SignupRequest.java`, `auth/service/AuthService.java`,
  `common/validation/SignupFieldValidator.java`, `common/exception/SignupConflictException.java`,
  `common/handler/GlobalExceptionHandler.java`, `user/repository/UserRepository.java`,
  `user/service/UserService.java` (all beneath `src/main/java/com/nbh/erp/`).
- Migration/integrity: `src/main/java/db/migration/V54__unique_user_phone.java`,
  `deploy/aws/verify_migrations.py`.
- Tests: `frontend/tests/signup-validation.test.js`, `frontend/tests/auth-form-feedback.test.js`,
  `src/test/java/com/nbh/erp/SignupValidationTest.java`,
  `src/test/java/com/nbh/erp/RegistrationIdentityIntegrationTest.java`,
  `src/test/java/com/nbh/erp/UserPhoneUniquenessMigrationTest.java`.
- This runbook. Earlier uncommitted login/session UI changes are preserved.

Signup displays a fixed +94 prefix, accepts Sri Lankan mobile and landline numbers,
and submits E.164 phone values. Existing API clients may still supply valid
international numbers; the backend keeps that compatibility. Username/email/phone
duplicate responses include field details using the existing `errors` array and
HTTP 400 business-error contract. Login errors remain generic. Full names support
letters in local languages; names are not unique identifiers.

## New migration V54

V1–V53 are unchanged. V54 reads all user phone values, including inactive and
soft-deleted accounts, and checks equivalent national/international formats for
duplicates. It stops before DDL if conflicts exist. It does not normalize, update,
merge or delete existing user records. The new unique index covers stored phone
values; application writes normalize new phone values and repository checks also
recognize legacy formatting. Direct/manual SQL writers must follow the same
normalization rules.

On MySQL, index creation requests `ALGORITHM=INPLACE LOCK=NONE` and must fail rather
than fall back to a blocking table copy. Online index creation can still require
brief metadata locks and consume I/O; it is not a guarantee of zero downtime.
See the [MySQL 8.4 online DDL documentation](https://dev.mysql.com/doc/refman/8.4/en/innodb-online-ddl-operations.html).
The migrator needs SELECT and INDEX privileges on users; runtime users keep their
existing CRUD privileges.

Before an explicitly approved release:

1. Review the complete diff and include V54 plus the validation classes and tests
   in the approved release commit. The offline migration verifier now accepts
   contiguous versions beyond V53 while still requiring every source in Git and
   every SQL/Java migration in the JAR. This changes the integrity check, not the
   deployment trigger or approval workflow.
2. Rehearse V1–V54 and Hibernate validation in an authorized disposable MySQL 8.4.10
   database. H2 tests do not establish MySQL DDL behavior. Do not use staging for
   this rehearsal.
3. Confirm backups/recovery and arrange an approved, private read-only review of
   existing phone records for exact and normalized duplicates. Do not export phone
   values into CI logs. If conflicts exist, stop and obtain approval for a specific
   data-resolution plan; this change performs no automatic cleanup.
4. Confirm the migrator privileges and agree a low-traffic index-creation window.
   Starting the new production backend runs pending Flyway migrations; never use
   an unreviewed startup or restart as a preflight check.
5. Verify signup field validation, duplicate email/phone messages, account approval,
   login, profile editing and administrator approval after the approved deployment.

Application rollback does not remove V54. The index can remain when rolling back
the application, but older writers may not canonicalize phone formats: review that
compatibility before rollback. Do not edit V54 after it is applied, run Flyway clean
or repair blindly, or drop the index automatically.

## Local verification

- Final backend `verify`: 397 tests passed, zero failures/errors/skips; executable
  JAR built in a separate temporary directory.
- Final complete frontend `npm test`: 220 passed, zero failures/cancellations/skips.
- Frontend production build passed. Browser fixtures at 1366×768 and 390×844
  verified normal field colours, linked validation messages, aligned +94 prefix,
  and no page overflow with all required-field messages visible.
- All original 53 migration sources match Git HEAD. The JAR contains 51 SQL plus
  three Java migrations, including V54. The release integrity check passed using
  an isolated temporary Git index containing the proposed V54 addition; the real
  staging area was not changed. New files still require inclusion in the approved
  release commit.
- Database tests used in-memory H2 only. No AWS connection or deployment was
  performed. The MySQL 8.4.10 rehearsal, staging duplicate review and deployment
  approval remain outstanding.
