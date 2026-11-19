package com.nbh.erp.common.publicid;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.Objects;
import java.util.function.Supplier;

/**
 * Standardized public identifier generator.
 * Produces 128-bit cryptographically secure random identifiers encoded in
 * fixed-length RFC 4648 lowercase Base32 without padding (26 characters).
 */
@Slf4j
@Component
public class PublicIdGenerator {

    private static final SecureRandom CSPRNG = new SecureRandom();
    // Standard RFC 4648 lowercase Base32 alphabet (32 characters)
    private static final char[] BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567".toCharArray();
    public static final int ENTROPY_BYTES = 16; // 128 bits
    public static final int ENCODED_LENGTH = 26; // Exactly 26 Base32 characters
    public static final int MAX_COLLISION_RETRIES = 3;

    /**
     * Generates a new standardized public identifier with the given entity prefix.
     * Example: generate("inv") -> "inv_7n3k8x9m2p1q4z0abcde234567"
     */
    public String generate(String prefix) {
        return create(prefix);
    }

    /**
     * Static thread-safe factory method for direct entity lifecycle callbacks.
     */
    public static String create(String prefix) {
        if (prefix == null || prefix.isBlank()) {
            throw new IllegalArgumentException("Prefix cannot be blank");
        }
        byte[] entropy = new byte[ENTROPY_BYTES];
        CSPRNG.nextBytes(entropy);
        return prefix.trim().toLowerCase() + "_" + encodeBase32(entropy);
    }

    /**
     * Encodes 16 bytes (128 bits) into exactly 26 lowercase Base32 characters without padding.
     */
    public static String encodeBase32(byte[] bytes) {
        if (bytes == null || bytes.length != ENTROPY_BYTES) {
            throw new IllegalArgumentException("Base32 encoding requires exactly 16 bytes (128 bits)");
        }
        char[] out = new char[ENCODED_LENGTH];
        int buffer = 0;
        int bitsLeft = 0;
        int outIndex = 0;

        for (byte b : bytes) {
            buffer = (buffer << 8) | (b & 0xFF);
            bitsLeft += 8;
            while (bitsLeft >= 5) {
                out[outIndex++] = BASE32_ALPHABET[(buffer >>> (bitsLeft - 5)) & 0x1F];
                bitsLeft -= 5;
            }
        }
        if (bitsLeft > 0) {
            out[outIndex++] = BASE32_ALPHABET[(buffer << (5 - bitsLeft)) & 0x1F];
        }
        return new String(out);
    }

    /**
     * Validates whether a token matches the expected entity public identifier format.
     */
    public static boolean isValid(String identifier, String expectedPrefix) {
        if (identifier == null || identifier.isBlank() || expectedPrefix == null) {
            return false;
        }
        String regex = "^" + expectedPrefix.toLowerCase() + "_[a-z2-7]{" + ENCODED_LENGTH + "}$";
        return identifier.matches(regex);
    }

    /**
     * Executes a database persist action with retry logic on unique index collisions.
     */
    public <T> T executeWithCollisionRetry(Supplier<T> persistAction) {
        int attempts = 0;
        while (true) {
            try {
                return persistAction.get();
            } catch (DataIntegrityViolationException ex) {
                if (++attempts >= MAX_COLLISION_RETRIES || !isCollisionException(ex)) {
                    throw ex;
                }
                log.warn("Public ID unique constraint collision detected on attempt {}. Retrying with fresh ID...", attempts);
            }
        }
    }

    public static boolean isCollisionException(Throwable ex) {
        if (ex == null) return false;
        String msg = Objects.toString(ex.getMessage(), "").toLowerCase();
        if (msg.contains("public_id") || msg.contains("uk_invoices_public_id")
                || msg.contains("uk_products_public_id") || msg.contains("uk_customers_public_id")) {
            return true;
        }
        return ex.getCause() != null && isCollisionException(ex.getCause());
    }
}
