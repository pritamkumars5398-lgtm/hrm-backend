import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { PublicPayslip } from './payslip.entity';

function formatCurrency(amount: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount)}`;
}

function numberToWords(num: number): string {
  const a = [
    '',
    'One ',
    'Two ',
    'Three ',
    'Four ',
    'Five ',
    'Six ',
    'Seven ',
    'Eight ',
    'Nine ',
    'Ten ',
    'Eleven ',
    'Twelve ',
    'Thirteen ',
    'Fourteen ',
    'Fifteen ',
    'Sixteen ',
    'Seventeen ',
    'Eighteen ',
    'Nineteen ',
  ];
  const b = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  if ((num = Math.floor(num)) === 0) return 'Zero';

  function inWords(n: number): string {
    let str = '';
    if (n >= 10000000) {
      str += inWords(Math.floor(n / 10000000)) + 'Crore ';
      n %= 10000000;
    }
    if (n >= 100000) {
      str += inWords(Math.floor(n / 100000)) + 'Lakh ';
      n %= 100000;
    }
    if (n >= 1000) {
      str += inWords(Math.floor(n / 1000)) + 'Thousand ';
      n %= 1000;
    }
    if (n >= 100) {
      str += inWords(Math.floor(n / 100)) + 'Hundred ';
      n %= 100;
    }
    if (n > 0) {
      if (str !== '') str += 'and ';
      if (n < 20) str += a[n];
      else {
        str += b[Math.floor(n / 10)];
        if (n % 10 > 0) str += '-' + a[n % 10].trim();
        str += ' ';
      }
    }
    return str;
  }

  return inWords(num).trim() + ' Rupees Only';
}

@Injectable()
export class PayslipPdfService {
  /**
   * Generates a clean, professional corporate salary invoice & payslip PDF buffer.
   */
  async generatePayslipPdf(
    payslip: PublicPayslip,
    companyName = 'Keystone Labs',
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Payslip Invoice - ${payslip.employeeName} - ${payslip.month}`,
          Author: companyName,
          Subject: 'Salary Invoice and Payslip',
          Creator: 'Keystone HRMS',
        },
      });

      const buffers: Buffer[] = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      const [year, monthNum] = payslip.month.split('-');
      const monthDate = new Date(
        parseInt(year, 10),
        parseInt(monthNum, 10) - 1,
        1,
      );
      const monthTitle = monthDate.toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
      const invoiceNo = `INV-${payslip.month.replace('-', '')}-${(payslip.employeeId || '001').slice(-6).toUpperCase()}`;

      // ══════════ 1. HEADER ══════════
      doc.rect(40, 40, 515, 60).fill('#0F172A'); // Slate 900 banner

      doc
        .fillColor('#FFFFFF')
        .fontSize(16)
        .font('Helvetica-Bold')
        .text(companyName.toUpperCase(), 55, 52);
      doc
        .fillColor('#94A3B8')
        .fontSize(9)
        .font('Helvetica')
        .text('Corporate Payroll & Human Resources', 55, 72);

      doc
        .fillColor('#38BDF8')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('SALARY INVOICE & PAYSLIP', 320, 52, {
          align: 'right',
          width: 220,
        });
      doc
        .fillColor('#F8FAFC')
        .fontSize(9)
        .font('Helvetica')
        .text(`Pay Period: ${monthTitle}`, 320, 68, {
          align: 'right',
          width: 220,
        });
      doc
        .fillColor('#94A3B8')
        .fontSize(8)
        .font('Helvetica')
        .text(`Invoice #: ${invoiceNo}`, 320, 82, {
          align: 'right',
          width: 220,
        });

      // ══════════ 2. EMPLOYEE & PAYROLL DETAILS GRID ══════════
      let y = 115;
      doc
        .rect(40, y, 515, 80)
        .lineWidth(1)
        .strokeColor('#E2E8F0')
        .fillAndStroke('#F8FAFC', '#E2E8F0');

      doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
      doc.text('EMPLOYEE NAME', 55, y + 10);
      doc.text('EMPLOYEE ID', 220, y + 10);
      doc.text('DESIGNATION', 380, y + 10);

      doc.fillColor('#0F172A').fontSize(10).font('Helvetica');
      doc.text(payslip.employeeName, 55, y + 22);
      doc.text(payslip.employeeId, 220, y + 22);
      doc.text(payslip.designation || 'Staff Member', 380, y + 22);

      doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
      doc.text('DEPARTMENT', 55, y + 46);
      doc.text('PAID DAYS / TOTAL', 220, y + 46);
      doc.text('STATUS', 380, y + 46);

      const paidDays = (payslip.daysInMonth || 30) - (payslip.unpaidDays || 0);
      doc.fillColor('#0F172A').fontSize(10).font('Helvetica');
      doc.text(payslip.department || 'Operations', 55, y + 58);
      doc.text(
        `${paidDays} / ${payslip.daysInMonth || 30} Days (${payslip.unpaidDays || 0} LOP)`,
        220,
        y + 58,
      );

      const statusColor =
        payslip.status === 'FINALIZED' ? '#16A34A' : '#D97706';
      doc
        .fillColor(statusColor)
        .font('Helvetica-Bold')
        .text(payslip.status, 380, y + 58);

      // ══════════ 3. EARNINGS & DEDUCTIONS TABLE ══════════
      y = 210;

      // Table Headers
      const colWidth = 250;
      doc.rect(40, y, colWidth, 24).fill('#065F46'); // Emerald 800 for Earnings
      doc.rect(40 + colWidth + 15, y, colWidth, 24).fill('#991B1B'); // Red 800 for Deductions

      doc.fillColor('#FFFFFF').fontSize(9).font('Helvetica-Bold');
      doc.text('EARNINGS', 50, y + 7);
      doc.text('AMOUNT', 40 + colWidth - 70, y + 7, {
        width: 60,
        align: 'right',
      });

      doc.text('DEDUCTIONS', 40 + colWidth + 25, y + 7);
      doc.text('AMOUNT', 555 - 70, y + 7, { width: 60, align: 'right' });

      y += 24;

      // Rows
      const earningsRows = [
        { label: 'Basic Salary', amount: payslip.basic },
        { label: 'House Rent Allowance (HRA)', amount: payslip.hra },
        { label: 'Special / Other Allowances', amount: payslip.otherAllowance },
        { label: 'Performance Bonus', amount: payslip.bonus || 0 },
        {
          label: 'Reimbursements & Claims',
          amount: payslip.reimbursement || 0,
        },
      ];

      const deductionsRows = [
        { label: 'Income Tax (TDS)', amount: payslip.incomeTax || 0 },
        {
          label: 'Loss of Pay (LOP Deduction)',
          amount: payslip.lopDeduction || 0,
        },
        {
          label: 'Other Deductions & Adjustments',
          amount: payslip.otherDeduction || 0,
        },
        { label: 'Provident Fund / Social Security', amount: 0 },
        { label: 'Professional Tax', amount: 0 },
      ];

      const maxRows = Math.max(earningsRows.length, deductionsRows.length);
      const rowHeight = 22;

      for (let i = 0; i < maxRows; i++) {
        const bg = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        doc.rect(40, y, colWidth, rowHeight).fill(bg);
        doc.rect(40 + colWidth + 15, y, colWidth, rowHeight).fill(bg);

        // Earnings item
        if (i < earningsRows.length) {
          const item = earningsRows[i];
          doc
            .fillColor('#334155')
            .fontSize(9)
            .font('Helvetica')
            .text(item.label, 50, y + 6);
          doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .text(formatCurrency(item.amount), 40 + colWidth - 85, y + 6, {
              width: 75,
              align: 'right',
            });
        }

        // Deductions item
        if (i < deductionsRows.length) {
          const item = deductionsRows[i];
          doc
            .fillColor('#334155')
            .fontSize(9)
            .font('Helvetica')
            .text(item.label, 40 + colWidth + 25, y + 6);
          doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .text(formatCurrency(item.amount), 555 - 85, y + 6, {
              width: 75,
              align: 'right',
            });
        }

        y += rowHeight;
      }

      // Subtotals
      doc
        .rect(40, y, colWidth, 26)
        .lineWidth(1)
        .strokeColor('#CBD5E1')
        .fillAndStroke('#E2E8F0', '#CBD5E1');
      doc
        .rect(40 + colWidth + 15, y, colWidth, 26)
        .lineWidth(1)
        .strokeColor('#CBD5E1')
        .fillAndStroke('#E2E8F0', '#CBD5E1');

      doc.fillColor('#0F172A').fontSize(9).font('Helvetica-Bold');
      doc.text('TOTAL GROSS EARNINGS', 50, y + 8);
      doc.text(
        formatCurrency(payslip.grossEarnings),
        40 + colWidth - 85,
        y + 8,
        { width: 75, align: 'right' },
      );

      doc.text('TOTAL DEDUCTIONS', 40 + colWidth + 25, y + 8);
      doc.text(formatCurrency(payslip.totalDeductions), 555 - 85, y + 8, {
        width: 75,
        align: 'right',
      });

      y += 40;

      // ══════════ 4. NET PAY HERO HIGHLIGHT BOX ══════════
      doc
        .rect(40, y, 515, 64)
        .lineWidth(1)
        .strokeColor('#0D9488')
        .fillAndStroke('#F0FDFA', '#0D9488'); // Teal 50 / Teal 600

      doc
        .fillColor('#0F766E')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('NET TAKE-HOME SALARY (PAYABLE AMOUNT)', 55, y + 14);
      doc
        .fillColor('#0F172A')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text(formatCurrency(payslip.netSalary), 320, y + 10, {
          width: 220,
          align: 'right',
        });

      const inWords = numberToWords(payslip.netSalary);
      doc
        .fillColor('#134E4A')
        .fontSize(8.5)
        .font('Helvetica-Oblique')
        .text(`In words: ${inWords}`, 55, y + 36, { width: 480 });

      // ══════════ 5. SIGNATORY & VERIFICATION ══════════
      y += 85;

      doc.fillColor('#64748B').fontSize(8).font('Helvetica');
      doc.text('Payment Mode: Direct Bank Transfer', 55, y);
      doc.text(
        `Generated On: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
        55,
        y + 14,
      );
      doc.text('Processed by Keystone Automated Payroll Engine', 55, y + 28);

      // Signatory Stamp Box
      doc
        .rect(380, y - 10, 160, 55)
        .lineWidth(0.5)
        .strokeColor('#94A3B8');
      doc
        .fillColor('#0F172A')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('FOR ' + companyName.toUpperCase(), 390, y - 4, {
          align: 'center',
          width: 140,
        });
      doc
        .fillColor('#16A34A')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('✓ DIGITALLY VERIFIED', 390, y + 14, {
          align: 'center',
          width: 140,
        });
      doc
        .fillColor('#64748B')
        .fontSize(7)
        .font('Helvetica')
        .text('Authorized Signatory', 390, y + 30, {
          align: 'center',
          width: 140,
        });

      // ══════════ 6. FOOTER ══════════
      doc
        .strokeColor('#E2E8F0')
        .lineWidth(0.5)
        .moveTo(40, 780)
        .lineTo(555, 780)
        .stroke();
      doc
        .fillColor('#94A3B8')
        .fontSize(7.5)
        .font('Helvetica')
        .text(
          'This is a computer-generated salary invoice and payslip issued by Keystone. No physical signature is required.',
          40,
          786,
          { align: 'center', width: 515 },
        );

      doc.end();
    });
  }
}
