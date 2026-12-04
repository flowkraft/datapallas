package com.flowkraft.system.dtos;

/**
 * The body of {@code POST /api/system/update/apply}.
 *
 * @param jobFilePath the updater's job file, relative to the installation
 */
public record UpdateRequestDto(String jobFilePath) {
}
