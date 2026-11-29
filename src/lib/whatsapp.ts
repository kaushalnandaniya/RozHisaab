/**
 * WhatsApp deep link and bilingual bill settlement card generator.
 */
import { SettlementSummary } from '@/types';
import { formatQty } from '@/lib/persona';

export function generateWhatsAppMessage(summary: SettlementSummary): string {
  const dateStr = summary.month || new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const hasHonorific = /(?:bhai|bhaiya|didi|ji|wala|wali|dairy|service|dhobi|jal|rasoi)/i.test(summary.displayName);
  const greetingName = hasHonorific ? summary.displayName : `${summary.displayName} Bhaiya`;

  const lines: string[] = [];
  lines.push(`🙏 *Namaste ${greetingName}*,`);
  lines.push(`*RozHisaab - ${dateStr} Bill Summary* 📋`);
  lines.push(`-----------------------------------`);

  if (summary.vendorName.toLowerCase().includes('water') || summary.unit === 'cans') {
    lines.push(`💧 *Delivered Cans:* ${formatQty(summary.totalQuantity)} cans (₹${summary.unitRate}/can)`);
    if (summary.totalEmptyReturned !== undefined && summary.totalEmptyReturned > 0) {
      lines.push(`🔄 *Empty Jars Returned:* ${summary.totalEmptyReturned} jars`);
    }
    if (summary.pendingJarBalance !== undefined && summary.pendingJarBalance > 0) {
      lines.push(`⚠️ *Pending Empty Jars with us:* ${summary.pendingJarBalance}`);
    }
  } else if (summary.vendorName.toLowerCase().includes('milk') || summary.unit === 'litres') {
    lines.push(`🥛 *Total Milk Taken:* ${formatQty(summary.totalQuantity)} Litres (₹${summary.unitRate}/L)`);
  } else if (summary.vendorName.toLowerCase().includes('laundry') || summary.unit === 'pieces') {
    lines.push(`👔 *Total Clothes Given for Ironing:* ${formatQty(summary.totalQuantity)} pieces (₹${summary.unitRate}/pc)`);
  } else if (summary.unit === 'day') {
    lines.push(`📅 *Days Present:* ${summary.totalDaysPresent ?? summary.totalQuantity} days`);
    if (summary.totalDaysAbsent) {
      lines.push(`🏖️ *Leaves/Chhutti:* ${summary.totalDaysAbsent} days`);
    }
  } else {
    lines.push(`📦 *Total Units:* ${formatQty(summary.totalQuantity)} ${summary.unit}`);
  }

  if (summary.advanceDeducted && summary.advanceDeducted > 0) {
    lines.push(`💵 *Advance Deducted:* -₹${summary.advanceDeducted.toFixed(0)}`);
  }

  lines.push(`-----------------------------------`);
  lines.push(`💰 *Total Payable:* ₹${summary.totalAmountPayable.toFixed(0)}`);

  if (summary.upiPaymentLink) {
    lines.push(`\n📲 *Pay via UPI:* ${summary.upiPaymentLink}`);
  }

  lines.push(`\n_Hisaab generated hands-free via RozHisaab_`);
  return lines.join('\n');
}

export function createWhatsAppShareLink(phone: string | undefined, message: string): string {
  const cleanPhone = phone ? phone.replace(/[^0-9]/g, '') : '';
  const encodedText = encodeURIComponent(message);

  if (cleanPhone) {
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}
