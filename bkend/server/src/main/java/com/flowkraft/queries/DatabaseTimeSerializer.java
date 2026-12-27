package com.flowkraft.queries;

import java.io.IOException;
import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;

import org.springframework.boot.jackson.JsonComponent;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonSerializer;
import com.fasterxml.jackson.databind.SerializerProvider;

/**
 * The date and time of a database, in every answer of the server: {@code 2026-03-05T14:30:00}, the clock the database holds and no time
 * zone. JDBC hands it over as a moment in the zone of this computer. Written as a moment, 14:30 becomes 22:30 on a server in California,
 * and an order made at two in the morning is one of the day before for a reader in New York.
 */
@JsonComponent
public class DatabaseTimeSerializer extends JsonSerializer<Timestamp> {

	@Override
	public void serialize(Timestamp time, JsonGenerator answer, SerializerProvider serializers) throws IOException {
		answer.writeString(DateTimeFormatter.ISO_LOCAL_DATE_TIME.format(time.toLocalDateTime()));
	}
}
