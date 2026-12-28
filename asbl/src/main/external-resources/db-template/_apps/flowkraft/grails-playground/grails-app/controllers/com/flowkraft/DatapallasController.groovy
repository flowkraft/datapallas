package com.flowkraft

import flowkraft.frend.RbUtils

/**
 * DataPallas at this app's own address: the script of the web components and the reports they show.
 *
 * The browser asks this app, and this app asks DataPallas. So the pages work at whatever address this app is
 * opened, http://localhost:8400 or https://portal.acme.com, with nothing to configure, and a visitor's browser
 * never has to reach DataPallas.
 *
 * Of the visitor's request only the headers below go along: the embed token decides what may be read, exactly as
 * if the browser had asked DataPallas. This app's own token (DATAPALLAS_TOKEN) never does, and no cookie either.
 */
class DatapallasController {

    static allowedMethods = [webComponents: 'GET', reports: ['GET', 'POST']]

    private static final List<String> REQUEST_HEADERS =
            ['X-Embed-Token', 'Content-Type', 'Accept', 'If-None-Match', 'If-Modified-Since']
    private static final List<String> RESPONSE_HEADERS = ['Cache-Control', 'ETag', 'Last-Modified']

    /** /rb-webcomponents/** */
    def webComponents() {
        passOn('/rb-webcomponents')
    }

    /** /api/dp/reports/** */
    def reports() {
        passOn('/api/reports')
    }

    private void passOn(String folder) {
        String path = params.path.toString().split('/').collect { String part ->
            URLEncoder.encode(part, 'UTF-8').replace('+', '%20')
        }.join('/')
        String query = request.queryString ? "?${request.queryString}" : ''
        Map<String, String> headers = REQUEST_HEADERS.collectEntries { String name -> [name, request.getHeader(name)] }
        byte[] body = request.method == 'POST' ? request.inputStream.bytes : null

        HttpURLConnection answer
        try {
            answer = RbUtils.askDataPallas(request.method, "${folder}/${path}${query}", headers, body)
        } catch (IOException e) {
            log.warn("DataPallas did not answer: ${e.message}")
            render(status: 502, contentType: 'text/plain', text: 'DataPallas did not answer')
            return
        }

        RESPONSE_HEADERS.each { String name ->
            String value = answer.getHeaderField(name)
            if (value) response.setHeader(name, value)
        }
        InputStream content = answer.responseCode < 400 ? answer.inputStream : answer.errorStream
        if (answer.responseCode == 304 || content == null) {
            render(status: answer.responseCode)
            return
        }
        content.withCloseable {
            render(status: answer.responseCode, file: it, contentType: answer.contentType ?: 'application/octet-stream')
        }
    }
}
