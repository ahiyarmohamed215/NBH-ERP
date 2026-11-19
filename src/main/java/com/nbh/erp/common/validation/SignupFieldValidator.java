package com.nbh.erp.common.validation;

/** Shared request/service rules; validation never changes existing records. */
public final class SignupFieldValidator {
    private SignupFieldValidator() {}

    public static final String FULL_NAME_PATTERN = "^(?=.*\\p{L})[\\p{L}\\p{M} .'-]+$";
    public static final String EMAIL_PATTERN = "^[A-Za-z0-9_%+-]+(?:\\.[A-Za-z0-9_%+-]+)*@"
            + "(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}$";

    public static boolean validEmail(String value) {
        return value.matches(EMAIL_PATTERN) && value.indexOf('@') <= 64;
    }
}
