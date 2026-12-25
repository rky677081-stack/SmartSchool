const crypto = require('crypto');
const PDFDocument = require('pdfkit');

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function dateStamp() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function randomCode(len = 6) {
  return crypto.randomBytes(Math.ceil(len / 2)).toString('hex').slice(0, len).toUpperCase();
}

const generateInvoiceNumber = () => `INV-${dateStamp()}-${randomCode(6)}`;
const generateReceiptNumber = () => `RCP-${dateStamp()}-${randomCode(6)}`;
const generateTransactionRef = () => `TXN-${dateStamp()}-${randomCode(8)}`;

/**
 * Calculates late fee strictly on the backend.
 * Never applies before the due date; respects maxLateFee cap.
 */
function calculateLateFee({ dueDate, asOfDate = new Date(), subtotal = 0, lateFeeSettings = null }) {
  if (!lateFeeSettings || !lateFeeSettings.enabled || !dueDate) {
    return { lateFeeAmount: 0, daysLate: 0, breakdown: 'Late fee not applicable.' };
  }

  const due = new Date(dueDate);
  const now = new Date(asOfDate);
  const dueUtc = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const nowUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  if (nowUtc <= dueUtc) {
    return { lateFeeAmount: 0, daysLate: 0, breakdown: 'Before or on due date (no late fee).' };
  }

  const daysLate = Math.floor((nowUtc - dueUtc) / (24 * 60 * 60 * 1000));
  let computed = 0;
  const parts = [];

  if (lateFeeSettings.feeType === 'percentage') {
    const base = roundMoney((Number(subtotal) * Number(lateFeeSettings.value || 0)) / 100);
    computed += base;
    parts.push(`${lateFeeSettings.value}% of ${subtotal} = ${base}`);
  } else {
    const fixed = roundMoney(lateFeeSettings.value || 0);
    computed += fixed;
    parts.push(`Fixed ${fixed}`);
  }

  if (lateFeeSettings.perDayEnabled && Number(lateFeeSettings.perDayAmount) > 0) {
    const daily = roundMoney(daysLate * Number(lateFeeSettings.perDayAmount));
    computed += daily;
    parts.push(`${daysLate} day(s) x ${lateFeeSettings.perDayAmount} = ${daily}`);
  }

  computed = roundMoney(computed);
  const maxCap = Number(lateFeeSettings.maxLateFee);
  if (Number.isFinite(maxCap) && maxCap > 0 && computed > maxCap) {
    computed = roundMoney(maxCap);
    parts.push(`capped at max ${maxCap}`);
  }

  return {
    lateFeeAmount: computed,
    daysLate,
    breakdown: `${daysLate} day(s) overdue: ${parts.join(' + ')}`,
  };
}

/**
 * Authoritative invoice totals & status calculation (backend only).
 */
function computeInvoiceTotals({
  subtotal = 0,
  concessionAmount = 0,
  lateFeeAmount = 0,
  amountPaid = 0,
  dueDate = null,
  currentStatus = 'Unpaid',
}) {
  const safeSubtotal = Math.max(0, roundMoney(subtotal));
  const safeConcession = Math.min(safeSubtotal, Math.max(0, roundMoney(concessionAmount)));
  const safeLateFee = Math.max(0, roundMoney(lateFeeAmount));
  const totalAmount = Math.max(0, roundMoney(safeSubtotal - safeConcession + safeLateFee));
  const safePaid = Math.max(0, roundMoney(amountPaid));
  const balanceAmount = Math.max(0, roundMoney(totalAmount - safePaid));

  let status = currentStatus;
  if (currentStatus !== 'Cancelled' && currentStatus !== 'Draft') {
    if (balanceAmount <= 0 && totalAmount >= 0) {
      status = 'Paid';
    } else if (safePaid > 0 && balanceAmount > 0) {
      status = 'Partially Paid';
    } else if (dueDate && new Date(dueDate) < new Date(Date.now() - 24 * 60 * 60 * 1000)) {
      status = 'Overdue';
    } else {
      status = 'Unpaid';
    }
  }

  return {
    subtotal: safeSubtotal,
    concessionAmount: safeConcession,
    lateFeeAmount: safeLateFee,
    totalAmount,
    amountPaid: safePaid,
    balanceAmount,
    status,
  };
}

