# Employee drafts and password recovery

Employee creation has two separate operations. **Save draft** accepts partial
details, stores `approval_status = DRAFT` and `is_active = false`, and never
creates placeholder usernames, emails, default roles, or a shared password.
Open a draft to continue editing, save it again, or choose **Create Employee**
after completing the required details. Draft accounts cannot sign in or be
activated through approval/status endpoints. Employment type is persisted.

Employee navigation includes the employee list, roles, pending approvals, and
Password Resets. The notification bell is removed. Password reset requests do
not appear as badges in the employee directory.

Recovery flow:

1. The employee uses **Forgot Password?** on the sign-in page.
2. An employee administrator opens **Employees → Password Resets**, selects the
   request, and enters a strong temporary password.
3. The server emails the username, registered email, and temporary password to
   that registered email. Administrators cannot redirect this message to an
   arbitrary address. Existing sessions are revoked and the request is cleared.
4. Sign-in with the temporary password opens the password-change screen. Both
   the UI and backend block other system access until the password is changed.
5. The employee chooses a different strong password, signs in again, and uses
   the system normally.

If SMTP delivery fails, the transaction rolls back: the old password and pending
request remain. A successful API response is returned only after the mail server
accepts the message; final inbox delivery still depends on the mail provider.

Configure `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USERNAME`, `SMTP_PASSWORD`,
and `SMTP_FROM` (defaults to the SMTP username). `SMTP_AUTH` and `SMTP_STARTTLS`
default to true. Use a provider-approved sender address. No credentials belong
in source control. Without SMTP configuration the reset operation reports a
configuration error and preserves the pending request.

Deploy migration `V56__employee_drafts_and_temporary_passwords.sql` with the
backend before using the updated frontend. It allows missing draft identity
fields and adds employment type and the password-change flag. Existing accounts
keep their current access and passwords.

Role deletion is available for unassigned custom roles. Administrator and Super
Administrator system roles are protected; assigned roles must be reassigned
before deletion. The confirmation explains that deletion is permanent.
