import { formatKoreanDate, nowIso } from "../date";
import { appendStateEvent, getBriefingByDate, getDb } from "../db";
import type { DailyBriefing, DeliveryChannel, DeliveryReceipt } from "../types";

export interface DeliveryProvider {
  name: string;
  channel: DeliveryChannel;
  sendMorningBriefing(briefing: DailyBriefing, appBaseUrl: string): Promise<DeliveryReceipt>;
}

/**
 * Format a concise, 100% pure Korean morning notification message
 * sent before the morning ordering cutoff (오전 10시).
 */
export function buildPureKoreanPushMessage(briefing: DailyBriefing, appBaseUrl: string): string {
  const dateLabel = formatKoreanDate(briefing.briefing_date);
  const today = briefing.weather.days[0];
  const air = briefing.weather.airQuality;

  const increases = briefing.current_plan
    .filter((item) => item.directionKo === "늘리기")
    .map((item) => item.categoryKo)
    .slice(0, 3);

  const lines = [
    `[위례중앙광장 편의점] ${dateLabel} 아침 발주 안내`,
    today
      ? `오늘 날씨: ${today.conditionKo} (${today.tempMin}도 ~ ${today.tempMax}도, 비 ${today.precipProb}%) · 미세먼지 ${air.gradeKo}`
      : `오늘 미세먼지: ${air.gradeKo}`,
    increases.length > 0
      ? `오늘 넉넉히 챙길 품목: ${increases.join(", ")}`
      : "오늘 수량은 평소 기준으로 무난하게 잡았습니다.",
    "오전 10시 발주 마감 전에 눌러서 확인하고 편하게 조정해 주세요.",
    appBaseUrl ? `바로 열기: ${appBaseUrl.replace(/\/$/, "")}/` : "",
  ].filter(Boolean);

  return lines.join("\n");
}

/**
 * Default zero-key provider: logs the pure Korean push message and optionally
 * forwards a JSON payload to DELIVERY_WEBHOOK_URL (e.g., Slack/Discord/n8n/Make).
 */
export class ConsoleWebhookDeliveryProvider implements DeliveryProvider {
  name = "console-webhook";
  channel: DeliveryChannel;
  private webhookUrl?: string;

  constructor(webhookUrl?: string) {
    this.webhookUrl = webhookUrl;
    this.channel = webhookUrl ? "webhook" : "console_preview";
  }

  async sendMorningBriefing(briefing: DailyBriefing, appBaseUrl: string): Promise<DeliveryReceipt> {
    const messagePreviewKo = buildPureKoreanPushMessage(briefing, appBaseUrl);
    const deliveredAt = nowIso();

    if (this.webhookUrl) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(this.webhookUrl, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            storeId: "wirye-central-plaza",
            briefingDate: briefing.briefing_date,
            messageKo: messagePreviewKo,
            appUrl: appBaseUrl,
          }),
        });
        clearTimeout(timeout);

        if (!res.ok) {
          return {
            status: "failed",
            provider: this.name,
            channel: "webhook",
            deliveredAt,
            messagePreviewKo,
            externalId: null,
            error: `Webhook returned HTTP ${res.status}`,
          };
        }

        return {
          status: "sent",
          provider: this.name,
          channel: "webhook",
          deliveredAt,
          messagePreviewKo,
          externalId: `webhook-${briefing.briefing_date}-${Date.now()}`,
        };
      } catch (err) {
        return {
          status: "failed",
          provider: this.name,
          channel: "webhook",
          deliveredAt,
          messagePreviewKo,
          externalId: null,
          error: err instanceof Error ? err.message : "Webhook delivery failed",
        };
      }
    }

    return {
      status: "sent",
      provider: this.name,
      channel: "console_preview",
      deliveredAt,
      messagePreviewKo,
      externalId: `preview-${briefing.briefing_date}-${Date.now()}`,
    };
  }
}

/**
 * Modular KakaoTalk AlimTalk adapter scaffold.
 * Activates automatically when KAKAO_ALIMTALK_ENDPOINT, KAKAO_ALIMTALK_API_KEY,
 * KAKAO_SENDER_KEY, and OWNER_PHONE_NUMBER are configured in environment variables.
 */
export class KakaoAlimTalkDeliveryProvider implements DeliveryProvider {
  name = "kakao-alimtalk";
  channel: DeliveryChannel = "kakao_alimtalk";
  private config: {
    endpoint: string;
    apiKey: string;
    senderKey: string;
    templateCode: string;
    recipientPhone: string;
  };

