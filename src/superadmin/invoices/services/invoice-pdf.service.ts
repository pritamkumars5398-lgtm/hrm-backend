import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

export interface InvoicePdfData {
  invoiceNo: string;
  createdAt: Date;
  dueDate?: Date | null;
  status: string;
  method?: string | null;
  reference?: string | null;
  paidAt?: Date | null;
  subtotal: number;
  tax: number;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  amount: number;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }>;
  company: {
    name: string;
    adminName?: string | null;
    adminEmail?: string | null;
    adminPhone?: string | null;
  };
}

function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

@Injectable()
export class InvoicePdfService {
  async generateInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const buffers: Buffer[] = [];

        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', (err) => reject(err));

        // 1. Header Banner
        doc.rect(0, 0, 595.28, 90).fill('#0F2D2A'); // Deep forest green

        doc
          .fillColor('#FFFFFF')
          .fontSize(22)
          .font('Helvetica-Bold')
          .text('KEYSTONE HRM', 40, 26);

        doc
          .fillColor('#52B183')
          .fontSize(9)
          .font('Helvetica')
          .text('ENTERPRISE WORKFORCE MANAGEMENT PLATFORM', 40, 52);

        doc
          .fillColor('#FFFFFF')
          .fontSize(16)
          .font('Helvetica-Bold')
          .text('TAX INVOICE', 400, 26, { align: 'right' });

        doc
          .fillColor(
            data.status.toUpperCase() === 'PAID' ? '#52B183' : '#EAB308',
          )
          .fontSize(10)
          .font('Helvetica-Bold')
          .text(`STATUS: ${data.status.toUpperCase()}`, 400, 50, {
            align: 'right',
          });

        // 2. Metadata Grid
        doc.fillColor('#14201C');
        let currentY = 115;

        // Billed By
        doc
          .fontSize(9)
          .font('Helvetica-Bold')
          .fillColor('#6B7770')
          .text('BILLED BY:', 40, currentY);

        doc
          .fontSize(11)
          .font('Helvetica-Bold')
          .fillColor('#14201C')
          .text('Keystone Technologies India Pvt. Ltd.', 40, currentY + 14);

        doc
          .fontSize(9)
          .font('Helvetica')
          .fillColor('#4B5563')
          .text('Prestige Tech Park, Outer Ring Road', 40, currentY + 30)
          .text('Bengaluru, Karnataka - 560103', 40, currentY + 44)
          .text('GSTIN: 29AAACK9821M1Z5 | PAN: AAACK9821M', 40, currentY + 58)
          .text(
            'support@keystonehrm.com | www.keystonehrm.com',
            40,
            currentY + 72,
          );

        // Bill To
        doc
          .fontSize(9)
          .font('Helvetica-Bold')
          .fillColor('#6B7770')
          .text('BILLED TO (CUSTOMER):', 240, currentY);

        doc
          .fontSize(11)
          .font('Helvetica-Bold')
          .fillColor('#14201C')
          .text(data.company.name, 240, currentY + 14);

        doc
          .fontSize(9)
          .font('Helvetica')
          .fillColor('#4B5563')
          .text(
            `Attn: ${data.company.adminName || 'Workspace Administrator'}`,
            240,
            currentY + 30,
          )
          .text(
            `Email: ${data.company.adminEmail || 'N/A'}`,
            240,
            currentY + 44,
          )
          .text(
            `Phone: ${data.company.adminPhone || 'N/A'}`,
            240,
            currentY + 58,
          );

        // Invoice Details Block
        doc
          .fontSize(9)
          .font('Helvetica-Bold')
          .fillColor('#6B7770')
          .text('INVOICE DETAILS:', 440, currentY);

        doc
          .fontSize(9)
          .font('Helvetica-Bold')
          .fillColor('#14201C')
          .text(`Invoice No:`, 440, currentY + 14)
          .font('Helvetica')
          .text(data.invoiceNo, 440, currentY + 28);

        doc
          .font('Helvetica-Bold')
          .text(`Date of Issue:`, 440, currentY + 44)
          .font('Helvetica')
          .text(formatDate(new Date(data.createdAt)), 440, currentY + 58);

        if (data.dueDate) {
          doc
            .font('Helvetica-Bold')
            .text(`Due Date:`, 440, currentY + 72)
            .font('Helvetica')
            .text(formatDate(new Date(data.dueDate)), 440, currentY + 86);
        }

        // 3. Line Items Table
        currentY = 225;

        // Table Header
        doc.rect(40, currentY, 515.28, 24).fill('#F8F9F7');

