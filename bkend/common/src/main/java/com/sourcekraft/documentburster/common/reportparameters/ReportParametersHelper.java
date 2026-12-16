package com.sourcekraft.documentburster.common.reportparameters;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;

import org.codehaus.groovy.control.CompilerConfiguration;
import org.codehaus.groovy.control.customizers.ImportCustomizer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;

public class ReportParametersHelper {

	private static final Logger log = LoggerFactory.getLogger(ReportParametersHelper.class);

	private static final Set<String> JASPER_SYSTEM_PARAMS = Set.of("JASPER_REPORTS_CONTEXT", "REPORT_CONNECTION",
			"REPORT_DATA_SOURCE", "REPORT_LOCALE", "REPORT_TIME_ZONE", "REPORT_VIRTUALIZER", "REPORT_CLASS_LOADER",
			"REPORT_URL_HANDLER_FACTORY", "REPORT_FILE_RESOLVER", "REPORT_FORMAT_FACTORY", "REPORT_PARAMETERS_MAP",
			"REPORT_SCRIPTLET", "IS_IGNORE_PAGINATION", "REPORT_MAX_COUNT", "REPORT_TEMPLATES", "SORT_FIELDS",
			"FILTER");

	public static List<ReportParameter> parseJrxmlParameters(String jrxmlContent) {
		List<ReportParameter> params = new ArrayList<>();
		try {
			DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
			factory.setNamespaceAware(false);
			// Classic JRXML of the JasperReports 1.x/2.x era starts with
			// <!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "...jasperreport.dtd">.
			// Rejecting every DOCTYPE left those reports without a parameter form. The DOCTYPE is
			// accepted, but nothing is ever loaded from outside the file (no DTD download, no
			// external entities, no XInclude) and the JDK's secure-processing limits apply.
			factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
			factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
			factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
			factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
			factory.setXIncludeAware(false);
			factory.setExpandEntityReferences(false);
			DocumentBuilder builder = factory.newDocumentBuilder();
			Document doc = builder.parse(new ByteArrayInputStream(jrxmlContent.getBytes(StandardCharsets.UTF_8)));

			NodeList paramNodes = doc.getElementsByTagName("parameter");
			for (int i = 0; i < paramNodes.getLength(); i++) {
				Element paramEl = (Element) paramNodes.item(i);

				String name = paramEl.getAttribute("name");
				String className = paramEl.getAttribute("class");
				if (className == null || className.isEmpty()) {
					className = "java.lang.String";
				}

				// Skip system parameters
				if (JASPER_SYSTEM_PARAMS.contains(name) || name.startsWith("NET_SF_JASPERREPORTS_")) {
					continue;
				}

				// Skip parameters marked as not for prompting (prompting is the default). Classic
				// JRXML (JasperReports 6 and earlier) writes isForPrompting="false"; JasperReports 7
				// renamed the attribute to forPrompting="false". Missing the new name put
				// SUBREPORT_DIR into the form, and its default text then overrode the report folder.
				if ("false".equalsIgnoreCase(paramEl.getAttribute("isForPrompting"))
						|| "false".equalsIgnoreCase(paramEl.getAttribute("forPrompting"))) {
					continue;
				}

				ReportParameter rp = new ReportParameter();
				rp.id = name;
				rp.label = name;
				rp.type = mapJavaClassToParamType(className);

				// Extract default value from <defaultValueExpression>
				NodeList defaultExpNodes = paramEl.getElementsByTagName("defaultValueExpression");
				if (defaultExpNodes.getLength() > 0) {
					String defaultText = defaultExpNodes.item(0).getTextContent();
					if (defaultText != null) {
						rp.defaultValue = defaultText.trim();
					}
				}

				// Extract description from <parameterDescription>
				NodeList descNodes = paramEl.getElementsByTagName("parameterDescription");
				if (descNodes.getLength() > 0) {
					String desc = descNodes.item(0).getTextContent();
					if (desc != null && !desc.isBlank()) {
						rp.label = desc.trim();
					}
				}

				params.add(rp);
			}
		} catch (Exception e) {
			log.warn("Failed to parse .jrxml parameters via XML parser, returning empty list", e);
		}
		return params;
	}

	/** A JRXML parameter's Java class as the parameters DSL's type word. */
	private static String mapJavaClassToParamType(String className) {
		if (className == null)
			return "string";
		switch (className) {
			case "java.lang.Integer":
			case "java.lang.Long":
			case "java.lang.Short":
				return "integer";
			case "java.lang.Double":
			case "java.lang.Float":
			case "java.math.BigDecimal":
				return "decimal";
			case "java.lang.Boolean":
				return "boolean";
			case "java.util.Date":
			case "java.sql.Date":
				return "date";
			case "java.sql.Timestamp":
				return "datetime";
			default:
				return "string";
		}
	}

	/**
	 * {@code type 'loop-multiple-rows'} at the {@code reportParameters} level: the values come as rows, one per
	 * document (a CSV whose header is the parameters' ids), and the data script reads them as {@code paramRows}.
	 */
	public static final String LOOP_MULTIPLE_ROWS = "loop-multiple-rows";

	/** A parameters spec: its {@code type} (null when it writes none) and its parameters. */
	public static final class Spec {
		public final String type;
		public final List<ReportParameter> parameters;

		Spec(String type, List<ReportParameter> parameters) {
			this.type = type;
			this.parameters = parameters;
		}

