package com.sourcekraft.documentburster.common.reportparameters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * What a report's parameters are checked against once they are typed: every report's, not only a
 * dashboard's, because this is the one place a day is compared with a day.
 *
 * <p>A range written as {@code min fromDate} names another parameter, so it is checked against the
 * value that parameter was given. A day arrives here as a {@code java.time.LocalDate}, because that
 * is what {@link ParameterTypes#typed} reads a {@code date} into.
 */
public class ParameterValidatorTest {

	private final ParameterValidator validator = new ParameterValidator();

	private static ReportParameter parameter(String id, String type, Object min, Object max) {
		ReportParameter parameter = new ReportParameter();
		parameter.id = id;
		parameter.type = type;
		parameter.min = min;
		parameter.max = max;
		return parameter;
	}

	@Test
	public void aDayIsCheckedAgainstItsMinAndMax() throws Exception {

		// given a date parameter between two days
		ReportParameter to = parameter("to", "date", "2026-01-01", "2026-12-31");

		// when a day inside the range is given, then it passes
		validator.validate(to, LocalDate.parse("2026-06-30"), Map.of());

		// when a day before or after it is given, then it is refused by name
		ValidationException tooEarly = assertThrows(ValidationException.class,
				() -> validator.validate(to, LocalDate.parse("2025-12-31"), Map.of()));
		assertEquals("to must be on or after 2026-01-01", tooEarly.getMessage());

		ValidationException tooLate = assertThrows(ValidationException.class,
				() -> validator.validate(to, LocalDate.parse("2027-01-01"), Map.of()));
		assertEquals("to must be on or before 2026-12-31", tooLate.getMessage());
	}

	@Test
	public void aRangeThatNamesAnotherParameterIsCheckedAgainstTheValueThatParameterWasGiven()
			throws Exception {

		// given min fromDate in the parameters DSL: a bare name, which the DSL turns into a
		// ParamRef, so the day to compare with is the one the viewer answered for 'fromDate'
		ReportParameter to = parameter("toDate", "date", new ParamRef("fromDate"), null);
		Map<String, Object> answered = Map.of("fromDate", LocalDate.parse("2026-07-01"));

		validator.validate(to, LocalDate.parse("2026-09-30"), answered);
		validator.validate(to, LocalDate.parse("2026-07-01"), answered);

		ValidationException backwards = assertThrows(ValidationException.class,
				() -> validator.validate(to, LocalDate.parse("2026-06-30"), answered));
		assertEquals("toDate must be on or after 2026-07-01", backwards.getMessage());

		// The name is a name, not a day: with nothing answered for it there is nothing to compare
		// with, and the answer the viewer gave stands rather than being refused for a reason that
		// is not theirs.
		validator.validate(to, LocalDate.parse("2026-06-30"), Map.of());
	}

	@Test
	public void aRequiredParameterWithNoAnswerIsRefusedByName() {

		// given a required parameter
		ReportParameter from = parameter("fromDate", "date", null, null);
		from.required = true;

		// when it has no answer, then it is refused by name

		ValidationException missing = assertThrows(ValidationException.class,
				() -> validator.validate(from, null, Map.of()));
		assertEquals("fromDate is required", missing.getMessage());
	}

	/**
	 * An optional whole number the viewer left empty.
	 *
	 * <p>{@link ParameterTypes#typed} hands "no value" back as the empty text it came as, whatever
	 * type was declared, because what no value means for the query belongs to the query - a
	 * condition naming it leaves the WHERE and the answer is every row. So the empty text reaches
	 * here under a parameter declared {@code integer}, and casting it to a {@code Number} threw a
	 * ClassCastException at the viewer: not for the one card that asks, but for the whole page,
	 * because every card reads the dashboard's parameters before it reads anything else.
	 */
	@Test
	public void anOptionalWholeNumberLeftEmptyIsNothingToCheck() throws Exception {

		// given an optional whole number between 1 and 9999
		ReportParameter customerId = parameter("customerId", "integer", 1, 9999);
		customerId.required = false;

		// Nothing answered, in the two shapes that means: the empty text ParameterTypes gives
		// back, and no value at all.
		validator.validate(customerId, ParameterTypes.typed("customerId", "integer", ""), Map.of());
		validator.validate(customerId, null, Map.of());

		// And an answer is still checked, both ends of it: leaving the empty one alone is not
		// leaving the parameter unchecked.
		validator.validate(customerId, ParameterTypes.typed("customerId", "integer", "26"), Map.of());

		ValidationException tooSmall = assertThrows(ValidationException.class,
				() -> validator.validate(customerId, 0L, Map.of()));
		assertEquals("customerId is below minimum", tooSmall.getMessage());

		ValidationException tooBig = assertThrows(ValidationException.class,
				() -> validator.validate(customerId, 10_000L, Map.of()));
		assertEquals("customerId exceeds maximum", tooBig.getMessage());
	}
}
