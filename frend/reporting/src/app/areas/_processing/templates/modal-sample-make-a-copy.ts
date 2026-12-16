export const modalSampleMakeACopyTemplate = `@if (sampleCopy) {
<dp-dialog
  [header]="'Make a Copy of ' + sampleCopy.sample.name"
  [visible]="true"
  (visibleChange)="!$event && doCloseSampleMakeACopy()"
  [style]="{width: '800px'}"
>
  <div class="space-y-4" style="margin: 35px;">
    <p>
      A new report with everything this sample has (its settings, data source, scripts and template), ready to
      change. The sample stays as it is.
    </p>

    <div style="display:grid;grid-template-columns:repeat(12,1fr);gap:1rem">
      <div style="grid-column:span 2">
        {{ 'AREAS.CONFIGURATION-TEMPLATES.MODAL-CONF-TEMPLATE.NAME' | translate }}
      </div>

      <div style="grid-column:span 10">
        <input
          type="text"
          class="input w-full"
          id="sampleCopyName"
          [(ngModel)]="sampleCopy.name"
          autofocus
          required
        />
        <div id="sampleCopyFolder" class="text-xs mt-1" style="color: #777;">./config/reports/{{ sampleCopyFolderName() }}/settings.xml</div>
      </div>
    </div>
  </div>

  <div ngProjectAs="[footer]">
    <span>
      @if (sampleCopyExists()) {
        <span id="sampleCopyAlreadyExists" style="font-size: 9px" class="badge badge-warning">{{
          'AREAS.CONFIGURATION-TEMPLATES.MODAL-CONF-TEMPLATE.FILE-ALREADY-EXISTS' | translate }}</span>
      }&nbsp;
    </span>
    <button
      id="btnSampleMakeACopyConfirm"
      class="btn btn-outline btn-primary"
      type="button"
      (click)="doConfirmSampleMakeACopy()"
      [disabled]="!sampleCopyFolderName() || sampleCopyExists() || sampleCopy.busy"
    >
      Make a Copy &amp; Continue Configuration
    </button>
    <button id="btnSampleMakeACopyCancel" class="btn btn-ghost" type="button" (click)="doCloseSampleMakeACopy()">
      {{ 'BUTTONS.CANCEL' | translate }}
    </button>
  </div>
</dp-dialog>
}
`;