		public boolean loopsMultipleRows() {
			return LOOP_MULTIPLE_ROWS.equals(type);
		}
	}

	public static List<ReportParameter> parseGroovyParametersDslCode(String groovyParametersDslCode) throws Exception {
		return parseGroovyParametersDsl(groovyParametersDslCode).parameters;
	}

	/**
	 * The spec with its {@code type} too.
	 *
	 * @throws IllegalArgumentException when the {@code type} is not {@code loop-multiple-rows}
	 */
	public static Spec parseGroovyParametersDsl(String groovyParametersDslCode) throws Exception {

		// 2) set up binding (if you still want to expose reportParametersProvided,
		// etc.)
		Binding binding = new Binding();
		binding.setVariable("reportParametersProvided", false);

		// 3) configure GroovyShell to use our ReportParametersScript as base class; java.time
		// (LocalDate.now(), ...) is there without an import line in the file
		CompilerConfiguration config = new CompilerConfiguration();
		config.setScriptBaseClass(ReportParametersScript.class.getName());
		config.addCompilationCustomizers(new ImportCustomizer().addStarImports("java.time"));

		// 4) parse + run
		// Pass the script base class's classloader as parent. Without this, under Spring Boot
		// DevTools the compiled Script1 extends a ReportParametersScript loaded by GroovyShell's
		// classloader while the cast target is loaded by RestartClassLoader → ClassCastException.
		GroovyShell shell = new GroovyShell(ReportParametersScript.class.getClassLoader(), binding, config);
		ReportParametersScript script = (ReportParametersScript) shell.parse(groovyParametersDslCode);
		script.setBinding(binding);
		script.run();

		String type = script.getParametersType();
		if (type != null && !LOOP_MULTIPLE_ROWS.equals(type))
			throw new IllegalArgumentException("reportParameters: type '" + type + "' is unknown; the one type is '"
					+ LOOP_MULTIPLE_ROWS + "'");

		List<ReportParameter> reportParameters = new ArrayList<>();
		for (Map<String, Object> paramMap : script.getParamsMetadataList()) {
			reportParameters.add(toReportParameter(paramMap));
		}
		return new Spec(type, reportParameters);
	}

	/** One parsed {@code parameter('id') { ... }} block as a ReportParameter. */
	private static ReportParameter toReportParameter(Map<String, Object> paramMap) {
		ReportParameter rp = new ReportParameter();
		rp.id = (String) paramMap.get("id");
		rp.type = (String) paramMap.get("type");
		rp.label = (String) paramMap.get("label");
		rp.description = (String) paramMap.get("description");
		rp.defaultValue = textOf(paramMap.get("defaultValue"));
		rp.required = (Boolean) paramMap.get("required");
		rp.min = paramMap.get("min");
		rp.max = paramMap.get("max");
		rp.maxLength = (Integer) paramMap.get("maxLength");
		rp.pattern = (String) paramMap.get("pattern");
		rp.control = (String) paramMap.get("control");
		rp.format = (String) paramMap.get("format");
		rp.choices = paramMap.get("choices");
		rp.searchable = (Boolean) paramMap.get("searchable");
		return rp;
	}

	/**
	 * The values a data script's {@code params} holds: each declared parameter's, typed as declared
	 * (a {@code date} a {@code LocalDate}, an {@code integer} a {@code Long}, ...), a multiselect's a
	 * list. No value is null: a parameter the request left out or empty, and a multiselect with no
	 * item or {@code *} (every value).
	 *
	 * @param declared the parameters the report declares
	 * @param sent     the request's values, as text (a list or a comma-separated text for a multiselect)
	 * @throws IllegalArgumentException when a value does not read as its declared type
	 */
	public static Map<String, Object> typedValues(List<ReportParameter> declared, Map<String, ?> sent) {
		Map<String, Object> typed = new LinkedHashMap<>();
		for (ReportParameter parameter : declared) {
			if (parameter.id == null || parameter.id.isBlank())
				continue;
			Object value = sent == null ? null : sent.get(parameter.id);
			typed.put(parameter.id, "multiselect".equals(parameter.control) ? typedItems(parameter, value)
					: typedValue(parameter, value));
		}
		return typed;
	}

	private static Object typedValue(ReportParameter parameter, Object value) {
		String text = value instanceof Collection<?> ? textOf(value) : value == null ? null : String.valueOf(value);
		return text == null || text.isEmpty() ? null : ParameterTypes.typed(parameter.id, parameter.type, text);
	}

	private static List<Object> typedItems(ReportParameter parameter, Object value) {
		Collection<?> written = value instanceof Collection<?> ? (Collection<?>) value
				: value == null ? Collections.emptyList() : Arrays.asList(String.valueOf(value).split(","));
		List<String> texts = new ArrayList<>();
		for (Object item : written) {
			String text = item == null ? "" : String.valueOf(item).trim();
			if (!text.isEmpty())
				texts.add(text);
		}
		if (texts.isEmpty() || texts.equals(List.of("*")))
			return null;
		List<Object> items = new ArrayList<>();
		for (String text : texts)
			items.add(ParameterTypes.typed(parameter.id, parameter.type, text));
		return items;
	}

	/** A default as text: a multi-select's is comma-separated, and [] is no value, not the text "[]". */
	private static String textOf(Object value) {
		if (value instanceof Collection) {
			return ((Collection<?>) value).stream().map(String::valueOf).collect(Collectors.joining(","));
		}
		return value != null ? String.valueOf(value) : null;
	}
}
