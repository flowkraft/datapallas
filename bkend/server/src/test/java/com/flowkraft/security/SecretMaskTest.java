package com.flowkraft.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;

import org.junit.jupiter.api.Test;

/** Every stored secret is masked on its way to a screen, unless it is a ${...} reference. */
class SecretMaskTest {

	@Test
	void everyNonEmptySecretIsMasked() {
		for (String secret : List.of("hunter2", "ENC(abc)", "correct horse battery staple",
				"a long passphrase with spaces", "p@ss ${not-a-reference}", "${a}${b}", "secret${x}", " ",
				"from email password"))
			assertEquals(SecretMask.MASK, SecretMask.of(secret), "'" + secret + "' is masked");
	}

	@Test
	void aReferenceIsShownAsItIs() {
		assertEquals("${smtp_password}", SecretMask.of("${smtp_password}"));
		assertEquals(" ${var3} ", SecretMask.of(" ${var3} "));
	}

	@Test
	void nothingAndTheShippedPlaceholderAreNotSecrets() {
		assertNull(SecretMask.of(null));
		assertEquals("", SecretMask.of(""));
		assertEquals("From Email Password", SecretMask.of("From Email Password"));
	}
}
