package com.flowkraft.reporting.dsl.common;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * On a keyword of a DSL (a setter of its {@code *OptionsScript}): what it takes, where the type of its argument does not say it.
 * {@link DslWords} reads it, so the parser and {@link DslCheck} have one list of words.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface Takes {

	/** What it takes, written as {@code dsl/widget-words.txt} writes it: {@code 'asc' 'desc'}, or {@code 1..} for a whole number. */
	String value() default "";

	/** The places of {@code dsl/widget-words.txt} that say it. */
	String[] listed() default {};

	/** It takes the names of columns; a block then has a line for each column, and each takes what is listed. */
	boolean columns() default false;

	/** A column named here may be gone from the data: that changes nothing in the picture. */
	boolean mayBeGone() default false;

	/** The class whose keywords stand in its block. */
	Class<?> block() default void.class;

	/** Words of the block that people know from elsewhere, each with what is written here: {@code "title: label '...'"}. */
	String[] instead() default {};
}
