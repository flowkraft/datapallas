package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

/** Which of a machine's containers are this installation's services. */
public class ServicesManagerTest {

	@Test
	public void theServicesAreTheContainersStartedFromTheInstallationsFolder() {
		String containers = "dp-northwind-postgres|Up 2 hours (healthy)|/opt/DataPallas/db/docker-compose.yml\n"
				+ "grails-playground|Up 3 seconds|/opt/DataPallas/_apps/flowkraft/grails-playground/docker-compose.yml\n"
				+ "another-grails|Up 3 days|/opt/DataPallas-old/_apps/flowkraft/grails-playground/docker-compose.yml\n"
				+ "by-hand|Up 5 minutes|\n";

		assertEquals("[{name=dp-northwind-postgres, status=Up 2 hours (healthy)}, {name=grails-playground, status=Up 3 seconds}]",
				ServicesManager.startedFrom("/opt/DataPallas", containers).toString());
	}

	@Test
	public void aWindowsFolderIsTheSameFolderInAnyCase() {
		assertEquals("[{name=dp-cache-redis, status=Up 1 second}]", ServicesManager.startedFrom("c:\\DataPallas",
				"dp-cache-redis|Up 1 second|C:\\DataPallas\\db\\docker-compose.yml\r\n").toString());
	}
}
