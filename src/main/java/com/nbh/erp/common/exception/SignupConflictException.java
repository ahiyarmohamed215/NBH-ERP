package com.nbh.erp.common.exception;

import java.util.List;

/** Uses the existing business-error contract with additive field details. */
public class SignupConflictException extends BusinessException {
    private final List<String> errors;

    public SignupConflictException(List<String> errors) {
        super(errors.stream().map(value -> value.substring(value.indexOf(':') + 1).trim())
                .collect(java.util.stream.Collectors.joining(" ")));
        this.errors = List.copyOf(errors);
    }

    public List<String> getErrors() { return errors; }
}
