package com.flowkraft.contracts.rest

import java.lang.reflect.AccessibleObject
import java.lang.reflect.Method

import org.aopalliance.intercept.MethodInvocation
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.authorization.AuthorizationResult
import org.springframework.security.authorization.method.PreAuthorizeAuthorizationManager
import org.springframework.security.core.Authentication
import org.springframework.security.core.authority.SimpleGrantedAuthority

import com.flowkraft.iam.Role
import com.flowkraft.security.MachineTokens

/**
 * Who a door admits, asked of {@link PreAuthorizeAuthorizationManager}: the component Spring's method security asks at
 * run time, about the real controller method and so its real {@code @PreAuthorize}, for a person holding the
 * authorities {@code IamUserDetailsService} grants (their own role and every weaker one).
 *
 * <p>Chosen over a request per role and door: the same decision by the same class, for every door at once, with no
 * door's handler run (many write). The paths {@code SecurityConfig} opens before method security is reached are read
 * from its text instead ({@code RolesSpec}), since they carry no annotation to ask about.
 */
final class DoorKeeper {

	/** No annotation: the door is decided by SecurityConfig, or by a data check inside the handler. */
	static final String NO_ANNOTATION = '(none)'

	/**
	 * How rest/roles.txt marks a door a portal's machine token also opens ({@code ... or hasRole('EMBED_ISSUER')}):
	 * the weakest person role, then this.
	 */
	static final String EMBED_ISSUER_TOO = " + ${MachineTokens.EMBED_ISSUER}"

	/** The four roles somebody signs in as; PLATFORM_ADMIN is not one of them. */
	static final List<Role> SIGN_IN_ROLES = [Role.ADMIN, Role.REPORT_AUTHOR, Role.JOB_OPERATOR, Role.DASHBOARD_VIEWER]

	/**
	 * The target of every invocation asked about. A bare object rather than the controller or a mock of it: the manager
	 * asks the target's class for the most specific version of the method, and a class that does not declare it leaves
	 * the real one, parameter annotations and all (a mock's generated override loses the {@code @P} names the
	 * expressions use). Nothing is ever called on it.
	 */
	private static final Object NEVER_INVOKED = new Object()

	private DoorKeeper() {
	}

	/** The effective {@code @PreAuthorize} expression of an endpoint (the method's, else its class's), or null. */
	static String expressionOf(RegisteredEndpoint endpoint) {
		PreAuthorize rule = AnnotatedElementUtils.findMergedAnnotation(endpoint.method(), PreAuthorize) ?:
				AnnotatedElementUtils.findMergedAnnotation(endpoint.controller(), PreAuthorize)
		rule?.value()
	}

	/**
	 * The weakest role an endpoint admits, as {@code rest/roles.txt} names it. Strict: an expression of a shape not
	 * seen before fails rather than being guessed at, since a guess would write a wrong decision into the file.
	 */
	static String roleOf(RegisteredEndpoint endpoint) {
		String expression = expressionOf(endpoint)
		if (expression == null) {
			return NO_ANNOTATION
		}
		Role plain = Role.values().find { Role role -> expression == "hasRole('${role.name()}')" }
		if (plain != null) {
			return plain.name()
		}
		Role withPortals = Role.values().find { Role role ->
			expression == "hasRole('${role.name()}') or hasRole('${MachineTokens.EMBED_ISSUER}')"
		}
		if (withPortals != null) {
			return withPortals.name() + EMBED_ISSUER_TOO
		}
		throw new AssertionError("unrecognised @PreAuthorize on ${endpoint.method()}: $expression; "
				+ 'teach DoorKeeper.roleOf what it means first')
	}

	static String line(RegisteredEndpoint endpoint) {
		"${endpoint.key()} -> ${roleOf(endpoint)}"
	}

	/** Whether the door admits someone holding {@code who}, with no arguments or the ones given. */
	static boolean admits(RegisteredEndpoint endpoint, Role who, Object[] arguments = null) {
		Method method = endpoint.method()
		AuthorizationResult result = new PreAuthorizeAuthorizationManager().authorize(
				{ -> authenticationFor(who) }, invocationOf(method, arguments ?: new Object[method.parameterCount]))
		result != null && result.granted
	}

	/** The sign-in roles a door admits, strongest first. */
	static List<Role> admittedTo(RegisteredEndpoint endpoint) {
		SIGN_IN_ROLES.findAll { Role who -> admits(endpoint, who) }
	}

	/** Whether the door admits a machine token holding only {@code EMBED_ISSUER}, a portal's. */
	static boolean admitsEmbedIssuer(RegisteredEndpoint endpoint) {
		Method method = endpoint.method()
		AuthorizationResult result = new PreAuthorizeAuthorizationManager().authorize({ ->
			new UsernamePasswordAuthenticationToken('a-portal', null,
					MachineTokens.authoritiesOf(MachineTokens.EMBED_ISSUER))
		}, invocationOf(method, new Object[method.parameterCount]))
		result != null && result.granted
	}

	/** The role names a person holding {@code role} has: their own and every weaker one. */
	static List<String> heldBy(Role role) {
		Role.values().findAll { Role weaker -> weaker != Role.PLATFORM_ADMIN && role.includes(weaker) }*.name()
	}

	private static Authentication authenticationFor(Role held) {
		new UsernamePasswordAuthenticationToken('someone', null,
				heldBy(held).collect { String name -> new SimpleGrantedAuthority(Role.valueOf(name).authority()) })
	}

	private static MethodInvocation invocationOf(Method method, Object[] arguments) {
		new MethodInvocation() {

			@Override
			Method getMethod() {
				method
			}

			@Override
			Object[] getArguments() {
				arguments
			}

			@Override
			Object getThis() {
				NEVER_INVOKED
			}

			@Override
			AccessibleObject getStaticPart() {
				method
			}

			@Override
			Object proceed() {
				throw new UnsupportedOperationException('this invocation exists to be authorised, never to be run')
			}
		}
	}
}
