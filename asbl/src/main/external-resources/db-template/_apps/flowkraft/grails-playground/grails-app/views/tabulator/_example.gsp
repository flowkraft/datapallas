<%@ page import="flowkraft.frend.RbUtils" %>
<div class="example-card" id="example-${id}">
    <h6 class="example-title">${title}</h6>
    <p class="example-desc">${desc}</p>
    <g:if test="${buttons}">
        <div class="flex flex-wrap gap-2 mb-3">
            <g:each in="${buttons}" var="button"><button id="${button.id}" class="btn btn-outline btn-sm">${button.text}</button></g:each>
        </div>
    </g:if>
    <div class="${id.startsWith('movableRowsBetween') ? 'side-by-side' : ''}">
    <div><rb-tabulator
        id="rb-${id}"
        report-id="tab-examples"
        component-id="${id}"
        api-base-url="${RbUtils.apiBaseUrl}"
        embed-token="${RbUtils.embedToken('tab-examples')}"
        ${theme ? 'theme="' + theme + '"' : ''}
    ></rb-tabulator></div>
    <g:if test="${id == 'movableRowsBetweenTables'}">
        <div>
            <rb-tabulator
                id="receiver"
                report-id="tab-examples"
                component-id="movableRowsBetweenTablesReceiver"
                api-base-url="${RbUtils.apiBaseUrl}"
                embed-token="${RbUtils.embedToken('tab-examples')}"
            ></rb-tabulator>
        </div>
    </g:if>
    <g:if test="${id == 'movableRowsBetweenElements'}">
        <ul id="drop-element"></ul>
    </g:if>
    </div>
</div>
