package com.flowkraft.security;

import java.util.regex.Pattern;

/**
 * What a stored secret looks like on its way to a screen: masked, unless it is not a secret at all.
 *
 * <p>Two kinds of value are not: a reference such as {@code ${smtp_password}}, which names where the
 * secret is kept rather than being it, and the placeholder text the product itself ships in an empty
 * settings file ("From Email Password", the same default the application's forms use). Every other
 * non-empty value is masked, whatever it looks like: a password may well contain spaces.
 *
 * <p>Saving the mask back keeps the stored value (the controllers check for it), so a masked field
 * that nobody touched changes nothing.
 */
public final class SecretMask {

	public static final String MASK = "******";

	/** The placeholder shipped in config/burst/settings.xml, not a secret anybody chose. */
	static final String SHIPPED_PLACEHOLDER = "From Email Password";

	/** The whole value is one reference: ${name}. */
	private static final Pattern REFERENCE = Pattern.compile("\\$\\{[^${}]+\\}");

	private SecretMask() {
	}

	/** The value as it may be shown: null and "" as they are, a reference or the placeholder as is, else the mask. */
	public static String of(String value) {
		if (value == null || value.isEmpty())
			return value;
		if (REFERENCE.matcher(value.trim()).matches() || SHIPPED_PLACEHOLDER.equals(value))
			return value;
		return MASK;
	}
}
