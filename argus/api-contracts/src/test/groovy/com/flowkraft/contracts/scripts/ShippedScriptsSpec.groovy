package com.flowkraft.contracts.scripts

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.common.SourceText

import com.sourcekraft.documentburster.scripting.Scripting

import spock.lang.Shared
import spock.lang.Specification

/**
 * The scripts customers keep across versions (protected area 1, the section "NO BACKWARD COMPATIBILITY"): every
 * shipped script compiles, names only {@code ctx} members that exist, as do the AI prompts; the {@code ctx} members
 * against {@code scripts/ctx.txt} and the lifecycle script names against {@code scripts/lifecycle.txt}. A change to
 * either fails with the updater rule a meant change needs. Needs no server; nothing a script does runs.
 */
class ShippedScriptsSpec extends Specification {

	static final String TEST = 'scripts/ShippedScriptsSpec'

	static final String MIGRATE = ('If the change is meant, the updater must carry customers\' scripts across: add the rule to '
			+ "migrateScriptFile in ${ShippedScripts.UPDATER}, update the shipped files and the contract in the same commit; "
			+ 'otherwise undo the change. '
			+ 'AI agents: stop here and show the owner this message; '
			+ 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).')

	@Shared
	ContractFile ctxContract = ContractFile.of('scripts/ctx.txt')

	@Shared
	ContractFile lifecycleContract = ContractFile.of('scripts/lifecycle.txt')

	@Shared
	List<String> ctxDeclared = ShippedScripts.ctxLines()

	@Shared
	List<String> lifecycleDeclared = ShippedScripts.lifecycleLines()

	@Shared
	Set<String> ctxNames = ShippedScripts.ctxNames()

	def "the shipped script #file compiles"() {
		given: "the script as shipped"
		String code = ShippedScripts.textOf(file)

		when: "Groovy compiles it as the server does (nothing runs)"
		String error = compileErrorOf(file, code)
		String departure = KnownDepartures.reasonFor(TEST, file)

		then: "it compiles, or departs as common/known-departures.json says"
		if (departure == null) {
			assert error == null, "$file does not compile:\n$error"
		} else {
			assert error != null, "$file compiles now: remove its entry from contracts/common/known-departures.json."
		}

		where:
		file << ShippedScripts.scripts()
	}

	def "#file names only ctx members the scripts get"() {
		when: "its ctx names are looked up on BurstingContext"
		Set<String> unknown = ShippedScripts.ctxNamesIn(file) - ctxNames
		String departure = KnownDepartures.reasonFor(TEST, file)

		then: "each one is there, or the file departs as common/known-departures.json says"
		if (departure == null) {
			assert unknown.isEmpty(), "$file uses ctx.${unknown.join(', ctx.')}, which BurstingContext has not.\n$MIGRATE"
		} else {
			assert !unknown.isEmpty(), "$file no longer departs: remove its entry from contracts/common/known-departures.json."
		}

		where:
		file << (ShippedScripts.scripts() + ShippedScripts.prompts()).findAll { String file ->
			!ShippedScripts.ctxNamesIn(file).isEmpty()
		}
	}

	def "ctx has #line, and scripts/ctx.txt writes it so"() {
		when: "the file is searched for the member"
		boolean written = ctxContract.has(line)

		then: "it is there, exactly"
		assert written, ctxContract.differs(line, false, ctxDeclared) + '\n' + MIGRATE

		where:
		line << ctxDeclared
	}

	def "#line, as scripts/ctx.txt writes it, is a member of ctx"() {
		when: "ctx's members are searched for it"
		boolean declared = ctxDeclared.contains(line)

		then: "ctx has exactly that"
		assert declared, ctxContract.differs(line, true, ctxDeclared) + '\n' + MIGRATE

		where:
		line << ctxContract.lines()
	}

	def "the lifecycle script #line is in scripts/lifecycle.txt"() {
		when: "the file is searched for the script"
		boolean written = lifecycleContract.has(line)

		then: "it is there, exactly"
		assert written, lifecycleContract.differs(line, false, lifecycleDeclared) + '\n' + MIGRATE

		where:
		line << lifecycleDeclared
	}

	def "#line, as scripts/lifecycle.txt writes it, is a lifecycle script of the code"() {
		when: "the code's lifecycle scripts are searched for it"
		boolean declared = lifecycleDeclared.contains(line)

		then: "the code has exactly that"
		assert declared, lifecycleContract.differs(line, true, lifecycleDeclared) + '\n' + MIGRATE

		where:
		line << lifecycleContract.lines()
	}

	def "the lifecycle script #script ships"() {
		when: "scripts/burst and its internal folder are searched for it"
		String shipped = ShippedScripts.shippedFileOf(script)

		then: "one of them has it"
		assert shipped != null, "$script is a lifecycle script and no installation has it under scripts/burst."

		where:
		script << ShippedScripts.lifecycleLines().collect { String line -> line.split(/ \| /)[1] }.unique()
	}

	def "the updater has #rule, the rule the failures name"() {
		when: "the updater is read"
		boolean has = SourceText.of(ShippedScripts.UPDATER).contains("$rule(")

		then: "the rule is there"
		assert has, "${ShippedScripts.UPDATER} has no $rule any more: name its successor in the specs' messages."

		where:
		rule << ['migrateScriptFile', 'migrateSettingsFile']
	}

	/** A data script is compiled on DataScript with the common imports, as the server runs it; any other as written. */
	private static String compileErrorOf(String file, String code) {
		try {
			GroovyShell shell = ShippedScripts.isDataScript(file)
					? new GroovyShell(Scripting.classLoader, Scripting.dataScriptConfiguration())
					: new GroovyShell(ShippedScriptsSpec.classLoader)
			shell.parse(code, 'ShippedScript')
			null
		} catch (Exception e) {
			e.message
		}
	}
}