  constructor(config: {
    endpoint: string;
    apiKey: string;
    senderKey: string;
    templateCode: string;
    recipientPhone: string;
  }) {
    this.config = config;
  }

  async sendMorningBriefing(briefing: DailyBriefing, appBaseUrl: string): Promise<DeliveryReceipt> {
    const messagePreviewKo = buildPureKoreanPushMessage(briefing, appBaseUrl);
    const deliveredAt = nowIso();

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(this.config.endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          senderKey: this.config.senderKey,
          templateCode: this.config.templateCode,
          recipientNo: this.config.recipientPhone,
          content: messagePreviewKo,
          buttons: [
            {
              type: "WL",
              name: "오늘 발주 열기",
              linkMobile: `${appBaseUrl.replace(/\/$/, "")}/`,
              linkPc: `${appBaseUrl.replace(/\/$/, "")}/`,
            },
          ],
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) {
        return {
          status: "failed",
          provider: this.name,
          channel: this.channel,
          deliveredAt,
          messagePreviewKo,
          externalId: null,
          error: `Kakao AlimTalk endpoint returned HTTP ${res.status}`,
        };
      }

      return {
        status: "sent",
        provider: this.name,
        channel: this.channel,
        deliveredAt,
        messagePreviewKo,
        externalId: `kakao-${briefing.briefing_date}-${Date.now()}`,
      };
    } catch (err) {
      return {
        status: "failed",
        provider: this.name,
        channel: this.channel,
        deliveredAt,
        messagePreviewKo,
        externalId: null,
        error: err instanceof Error ? err.message : "Kakao AlimTalk request failed",
      };
    }
  }
}

export function resolveDeliveryProvider(): DeliveryProvider {
  const kakaoEndpoint = process.env.KAKAO_ALIMTALK_ENDPOINT;
  const kakaoApiKey = process.env.KAKAO_ALIMTALK_API_KEY;
  const kakaoSenderKey = process.env.KAKAO_SENDER_KEY;
  const ownerPhone = process.env.OWNER_PHONE_NUMBER;

  if (kakaoEndpoint && kakaoApiKey && kakaoSenderKey && ownerPhone) {
    return new KakaoAlimTalkDeliveryProvider({
      endpoint: kakaoEndpoint,
      apiKey: kakaoApiKey,
      senderKey: kakaoSenderKey,
      templateCode: process.env.KAKAO_TEMPLATE_CODE ?? "CONVINI_MORNING_BRIEFING",
      recipientPhone: ownerPhone,
    });
  }

  return new ConsoleWebhookDeliveryProvider(process.env.DELIVERY_WEBHOOK_URL);
}

/**
 * Push a morning briefing via the active DeliveryProvider and record
 * delivery metadata + append-only state_event in SQLite.
 */
export async function deliverMorningBriefing(params: {
  briefing: DailyBriefing;
  appBaseUrl?: string;
  actor?: "system" | "admin";
}): Promise<{ briefing: DailyBriefing; receipt: DeliveryReceipt }> {
  const provider = resolveDeliveryProvider();
  const baseUrl = params.appBaseUrl ?? process.env.APP_BASE_URL ?? "";
  const receipt = await provider.sendMorningBriefing(params.briefing, baseUrl);

  const db = getDb();
  const ts = nowIso();
  const nextStatus =
    params.briefing.status === "generated" && receipt.status === "sent"
      ? "delivered"
      : params.briefing.status;

  db.prepare(
    `UPDATE daily_briefings
     SET status = ?, delivered_at = ?, delivery_channel = ?, delivery_status = ?, updated_at = ?
     WHERE briefing_date = ?`
  ).run(
    nextStatus,
    receipt.status === "sent" ? receipt.deliveredAt : params.briefing.delivered_at,
    receipt.channel,
    receipt.status,
    ts,
    params.briefing.briefing_date
  );

  appendStateEvent(params.briefing.briefing_date, "delivered", params.actor ?? "system", {
    provider: receipt.provider,
    channel: receipt.channel,
    deliveryStatus: receipt.status,
    externalId: receipt.externalId,
    error: receipt.error ?? null,
    previewKo: receipt.messagePreviewKo.slice(0, 120),
  });

  const updated = getBriefingByDate(params.briefing.briefing_date) ?? params.briefing;
  return { briefing: updated, receipt };
}
