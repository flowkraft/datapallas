package com.flowkraft.embed;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;

import java.lang.reflect.Field;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.TestingAuthenticationToken;

/** DELETE /api/embed/share-link/{id}: the caller's name and whether they administer go to the store. */
class EmbedControllerRevokeTest {

	private ShareTokenService links;
	private EmbedController controller;

	@BeforeEach
	void setUp() throws Exception {
		links = mock(ShareTokenService.class);
		controller = new EmbedController();
		Field f = EmbedController.class.getDeclaredField("shareTokenService");
		f.setAccessible(true);
		f.set(controller, links);
	}

	@Test
	void anAuthorRevokesTheirOwnLink() {
		when(links.revoke(7, "ann", false)).thenReturn(ShareTokenService.Revocation.REVOKED);
		assertEquals(200, controller.revokeShareLink(7, author("ann")).getStatusCode().value());
	}

	@Test
	void anotherAuthorsLinkIsRefused() {
		when(links.revoke(7, "bob", false)).thenReturn(ShareTokenService.Revocation.NOT_YOURS);
		assertEquals(403, controller.revokeShareLink(7, author("bob")).getStatusCode().value());
		verify(links, never()).revoke(anyLong());
	}

	@Test
	void anAdministratorIsToldSoToTheStore() {
		when(links.revoke(anyLong(), anyString(), anyBoolean())).thenReturn(ShareTokenService.Revocation.NOT_YOURS);
		when(links.revoke(7, "root", true)).thenReturn(ShareTokenService.Revocation.REVOKED);
		assertEquals(200, controller.revokeShareLink(7,
				new TestingAuthenticationToken("root", null, "ROLE_ADMIN")).getStatusCode().value());
	}

	@Test
	void aLinkThatIsNotThereIsNotFound() {
		when(links.revoke(9, "ann", false)).thenReturn(ShareTokenService.Revocation.NO_SUCH_LINK);
		assertEquals(404, controller.revokeShareLink(9, author("ann")).getStatusCode().value());
	}

	private static TestingAuthenticationToken author(String name) {
		return new TestingAuthenticationToken(name, null, "ROLE_REPORT_AUTHOR");
	}
}
