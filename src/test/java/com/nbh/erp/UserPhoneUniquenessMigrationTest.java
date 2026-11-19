package com.nbh.erp;

import db.migration.V54__unique_user_phone;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.migration.Context;
import org.junit.jupiter.api.Test;

import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.concurrent.Executors;
import java.util.concurrent.CyclicBarrier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class UserPhoneUniquenessMigrationTest {
    @Test
    void addsConstraintWithoutChangingValuesAndRejectsConcurrentCanonicalDuplicates() throws Exception {
        String url = "jdbc:h2:mem:phone-index-" + java.util.UUID.randomUUID() + ";MODE=MySQL";
        try (var connection = DriverManager.getConnection(url); var statement = connection.createStatement()) {
            statement.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, phone VARCHAR(30))");
            statement.execute("INSERT INTO users VALUES (1, '077 123 4567'), (2, NULL), (3, NULL)");
            Context context = mock(Context.class); when(context.getConnection()).thenReturn(connection);
            new V54__unique_user_phone().migrate(context);
            try (var rows = statement.executeQuery("SELECT phone FROM users WHERE id=1")) {
                assertTrue(rows.next()); assertEquals("077 123 4567", rows.getString(1));
            }
            var barrier = new CyclicBarrier(2);
            try (var executor = Executors.newFixedThreadPool(2)) {
                var tasks = java.util.List.of(4, 5).stream().map(id -> executor.submit(() -> {
                    try (var other = DriverManager.getConnection(url); var insert = other.prepareStatement("INSERT INTO users VALUES (?, '+94771234568')")) {
                        insert.setInt(1, id); barrier.await();
                        try {insert.executeUpdate(); return true;}
                        catch (SQLException conflict) {assertEquals("23505", conflict.getSQLState()); return false;}
                    }
                })).toList();
                assertNotEquals(tasks.get(0).get(), tasks.get(1).get(), "exactly one simultaneous registration can win");
            }
        }
    }

    @Test
    void stopsOnEquivalentLegacyPhonesBeforeChangingSchemaOrData() throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:phone-preflight-" + java.util.UUID.randomUUID());
             var statement = connection.createStatement()) {
            statement.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, phone VARCHAR(30))");
            statement.execute("INSERT INTO users VALUES (1, '0771234567'), (2, '+94 77 123 4567')");
            Context context = mock(Context.class); when(context.getConnection()).thenReturn(connection);
            var failure = assertThrows(FlywayException.class, () -> new V54__unique_user_phone().migrate(context));
            assertFalse(failure.getMessage().contains("0771234567"), "no submitted phone in migration error");
            try (var rows = statement.executeQuery("SELECT COUNT(*) FROM users")) {assertTrue(rows.next()); assertEquals(2, rows.getInt(1));}
            try (var indexes = connection.getMetaData().getIndexInfo(null, null, "USERS", false, false)) {
                while (indexes.next()) assertNotEquals("UK_USERS_PHONE", indexes.getString("INDEX_NAME"));
            }
        }
    }
}
