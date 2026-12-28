package com.flowkraft

/**
 * DataPallas at this app's own address (DatapallasController). Of the DataPallas API only the reports: an embed
 * token opens nothing else. In a file of its own, so an app that brings its own UrlMappings keeps these.
 */
class DatapallasUrlMappings {

    static mappings = {
        "/rb-webcomponents/$path**"(controller: 'datapallas', action: 'webComponents')
        "/api/dp/reports/$path**"(controller: 'datapallas', action: 'reports')
    }
}
