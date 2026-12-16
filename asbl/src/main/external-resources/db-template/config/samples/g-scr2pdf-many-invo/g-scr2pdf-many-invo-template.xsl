<?xml version="1.0" encoding="UTF-8"?>
<fo:root xmlns:fo="http://www.w3.org/1999/XSL/Format" font-family="Helvetica" font-size="10pt" color="#333333">
  <fo:layout-master-set>
    <fo:simple-page-master master-name="A4"
      page-height="29.7cm"
      page-width="21cm"
      margin-top="1.5cm"
      margin-bottom="1.5cm"
      margin-left="2cm"
      margin-right="2cm">
      <fo:region-body margin-bottom="1.5cm"/>
      <fo:region-after extent="1cm"/>
    </fo:simple-page-master>
  </fo:layout-master-set>
  <fo:page-sequence master-reference="A4">

    <fo:static-content flow-name="xsl-region-after">
      <fo:block font-size="8pt" color="#888888" text-align="center" border-top="0.5pt solid #cccccc" padding-top="4pt">
        Northwind Traders · 2 Market Square, Seattle, WA 98101 · billing@northwind.example
      </fo:block>
    </fo:static-content>

    <fo:flow flow-name="xsl-region-body">

      <!-- Seller on the left, the invoice's number and dates on the right -->
      <fo:table table-layout="fixed" width="100%">
        <fo:table-column column-width="55%"/>
        <fo:table-column column-width="45%"/>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell>
              <fo:block font-size="16pt" font-weight="bold" color="#1f4e79">Northwind Traders</fo:block>
              <fo:block>2 Market Square</fo:block>
              <fo:block>Seattle, WA 98101</fo:block>
              <fo:block>billing@northwind.example</fo:block>
            </fo:table-cell>
            <fo:table-cell>
              <fo:block font-size="24pt" font-weight="bold" color="#1f4e79" text-align="right" space-after="6pt">INVOICE</fo:block>
              <fo:table table-layout="fixed" width="100%">
                <fo:table-column column-width="50%"/>
                <fo:table-column column-width="50%"/>
                <fo:table-body>
                  <fo:table-row>
                    <fo:table-cell><fo:block text-align="right" color="#666666">Invoice No.</fo:block></fo:table-cell>
                    <fo:table-cell><fo:block text-align="right" font-weight="bold">${InvoiceNumber!?xml}</fo:block></fo:table-cell>
                  </fo:table-row>
                  <fo:table-row>
                    <fo:table-cell><fo:block text-align="right" color="#666666">Invoice Date</fo:block></fo:table-cell>
                    <fo:table-cell><fo:block text-align="right">${InvoiceDate!}</fo:block></fo:table-cell>
                  </fo:table-row>
                  <fo:table-row>
                    <fo:table-cell><fo:block text-align="right" color="#666666">Due Date</fo:block></fo:table-cell>
                    <fo:table-cell><fo:block text-align="right">${DueDate!}</fo:block></fo:table-cell>
                  </fo:table-row>
                </fo:table-body>
              </fo:table>
            </fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Bill to -->
      <fo:block space-before="24pt" font-size="8pt" font-weight="bold" color="#666666">BILL TO</fo:block>
      <fo:block font-size="11pt" font-weight="bold" space-before="2pt">${CustomerName!?xml}</fo:block>
      <fo:block>${CustomerAddress!?xml}</fo:block>
      <fo:block>${CustomerEmail!?xml}</fo:block>

      <!-- What is invoiced -->
      <fo:table table-layout="fixed" width="100%" space-before="24pt" border-bottom="0.5pt solid #cccccc">
        <fo:table-column column-width="52%"/>
        <fo:table-column column-width="14%"/>
        <fo:table-column column-width="17%"/>
        <fo:table-column column-width="17%"/>
        <fo:table-header>
          <fo:table-row background-color="#1f4e79" color="#ffffff" font-weight="bold">
            <fo:table-cell padding="6pt"><fo:block>Description</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">Quantity</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">Unit Price</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">Amount</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-header>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell padding="6pt"><fo:block>${Description!?xml}</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">${Quantity!}</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">${UnitPrice!}</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt"><fo:block text-align="right">${Subtotal!}</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Totals -->
      <fo:table table-layout="fixed" width="100%" space-before="8pt">
        <fo:table-column column-width="60%"/>
        <fo:table-column column-width="23%"/>
        <fo:table-column column-width="17%"/>
        <fo:table-body>
          <fo:table-row>
            <fo:table-cell><fo:block/></fo:table-cell>
            <fo:table-cell padding="3pt 6pt"><fo:block text-align="right">Subtotal</fo:block></fo:table-cell>
            <fo:table-cell padding="3pt 6pt"><fo:block text-align="right">${Subtotal!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row>
            <fo:table-cell><fo:block/></fo:table-cell>
            <fo:table-cell padding="3pt 6pt"><fo:block text-align="right">Tax (${TaxRate!}%)</fo:block></fo:table-cell>
            <fo:table-cell padding="3pt 6pt"><fo:block text-align="right">${Tax!}</fo:block></fo:table-cell>
          </fo:table-row>
          <fo:table-row font-weight="bold" font-size="12pt" color="#1f4e79">
            <fo:table-cell><fo:block/></fo:table-cell>
            <fo:table-cell padding="6pt" border-top="1pt solid #1f4e79"><fo:block text-align="right">Total Due</fo:block></fo:table-cell>
            <fo:table-cell padding="6pt" border-top="1pt solid #1f4e79"><fo:block text-align="right">${Total!}</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-body>
      </fo:table>

      <!-- Payment -->
      <fo:block space-before="30pt" font-weight="bold">Payment</fo:block>
      <fo:block space-before="2pt">Please pay by ${DueDate!} and quote the invoice number ${InvoiceNumber!?xml} with your payment.</fo:block>
      <fo:block space-before="12pt">Thank you for your business.</fo:block>

    </fo:flow>
  </fo:page-sequence>
</fo:root>
