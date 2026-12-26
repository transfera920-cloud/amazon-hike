/**
 * 首頁單一資料來源：SEO 標題／描述、登山教育段落、後台文字清洗與退費補正。
 * 前端可見內容（App／PageTextBlock）、worker prerender、FAQPage schema 與
 * /ai/faq.json 全部走這一份，改一處同步，不再各寫一份。
 * 已排名標題前段「亞馬遜國家山岳協會｜登山活動行事曆、百岳行程與登山教學」不動，
 * 「登山教育」只加在標題後段、description 與內文。
 * 後台三問題（百岳清單重複、tools【標題】【內文】標記外露、退費 FAQ 漏
 * 31 日以上全額退費）不在 code 原文、是後台文字，所以在 wording 層清洗，
 * 後台沒改之前，前台、prerender 與 schema 輸出都先正確。
 */
export const HOME_TITLE =
  '亞馬遜國家山岳協會｜登山活動行事曆、百岳行程與登山教學｜登山教育';
export const HOME_DESCRIPTION =
  '想找適合自己的登山活動嗎？這裡整理了亞馬遜國家山岳協會（Amazon Alpine Association）近期的活動行事曆、台灣百岳行程介紹與登山入門教學，也提供行前準備與安全小提醒，陪您安心踏出第一步。登山教育全系列領隊現場教學，教的不只是技巧，更是判斷。';

export const HOME_EDUCATION_HEADING = '登山教育：教的不只是技巧，更是判斷';
export const HOME_EDUCATION_PARAGRAPHS: string[] = [
  '協會除了百岳行程與活動行事曆，也做登山教育：登山教學教怎麼做，登山教育教為什麼與什麼時候不該做——天氣不好要不要出發、隊員走不動要不要撤退、攻頂在望要不要回頭。安全感不等於安全，判斷要在現場一次次對照才長得出來。',
  '登山新手先從登山入門教學開始，依序學行程規劃、地圖天氣、裝備體能、風險團隊與迷路自救，再進階高山症、失溫與法規申請。教材由領隊現場經驗整理，每一講都寫明主流說法與領隊判斷不同時，現場為什麼這樣決定。',
];
export const HOME_EDUCATION_LINKS: { text: string; href: string }[] = [
  { text: '登山入門教學', href: '/intro' },
  { text: '安全感陷阱', href: '/chapter38/' },
  { text: '登山行程的安全餘裕', href: '/chapter43/' },
  { text: '出團須知', href: '/rules/' },
];

/** 退費定版（2026-12-14 使用者確認，與 /rules/refund/ 一致） */
export const HOME_REFUND_SENTENCE =
  '退費比例：出發日前 31 日以上全額退費，15–30 日退 50%，5–14 日退 25%，4 日以內及已出發不退費。';

/**
 * 清洗後台文字：拿掉【標題】【內文】等編輯標記、去掉連續重複段落與
 * 連續重複句（首頁開頭「想查看完整的百岳清單…」重複即此類）。
 * 只去完全相同且相鄰的重複，不改其他原文。
 */
export function cleanBackendText(text: string): string {
  if (!text) return text;
  const noMarkers = text
    .replace(/【\s*(?:標題|內文|內容|說明|連結|圖片|備註)\s*】/g, '')
    .replace(/\*\*/g, '');
  const paragraphs = noMarkers
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      // 連續重複句只留一句（以。！？切句，相鄰完全相同才去）
      const sentences = p.split(/(?<=[。！？])/);
      const kept: string[] = [];
      for (const s of sentences) {
        if (s.trim() && kept.length > 0 && kept[kept.length - 1].trim() === s.trim()) continue;
        kept.push(s);
      }
      return kept.join('').trim();
    });
  const deduped: string[] = [];
  for (const p of paragraphs) {
    if (deduped.length > 0 && deduped[deduped.length - 1] === p) continue;
    deduped.push(p);
  }
  return deduped.join('\n\n');
}

/**
 * 首頁下文退費補正：FAQ 裡有退費題但漏「31 日以上全額退費」時，
 * 把定版退費比例補進該題答案；完全沒有退費題時在常見問題後補一題。
 * 前台可見、prerender、FAQPage schema、/ai/faq.json 都吃補正後同一份文字。
 */
export function ensureHomeRefundFaq(text: string): string {
  const cleaned = cleanBackendText(text || '');
  if (!cleaned) return cleaned;
  if (/31\s*日以上/.test(cleaned) && /全額/.test(cleaned)) return cleaned;
  const paragraphs = cleaned.split(/\n\s*\n/);
  const idx = paragraphs.findIndex((p) => /退費|取消/.test(p) && /[？?]/.test(p.split('\n')[0] || ''));
  if (idx >= 0) {
    paragraphs[idx] = `${paragraphs[idx].trim()}\n${HOME_REFUND_SENTENCE}`;
    return paragraphs.join('\n\n');
  }
  if (/常見問題/.test(cleaned)) {
    return `${cleaned}\n\n登山團退費與取消規定怎麼算？\n${HOME_REFUND_SENTENCE}天數以出發日起算的日曆天與書面或 LINE 申請退團時間為準，詳見出團須知。`;
  }
  return cleaned;
}