        doc
          .fillColor('#14201C')
          .fontSize(9)
          .font('Helvetica-Bold')
          .text('#', 48, currentY + 7)
          .text('ITEM DESCRIPTION', 75, currentY + 7)
          .text('QTY', 340, currentY + 7, { align: 'center', width: 40 })
          .text('UNIT PRICE', 390, currentY + 7, { align: 'right', width: 70 })
          .text('TOTAL', 475, currentY + 7, { align: 'right', width: 70 });

        doc.rect(40, currentY + 24, 515.28, 1).fill('#E7EAE6');

        currentY += 28;

        // Table Rows
        data.items.forEach((item, index) => {
          doc
            .fontSize(9)
            .font('Helvetica')
            .fillColor('#14201C')
            .text(String(index + 1), 48, currentY)
            .font('Helvetica-Bold')
            .text(item.description, 75, currentY, { width: 250 })
            .font('Helvetica')
            .text(String(item.quantity), 340, currentY, {
              align: 'center',
              width: 40,
            })
            .text(formatINR(item.unitPrice), 390, currentY, {
              align: 'right',
              width: 70,
            })
            .text(formatINR(item.amount), 475, currentY, {
              align: 'right',
              width: 70,
            });

          currentY += 22;

          doc.rect(40, currentY - 4, 515.28, 0.5).fill('#F3F4F6');
        });

        // 4. Totals & Tax Calculation
        currentY += 15;
        const summaryX = 350;
        const summaryW = 205;

        // Subtotal
        doc
          .fontSize(9)
          .font('Helvetica')
          .fillColor('#4B5563')
          .text('Subtotal:', summaryX, currentY)
          .font('Helvetica-Bold')
          .fillColor('#14201C')
          .text(formatINR(data.subtotal), summaryX, currentY, {
            align: 'right',
            width: summaryW,
          });

        currentY += 18;

        // GST Breakdown
        const cgst = data.cgst ?? Math.round(data.tax / 2);
        const sgst = data.sgst ?? Math.round(data.tax / 2);

        doc
          .font('Helvetica')
          .fillColor('#4B5563')
          .text('CGST (9%):', summaryX, currentY)
          .fillColor('#14201C')
          .text(formatINR(cgst), summaryX, currentY, {
            align: 'right',
            width: summaryW,
          });

        currentY += 16;

        doc
          .fillColor('#4B5563')
          .text('SGST (9%):', summaryX, currentY)
          .fillColor('#14201C')
          .text(formatINR(sgst), summaryX, currentY, {
            align: 'right',
            width: summaryW,
          });

        currentY += 20;

        // Grand Total Box
        doc
          .rect(summaryX - 10, currentY - 5, summaryW + 15, 30)
          .fill('#F8F9F7');

        doc
          .rect(summaryX - 10, currentY - 5, summaryW + 15, 30)
          .stroke('#52B183');

        doc
          .fontSize(11)
          .font('Helvetica-Bold')
          .fillColor('#0F2D2A')
          .text('TOTAL AMOUNT:', summaryX, currentY + 3)
          .fillColor('#3A8A55')
          .text(formatINR(data.amount), summaryX, currentY + 3, {
            align: 'right',
            width: summaryW,
          });

        currentY += 50;

        // 5. Payment details (if paid)
        if (data.status.toUpperCase() === 'PAID') {
          doc.rect(40, currentY, 515.28, 45).fill('#ECFDF5');

          doc.rect(40, currentY, 515.28, 45).stroke('#A7F3D0');

          doc
            .fontSize(9)
            .font('Helvetica-Bold')
            .fillColor('#065F46')
            .text('PAYMENT CONFIRMATION', 50, currentY + 8);

          doc
            .fontSize(8.5)
            .font('Helvetica')
            .fillColor('#047857')
            .text(
              `Payment of ${formatINR(data.amount)} received via ${data.method || 'MANUAL'} on ${
                data.paidAt ? formatDate(new Date(data.paidAt)) : 'record'
              }. Transaction Ref: ${data.reference || 'N/A'}.`,
              50,
              currentY + 23,
            );
          currentY += 60;
        }

        // 6. Footer Notes
        const footerY = 720;
        doc.rect(40, footerY, 515.28, 1).fill('#E7EAE6');

        doc
          .fontSize(8)
          .font('Helvetica')
          .fillColor('#6B7770')
          .text(
            'Terms & Conditions: Subscriptions are billed in advance per billing cycle. GST invoices are issued in accordance with the Indian Central Goods and Services Tax Act, 2017. For billing support, reach out to billing@keystonehrm.com.',
            40,
            footerY + 10,
            { width: 515.28, align: 'center' },
          );

        doc
          .fontSize(7.5)
          .fillColor('#9CA3AF')
          .text(
            'This is a computer-generated invoice and requires no physical signature. Keystone HRM SaaS Platform.',
            40,
            footerY + 36,
            { width: 515.28, align: 'center' },
          );

        doc.end();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
