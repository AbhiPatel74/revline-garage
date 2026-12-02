/**
 * REVLINE VEHICLE — PDF Invoice Generator (jsPDF)
 * Generates separate, formatted PDF invoices for Garage Service & Mini-Cafe Lounge.
 */
(function (global) {
  'use strict';

  function formatRs(amount) {
    const num = Number(amount || 0);
    return 'Rs. ' + num.toLocaleString('en-IN');
  }

  function getJsPDFConstructor() {
    if (global.jspdf && typeof global.jspdf.jsPDF === 'function') {
      return global.jspdf.jsPDF;
    }
    if (typeof global.jsPDF === 'function') {
      return global.jsPDF;
    }
    return null;
  }

  function drawHeader(doc, subtitle, invoiceId, dateTimeStr) {
    // Dark charcoal header band
    doc.setFillColor(18, 18, 18);
    doc.rect(0, 0, 210, 38, 'F');

    // Vibrant orange accent stripe
    doc.setFillColor(255, 109, 0);
    doc.rect(0, 36, 210, 2.5, 'F');

    doc.setTextColor(255, 109, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('REVLINE VEHICLE', 16, 17);

    doc.setTextColor(220, 220, 220);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(subtitle, 16, 25);
    doc.text('Support: (555) 123-4567  |  9:00 AM - 7:00 PM', 16, 31);

    // Invoice metadata on right
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('INVOICE: ' + invoiceId, 194, 17, { align: 'right' });

    doc.setTextColor(190, 190, 190);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Date: ' + dateTimeStr, 194, 24, { align: 'right' });
  }

  function drawCustomerBox(doc, y, customerName, customerMobile, paymentMode) {
    doc.setFillColor(246, 246, 246);
    doc.setDrawColor(220, 220, 220);
    doc.roundedRect(16, y, 178, 24, 2, 2, 'FD');

    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('BILLED TO', 22, y + 7);
    doc.text('PAYMENT MODE', 142, y + 7);

    doc.setTextColor(20, 20, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(customerName || 'Guest Customer', 22, y + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Mobile: ' + (customerMobile || 'Not Logged In'), 22, y + 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 109, 0);
    doc.text(paymentMode === 'QR' ? 'QR PAYMENT (UPI)' : 'CASH PAYMENT', 142, y + 15);

    return y + 32;
  }

  function drawFooter(doc, note) {
    doc.setDrawColor(230, 230, 230);
    doc.line(16, 272, 194, 272);
    doc.setTextColor(120, 120, 120);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(note, 105, 279, { align: 'center' });
    doc.text('REVLINE VEHICLE — Industrial Automotive Care & Waiting Lounge Mini-Cafe', 105, 285, {
      align: 'center'
    });
  }

  function downloadServiceBillPDF(data) {
    const JsPDF = getJsPDFConstructor();
    if (!JsPDF) {
      throw new Error('PDF library is still loading. Please check your connection and try again.');
    }

    const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    drawHeader(doc, 'GARAGE SERVICE INVOICE (SEPARATE SERVICE BILL)', data.invoiceId, data.dateTimeStr);

    let y = drawCustomerBox(doc, 48, data.customerName, data.customerMobile, data.paymentMode);

    // Section heading
    doc.setTextColor(30, 30, 30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('VEHICLE & SERVICE DETAILS', 16, y);
    y += 5;

    // Table header
    doc.setFillColor(30, 30, 30);
    doc.rect(16, y, 178, 9, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('FIELD', 20, y + 6);
    doc.text('DETAILS', 84, y + 6);
    y += 9;

    const rows = [
      ['Vehicle Type', data.vehicleType || '-'],
      ['Vehicle Make & Model', data.vehicleModel || '-'],
      ['Registration Number', data.vehicleReg || '-'],
      ['Service Selected', (data.serviceType || '-') + ' (2 Hours)'],
      ['Booked Time Slot', data.slot || '-'],
      ['Visit Tier & Pricing Rule', `${data.visitLabel} — ${data.ruleSummary}`],
      ['Payment Mode', data.paymentMode === 'QR' ? 'QR Payment (UPI)' : 'Cash Payment']
    ];

    rows.forEach((row, idx) => {
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248);
      doc.setDrawColor(232, 232, 232);
      doc.rect(16, y, 178, 10, 'FD');

      doc.setTextColor(95, 95, 95);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(row[0], 20, y + 6.5);

      doc.setTextColor(20, 20, 20);
      doc.setFont('helvetica', 'normal');
      doc.text(String(row[1]), 84, y + 6.5);
      y += 10;
    });

    y += 10;

    // Grand total box
    doc.setFillColor(18, 18, 18);
    doc.roundedRect(108, y, 86, 24, 2, 2, 'F');
    doc.setTextColor(190, 190, 190);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('SERVICE GRAND TOTAL', 114, y + 8);

    doc.setTextColor(255, 109, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(formatRs(data.serviceFee), 188, y + 18, { align: 'right' });

    if (data.discountPercent === 50) {
      doc.setTextColor(34, 197, 94);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('Loyalty Applied: 50% OFF on 2nd Visit', 16, y + 13);
    }

    drawFooter(doc, 'Thank you for choosing REVLINE VEHICLE Garage. Please retain this invoice for your records.');

    doc.save(`REVLINE-Service-Bill-${data.invoiceId}.pdf`);
  }

  function downloadCafeBillPDF(data) {
    const JsPDF = getJsPDFConstructor();
    if (!JsPDF) {
      throw new Error('PDF library is still loading. Please check your connection and try again.');
    }

    const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    drawHeader(doc, 'MINI-CAFE LOUNGE INVOICE (SEPARATE CAFE BILL)', data.invoiceId, data.dateTimeStr);

    let y = drawCustomerBox(doc, 48, data.customerName, data.customerMobile, data.paymentMode);

    doc.setTextColor(30, 30, 30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('ITEMIZED BEVERAGE ORDER', 16, y);
    y += 5;

    // Table header
    doc.setFillColor(30, 30, 30);
    doc.rect(16, y, 178, 9, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('ITEM NAME', 20, y + 6);
    doc.text('QTY', 116, y + 6, { align: 'right' });
    doc.text('UNIT PRICE', 152, y + 6, { align: 'right' });
    doc.text('LINE TOTAL', 189, y + 6, { align: 'right' });
    y += 9;

    const items = Array.isArray(data.items) ? data.items.filter((i) => i.quantity > 0) : [];
    items.forEach((item, idx) => {
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248);
      doc.setDrawColor(232, 232, 232);
      doc.rect(16, y, 178, 10, 'FD');

      doc.setTextColor(20, 20, 20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(item.name, 20, y + 6.5);

      doc.setFont('helvetica', 'normal');
      doc.text(String(item.quantity), 116, y + 6.5, { align: 'right' });
      doc.text(formatRs(item.price), 152, y + 6.5, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.text(formatRs(item.lineTotal), 189, y + 6.5, { align: 'right' });
      y += 10;
    });

    y += 10;

    // Grand total box
    doc.setFillColor(18, 18, 18);
    doc.roundedRect(108, y, 86, 24, 2, 2, 'F');
    doc.setTextColor(190, 190, 190);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('MINI-CAFE GRAND TOTAL', 114, y + 8);

    doc.setTextColor(255, 109, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(formatRs(data.cafeFee), 188, y + 18, { align: 'right' });

    drawFooter(doc, 'Freshly brewed in the REVLINE VEHICLE Waiting Lounge. Thank you for your order!');

    doc.save(`REVLINE-Cafe-Bill-${data.invoiceId}.pdf`);
  }

  global.RevlinePDF = {
    downloadServiceBillPDF,
    downloadCafeBillPDF
  };
})(window);
