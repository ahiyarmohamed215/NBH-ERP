package db.migration;

import com.google.i18n.phonenumbers.PhoneNumberUtil;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.util.HashSet;

/** Read-only duplicate preflight, followed by an index. Never rewrites or deletes user data. */
public class V54__unique_user_phone extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var connection = context.getConnection();
        var seen = new HashSet<String>();
        var phones = PhoneNumberUtil.getInstance();
        try (var statement = connection.createStatement();
             var rows = statement.executeQuery("SELECT phone FROM users WHERE phone IS NOT NULL")) {
            while (rows.next()) {
                String raw = rows.getString(1).trim();
                String key = raw;
                try {
                    var parsed = phones.parse(raw, "LK");
                    if (phones.isValidNumber(parsed)) key = phones.format(parsed, PhoneNumberUtil.PhoneNumberFormat.E164);
                } catch (com.google.i18n.phonenumbers.NumberParseException ignored) {
                    // Legacy invalid values are preserved; exact duplicates still block the index.
                }
                if (!seen.add(key)) {
                    throw new FlywayException("Duplicate user phone numbers found. No user data was changed. "
                            + "Review and resolve duplicates with approval before retrying V54.");
                }
            }
        }
        String online = connection.getMetaData().getDatabaseProductName().equalsIgnoreCase("MySQL")
                ? " ALGORITHM=INPLACE LOCK=NONE" : "";
        try (var statement = connection.createStatement()) {
            statement.execute("CREATE UNIQUE INDEX uk_users_phone ON users (phone)" + online);
        }
    }
}