/**
 * Checks whether the current MongoDB deployment supports multi-document transactions.
 */
async function supportsTransactions(mongoose) {
  try {
    if (!mongoose.connection || !mongoose.connection.db) return false;
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return Boolean(hello && (hello.setName || hello.msg === 'isdbgrid'));
  } catch {
    return false;
  }
}

/**
 * Safe CSV serializer with formula-injection protection.
 */
function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(headers, rows) {
  const headerLine = headers.map((h) => csvCell(h.label)).join(',');
  const dataLines = rows.map((row) => headers.map((h) => csvCell(row[h.key])).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

/**
 * Streams a polished PDFKit Payment Receipt.
 */
function streamReceiptPdf(res, receipt) {
  const safeNum = String(receipt.receiptNumber || 'receipt').replace(/[^\w-]/g, '_');
  const doc = new PDFDocument({ margin: 46, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="SmartSchool_Receipt_${safeNum}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  doc.pipe(res);

  doc.rect(0, 0, doc.page.width, 94).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('SmartSchool Management System', 46, 28);
  doc.fillColor('#93c5fd').font('Helvetica').fontSize(11).text('Official Fee Payment Receipt', 46, 54);
  doc.fillColor('#e2e8f0').fontSize(10).text(`Receipt #: ${receipt.receiptNumber}`, 46, 70);

  let y = 118;
  doc.roundedRect(46, y, doc.page.width - 92, 118, 8).strokeColor('#cbd5e1').lineWidth(1).stroke();
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
  doc.text('Receipt Number:', 60, y + 14);
  doc.text('Payment Ref:', 310, y + 14);
  doc.text('Student Name:', 60, y + 36);
  doc.text('Admission No:', 310, y + 36);
  doc.text('Class / Section:', 60, y + 58);
  doc.text('Invoice Number:', 310, y + 58);
  doc.text('Payment Date:', 60, y + 80);
  doc.text('Payment Method:', 310, y + 80);
  doc.text('Payment Status:', 60, y + 100);

  doc.font('Helvetica').fillColor('#334155');
  doc.text(receipt.receiptNumber, 160, y + 14);
  doc.text(receipt.transactionReference, 405, y + 14);
  doc.text(receipt.studentName, 160, y + 36);
  doc.text(receipt.admissionNumber, 405, y + 36);
  doc.text(`${receipt.className} - ${receipt.sectionName}`, 160, y + 58);
  doc.text(receipt.invoiceNumber, 405, y + 58);
  doc.text(new Date(receipt.paymentDate).toDateString(), 160, y + 80);
  doc.text(receipt.paymentMethod, 405, y + 80);
  doc.text(receipt.paymentStatus, 160, y + 100);

  y += 144;
  doc.roundedRect(46, y, doc.page.width - 92, 82, 8).fill('#eff6ff');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11);
  doc.text(`Previous Balance: Rs. ${Number(receipt.previousBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 62, y + 18);
  doc.fillColor('#059669').text(`Amount Received: Rs. ${Number(receipt.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 62, y + 40);
  doc.fillColor('#0f172a').text(`Remaining Balance: Rs. ${Number(receipt.remainingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 62, y + 60);

  if (receipt.remarks) {
    y += 98;
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(`Remarks: ${receipt.remarks}`, 46, y);
  }

  y += 90;
  doc.strokeColor('#64748b').lineWidth(0.8);
  doc.moveTo(60, y).lineTo(200, y).stroke();
  doc.moveTo(395, y).lineTo(535, y).stroke();
  doc.fillColor('#475569').fontSize(9);
  doc.text('Authorized Signature', 85, y + 6);
  doc.text('Accounts Officer', 432, y + 6);

  doc.fontSize(8).fillColor('#94a3b8').text(
    'This is an electronically generated receipt recorded by SmartSchool.',
    46,
    doc.page.height - 46,
    { align: 'center', width: doc.page.width - 92 }
  );

  doc.end();
}

module.exports = {
  roundMoney,
  generateInvoiceNumber,
  generateReceiptNumber,
  generateTransactionRef,
  calculateLateFee,
  computeInvoiceTotals,
  supportsTransactions,
  toCsv,
  streamReceiptPdf,
};
