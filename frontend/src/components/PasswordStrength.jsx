import React from 'react';
import {Check} from 'lucide-react';

export default function PasswordStrength({evaluation, password = '', confirmPassword = '', alwaysVisible = false}) {
  if (!password && !alwaysVisible) return null;
  return (
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '8px 10px',
                marginBottom: '12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '5px',
                }}
              >
                <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#475569' }}>
                  Password Strength:
                </span>
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: evaluation.color,
                  }}
                >
                  {evaluation.label}
                </span>
              </div>

              {/* Progress bar */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '3px',
                  marginBottom: '6px',
                }}
              >
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    style={{
                      height: '3px',
                      borderRadius: '2px',
                      backgroundColor:
                        step <= evaluation.score
                          ? evaluation.color
                          : '#e2e8f0',
                      transition: 'background-color 0.2s ease',
                    }}
                  />
                ))}
              </div>

              {/* Compact criteria chips */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '3px 8px',
                  fontSize: '10.5px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color: evaluation.criteria.minLength ? '#16a34a' : '#64748b',
                  }}
                >
                  {evaluation.criteria.minLength ? <Check size={11} /> : <span>•</span>}
                  8+ characters
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color:
                      evaluation.criteria.hasUpper && evaluation.criteria.hasLower
                        ? '#16a34a'
                        : '#64748b',
                  }}
                >
                  {evaluation.criteria.hasUpper && evaluation.criteria.hasLower ? (
                    <Check size={11} />
                  ) : (
                    <span>•</span>
                  )}
                  Upper & lower
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color: evaluation.criteria.hasDigit ? '#16a34a' : '#64748b',
                  }}
                >
                  {evaluation.criteria.hasDigit ? <Check size={11} /> : <span>•</span>}
                  Number (0–9)
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color: evaluation.criteria.hasSpecial ? '#16a34a' : '#64748b',
                  }}
                >
                  {evaluation.criteria.hasSpecial ? <Check size={11} /> : <span>•</span>}
                  Special symbol
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color:
                      evaluation.criteria.noUsername &&
                      evaluation.criteria.noEmail &&
                      evaluation.criteria.noBreach
                        ? '#16a34a'
                        : '#64748b',
                  }}
                >
                  {evaluation.criteria.noUsername &&
                  evaluation.criteria.noEmail &&
                  evaluation.criteria.noBreach ? (
                    <Check size={11} />
                  ) : (
                    <span>•</span>
                  )}
                  Unique & safe
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    color:
                      confirmPassword &&
                      password === confirmPassword
                        ? '#16a34a'
                        : '#64748b',
                  }}
                >
                  {confirmPassword && password === confirmPassword ? (
                    <Check size={11} />
                  ) : (
                    <span>•</span>
                  )}
                  Passwords match
                </div>
              </div>
            </div>
  );
}
