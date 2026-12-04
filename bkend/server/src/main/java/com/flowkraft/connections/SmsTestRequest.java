package com.flowkraft.connections;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/connections/{connectionId}/test-sms}: the numbers to send the test SMS between, and
 * the report whose settings hold the Twilio account.
 *
 * @param fromNumber the sending number
 * @param toNumber   the receiving number
 * @param reportId   the report whose settings are used; absent: {@code burst}
 */
public record SmsTestRequest(@Nullable String fromNumber, @Nullable String toNumber, @Nullable String reportId) {
}
