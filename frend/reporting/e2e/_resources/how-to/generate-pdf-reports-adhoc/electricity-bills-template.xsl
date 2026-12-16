<?xml version="1.0" encoding="UTF-8"?>
<fo:root xmlns:fo="http://www.w3.org/1999/XSL/Format" font-family="Helvetica" font-size="9.5pt" color="#222222">
  <fo:layout-master-set>
    <fo:simple-page-master master-name="A4"
      page-height="29.7cm"
      page-width="21cm"
      margin-top="1.2cm"
      margin-bottom="1.2cm"
      margin-left="1.6cm"
      margin-right="1.6cm">
      <fo:region-body/>
    </fo:simple-page-master>
  </fo:layout-master-set>
  <fo:page-sequence master-reference="A4">
    <fo:flow flow-name="xsl-region-body">

      <!-- Supplier band across the top -->
      <fo:table table-layout="fixed" width="100%">
        <fo:table-column column-width="60%"/>
        <fo:table-column column-width="40%"/>
        <fo:table-body>
          <fo:table-row background-color="#0f5257" color="#ffffff">
            <fo:table-cell padding="12pt">
              <fo:block font-size="18pt" font-weight="bold">Lumen Valley Energy</fo:block>
              <fo:block font-size="8.5pt" space-before="2pt">help@lumenvalley.example · lumenvalley.example</fo:block>
            </fo:table-cell>
            <fo:table-cell padding="12pt" display-align="center">
              <fo:block text-align="right" font-size="14pt" font-weight="bold">Electricity bill</fo:block>
              <fo:block text-align="right" font-size="9pt">${BillNumber!?xml}</fo:block>
            </fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- The customer on the left, the amount due on the right -->
      <fo:table table-layout="fixed" width="100%" space-before="18pt">
        <fo:table-column column-width="55%"/>
        <fo:table-column column-width="45%"/>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell padding-right="14pt">
              <fo:block font-size="8pt" font-weight="bold" color="#0f5257">SUPPLY ADDRESS</fo:block>
              <fo:block font-size="13pt" font-weight="bold" space-before="4pt">${CustomerName!?xml}</fo:block>
              <fo:block space-before="2pt">${SupplyAddress!?xml}</fo:block>
            </fo:table-cell>
            <fo:table-cell background-color="#e6f2f0" border="1.5pt solid #0f5257" padding="12pt">
              <fo:block font-size="8pt" font-weight="bold" color="#0f5257">AMOUNT DUE</fo:block>
              <fo:block font-size="28pt" font-weight="bold" color="#0f5257" space-before="2pt">£${Total!}</fo:block>
              <fo:block space-before="2pt">Please pay by <fo:inline font-weight="bold">${DueDate!}</fo:inline></fo:block>
            </fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Account summary -->
      <fo:block space-before="20pt" font-size="11pt" font-weight="bold" color="#0f5257">Your account</fo:block>
      <fo:table table-layout="fixed" width="100%" space-before="4pt" border-top="0.5pt solid #b7d3cf">
        <fo:table-column column-width="22%"/>
        <fo:table-column column-width="28%"/>
        <fo:table-column column-width="20%"/>
        <fo:table-column column-width="30%"/>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell padding="4pt 0"><fo:block color="#666666">Account number</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block font-weight="bold">${AccountNumber!?xml}</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block color="#666666">Bill date</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block>${BillDate!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row>
            <fo:table-cell padding="4pt 0"><fo:block color="#666666">Billing period</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block>${PeriodFrom!} to ${PeriodTo!}</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block color="#666666">Days</fo:block></fo:table-cell>
            <fo:table-cell padding="4pt 0"><fo:block>${Days!}</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Meter readings -->
      <fo:block space-before="18pt" font-size="11pt" font-weight="bold" color="#0f5257">Your meter readings</fo:block>
      <fo:table table-layout="fixed" width="100%" space-before="4pt">
        <fo:table-column column-width="25%"/>
        <fo:table-column column-width="25%"/>
        <fo:table-column column-width="25%"/>
        <fo:table-column column-width="25%"/>
        <fo:table-header>
          <fo:table-row background-color="#e6f2f0" font-weight="bold">
            <fo:table-cell padding="5pt"><fo:block>Meter</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right">Previous reading</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right">Current reading</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right">Units used</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-header>
        <fo:table-body>
          <fo:table-row border-bottom="0.5pt solid #b7d3cf">
            <fo:table-cell padding="5pt"><fo:block>${MeterNumber!?xml}</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right">${PreviousReading!}</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right">${CurrentReading!}</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt"><fo:block text-align="right" font-weight="bold">${UnitsUsed!} kWh</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>
      <fo:block space-before="4pt" color="#666666">You used ${DailyAverage!} kWh a day on average.</fo:block>

      <!-- Charges, each with how it is calculated -->
      <fo:block space-before="18pt" font-size="11pt" font-weight="bold" color="#0f5257">Your charges</fo:block>
      <fo:table table-layout="fixed" width="100%" space-before="4pt">
        <fo:table-column column-width="30%"/>
        <fo:table-column column-width="50%"/>
        <fo:table-column column-width="20%"/>
        <fo:table-body>
          <fo:table-row border-bottom="0.5pt solid #b7d3cf">
            <fo:table-cell padding="5pt 0"><fo:block>Energy</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block color="#666666">${UnitsUsed!} kWh × £${UnitRate!} per kWh</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block text-align="right">£${EnergyCharge!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row border-bottom="0.5pt solid #b7d3cf">
            <fo:table-cell padding="5pt 0"><fo:block>Standing charge</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block color="#666666">${Days!} days × £${StandingCharge!} per day</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block text-align="right">£${StandingTotal!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row>
            <fo:table-cell padding="5pt 0"><fo:block>Subtotal</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block/></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block text-align="right">£${Subtotal!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row>
            <fo:table-cell padding="5pt 0"><fo:block>VAT</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block color="#666666">${VatRate!}% of £${Subtotal!}</fo:block></fo:table-cell>
            <fo:table-cell padding="5pt 0"><fo:block text-align="right">£${Vat!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row font-weight="bold" font-size="11pt" color="#0f5257">
            <fo:table-cell padding="6pt 0" border-top="1.5pt solid #0f5257"><fo:block>Total to pay</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt 0" border-top="1.5pt solid #0f5257"><fo:block/></fo:table-cell>
            <fo:table-cell padding="6pt 0" border-top="1.5pt solid #0f5257"><fo:block text-align="right">£${Total!}</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Tear-off payment slip under a dashed line -->
      <fo:block space-before="46pt" border-top="1pt dashed #888888" padding-top="3pt" font-size="7.5pt" color="#888888" text-align="center">
        Detach here and return this slip with your payment
      </fo:block>
      <fo:table table-layout="fixed" width="100%" space-before="10pt" border="1pt solid #0f5257" border-collapse="separate">
        <fo:table-column column-width="40%"/>
        <fo:table-column column-width="20%"/>
        <fo:table-column column-width="20%"/>
        <fo:table-column column-width="20%"/>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell padding="8pt" number-rows-spanned="2" background-color="#e6f2f0">
              <fo:block font-weight="bold" color="#0f5257">Lumen Valley Energy</fo:block>
              <fo:block font-size="8pt" space-before="2pt">Payment slip for ${CustomerName!?xml}</fo:block>
              <fo:block font-size="8pt">Pay online at lumenvalley.example/pay</fo:block>
            </fo:table-cell>
            <fo:table-cell padding="8pt 8pt 2pt 8pt"><fo:block font-size="7.5pt" color="#666666">Account number</fo:block></fo:table-cell>
            <fo:table-cell padding="8pt 8pt 2pt 8pt"><fo:block font-size="7.5pt" color="#666666">Due date</fo:block></fo:table-cell>
            <fo:table-cell padding="8pt 8pt 2pt 8pt"><fo:block font-size="7.5pt" color="#666666" text-align="right">Amount due</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row>
            <fo:table-cell padding="0 8pt 8pt 8pt"><fo:block font-weight="bold">${AccountNumber!?xml}</fo:block></fo:table-cell>
            <fo:table-cell padding="0 8pt 8pt 8pt"><fo:block font-weight="bold">${DueDate!}</fo:block></fo:table-cell>
            <fo:table-cell padding="0 8pt 8pt 8pt"><fo:block font-weight="bold" text-align="right">£${Total!}</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

    </fo:flow>
  </fo:page-sequence>
</fo:root>
