import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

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
export class AnalyticsPdfService {
  async generateAnalyticsReport(data: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const buffers: Buffer[] = [];

        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', (err) => reject(err));

        const primaryDark = '#16403A';
        const primaryGreen = '#52B183';
        const accentGold = '#C9A24B';
        const muted = '#6B7770';

        // 1. Header Banner
        doc.rect(40, 40, 515, 75).fill(primaryDark);

        doc
          .fillColor(accentGold)
          .fontSize(10)
          .font('Helvetica-Bold')
          .text('KEYSTONE HRM  •  EXECUTIVE INTELLIGENCE', 56, 54, {
            characterSpacing: 1.5,
          });

        doc
          .fillColor('#FFFFFF')
          .fontSize(20)
          .font('Helvetica-Bold')
          .text('Platform Analytics & Performance Report', 56, 72);

        doc
          .fillColor('#D4E8D8')
          .fontSize(9)
          .font('Helvetica')
          .text(
            `Reporting Window: ${data.periodLabel}  |  Generated on ${formatDate(new Date())}`,
            56,
            96,
          );

        // 2. High-Level KPI Summary Grid
        let y = 135;
        doc
          .fillColor(primaryDark)
          .fontSize(13)
          .font('Helvetica-Bold')
          .text('Executive Summary', 40, y);
        y += 20;

        const kpis = [
          {
            label: 'Current MRR',
            val: formatINR(data.summary.mrr),
            sub: `ARR: ${formatINR(data.summary.arr)}`,
          },
          {
            label: 'Active Companies',
            val: `${data.summary.activeCompanies}`,
            sub: `+${data.summary.newCompanies} new in period`,
          },
          {
            label: 'Churn Rate',
            val: `${data.summary.churnRate.toFixed(1)}%`,
            sub: `${data.summary.churnedCompanies} churned`,
          },
          {
            label: 'Lead Conversion',
            val: `${data.summary.leadConversionRate.toFixed(1)}%`,
            sub: `${data.summary.convertedLeads} of ${data.summary.totalLeads} leads`,
          },
        ];

        const cardW = 120;
        const gap = 11;
        kpis.forEach((kpi, idx) => {
          const x = 40 + idx * (cardW + gap);
          doc.rect(x, y, cardW, 55).fillAndStroke('#F8F9F7', '#E7EAE6');
          doc
            .fillColor(muted)
            .fontSize(7.5)
            .font('Helvetica-Bold')
            .text(kpi.label.toUpperCase(), x + 8, y + 8);
          doc
            .fillColor(primaryDark)
            .fontSize(13)
            .font('Helvetica-Bold')
            .text(kpi.val, x + 8, y + 22);
          doc
            .fillColor(muted)
            .fontSize(7.5)
            .font('Helvetica')
            .text(kpi.sub, x + 8, y + 40);
        });

        y += 75;

        // 3. Plan Distribution & Revenue Mix
        doc
          .fillColor(primaryDark)
          .fontSize(12)
          .font('Helvetica-Bold')
          .text('Subscription Plan Distribution', 40, y);
        y += 18;

        doc.rect(40, y, 515, 20).fill('#F0F7F2');
        doc.fillColor(primaryDark).fontSize(8.5).font('Helvetica-Bold');
        doc.text('PLAN TIER', 50, y + 6);
        doc.text('ACTIVE SUBSCRIBERS', 170, y + 6);
        doc.text('CONTRIBUTED MRR', 320, y + 6);
        doc.text('REVENUE SHARE', 440, y + 6);
        y += 20;

        for (const plan of data.planMix) {
          doc.rect(40, y, 515, 20).stroke('#E7EAE6');
          doc.fillColor('#14201C').fontSize(8.5).font('Helvetica');
          doc.text(plan.planKey.toUpperCase(), 50, y + 6);
          doc.text(`${plan.count} companies`, 170, y + 6);
          doc.text(formatINR(plan.mrr), 320, y + 6);
          doc.text(`${plan.share.toFixed(1)}%`, 440, y + 6);
          y += 20;
        }

        y += 25;

        // 4. Platform Activity & Module Usage
        doc
          .fillColor(primaryDark)
          .fontSize(12)
          .font('Helvetica-Bold')
          .text('Platform Activity & Core Module Utilization', 40, y);
        y += 18;

        const moduleStats = [
          {
            module: 'Attendance & Time Tracking',
            count: `${data.moduleUsage.punches.toLocaleString('en-IN')} punches logged`,
          },
          {
            module: 'Leave & Absence Management',
            count: `${data.moduleUsage.leaves.toLocaleString('en-IN')} requests filed`,
          },
          {
            module: 'Payroll & Compensation',
            count: `${data.moduleUsage.payslips.toLocaleString('en-IN')} payslips processed`,
          },
          {
            module: 'Customer Support Desk',
            count: `Avg SLA: ${data.supportSla.avgResolutionHours} hrs | ${data.supportSla.resolvedRate.toFixed(0)}% resolved`,
          },
        ];

        moduleStats.forEach((mod) => {
          doc.rect(40, y, 515, 18).stroke('#E7EAE6');
          doc
            .fillColor('#14201C')
            .fontSize(8.5)
            .font('Helvetica-Bold')
            .text(mod.module, 50, y + 5);
          doc
            .fillColor(primaryGreen)
            .fontSize(8.5)
            .font('Helvetica')
            .text(mod.count, 320, y + 5);
          y += 18;
        });

        y += 25;

        // 5. Top 5 Companies Leaderboard
        doc
          .fillColor(primaryDark)
          .fontSize(12)
          .font('Helvetica-Bold')
          .text('Top Companies by Workforce Size', 40, y);
        y += 18;

        doc.rect(40, y, 515, 20).fill('#F0F7F2');
        doc.fillColor(primaryDark).fontSize(8.5).font('Helvetica-Bold');
        doc.text('RANK', 50, y + 6);
        doc.text('COMPANY NAME', 90, y + 6);
        doc.text('CURRENT PLAN', 270, y + 6);
        doc.text('EMPLOYEE COUNT', 400, y + 6);
        y += 20;

        const topSlice = data.topCompanies.slice(0, 5);
        topSlice.forEach((comp: any, idx: number) => {
          doc.rect(40, y, 515, 20).stroke('#E7EAE6');
          doc.fillColor('#14201C').fontSize(8.5).font('Helvetica');
          doc.text(`#${idx + 1}`, 50, y + 6);
          doc.text(comp.name, 90, y + 6, { width: 170 });
          doc.text((comp.plan || 'silver').toUpperCase(), 270, y + 6);
          doc.text(`${comp.employees} employees`, 400, y + 6);
          y += 20;
        });

        // 6. Footer
        doc
          .fillColor(muted)
          .fontSize(8)
          .font('Helvetica')
          .text(
            'Keystone HRM Platform Owner Console  •  Confidential  •  https://hrm-smoky.vercel.app',
            40,
            780,
            {
              align: 'center',
              width: 515,
            },
          );

        doc.end();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
