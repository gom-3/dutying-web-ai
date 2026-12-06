import i18n from '@/i18n';

/** Preserve server wording while making each sentence or supplied bullet readable. */
export function failureMessagePoints(message: string): string[] {
    return message
        .split(/(?:\r?\n)+|(?<=[.!?])\s+|(?<=[。！？])/u)
        .map((line) => line.replace(/^\s*[-•]\s*/, '').trim())
        .filter(Boolean);
}

const previousGenericNotices = new Set([
    '아직 요청을 반영하지 않았어요. 아래 안내를 확인해 주세요.',
    'Could not process the request. Please try again.',
    'リクエストを処理できませんでした。もう一度お試しください。',
    '未能处理请求，请重试。',
    '未能處理請求，請重試。',
    'ไม่สามารถดำเนินการตามคำขอได้ โปรดลองอีกครั้ง',
    'Không thể xử lý yêu cầu. Vui lòng thử lại.',
]);

/** Only known UI notices are translated; user text and server diagnostics stay intact. */
export function localizeStoredFailureMessage(message: string): string {
    if (previousGenericNotices.has(message)) return i18n.t('aiAdjust.failed');

    const keys = ['aiAdjust.failed', 'aiAutofillUi.adjustmentFailed', 'page.makeShift.aiRefill.adjust.failed'];

    for (const key of keys) {
        if (['ko', 'en', 'ja', 'zh', 'zh-TW', 'th', 'vi'].some((language) => i18n.getFixedT(language)(key) === message)) return i18n.t(key);
    }

    return message;
}
