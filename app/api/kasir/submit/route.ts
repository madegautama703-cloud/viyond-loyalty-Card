import { NextResponse } from 'next/server';
import { classifyN8nWebhookResponse } from '@/lib/kasir-submit';

export const dynamic = 'force-dynamic';

const DEFAULT_WEBHOOK_PROD_URL =
  'https://n8n.srv2075779.hstgr.cloud/webhook/input-kasir-sissi';
const DEFAULT_WEBHOOK_TEST_URL =
  'https://n8n.srv2075779.hstgr.cloud/webhook-test/input-kasir-sissi';

export async function POST(request: Request) {
  const webhookProdUrl =
    process.env.KASIR_WEBHOOK_PROD_URL || DEFAULT_WEBHOOK_PROD_URL;
  const webhookTestUrl =
    process.env.KASIR_WEBHOOK_TEST_URL || DEFAULT_WEBHOOK_TEST_URL;

  try {
    const rawPayload = await request.json();
    const source =
      rawPayload && typeof rawPayload === 'object'
        ? { ...(rawPayload.body || {}), ...rawPayload }
        : {};

    const customerId = String(source.customerId ?? '').trim();
    if (!customerId) {
      return NextResponse.json(
        {
          success: false,
          confirmed: false,
          status: 'failed',
          message: 'Customer ID tidak boleh kosong.',
        },
        { status: 400 }
      );
    }

    const orderId = String(
      source.orderId ?? `ORD-${Math.floor(1000 + Math.random() * 9000)}`
    ).trim();

    const rawItems = Array.isArray(source.items)
      ? source.items
      : typeof source.items === 'string' && source.items.trim().length > 0
      ? [source.items.trim()]
      : [];
    const parsedItems: string[] = rawItems
      .map((item: unknown) => String(item ?? '').trim())
      .filter((item: string) => item.length > 0);
    const items: string[] =
      parsedItems.length > 0 ? parsedItems : ['Iced Latte'];

    const notes = String(source.notes ?? '').trim();
    const stampsBefore = Number.isFinite(Number(source.stampsBefore))
      ? Number(source.stampsBefore)
      : 0;
    const stampsAfter = Number.isFinite(Number(source.stampsAfter))
      ? Number(source.stampsAfter)
      : stampsBefore + 1;
    const timestamp = String(source.timestamp || new Date().toISOString());

    const coreData = {
      customerId,
      orderId,
      items,
      notes,
      stampsBefore,
      stampsAfter,
      timestamp,
    };

    // Dual-level JSON payload compatible with both root ($json.customerId)
    // and nested body ($json.body.customerId) expressions in n8n
    const payload = {
      customerId: coreData.customerId,
      orderId: coreData.orderId,
      items: coreData.items,
      notes: coreData.notes,
      stampsBefore: coreData.stampsBefore,
      stampsAfter: coreData.stampsAfter,
      timestamp: coreData.timestamp,
      body: {
        customerId: coreData.customerId,
        orderId: coreData.orderId,
        items: coreData.items,
        notes: coreData.notes,
        stampsBefore: coreData.stampsBefore,
        stampsAfter: coreData.stampsAfter,
        timestamp: coreData.timestamp,
      },
    };

    let webhookResponse: Response | null = null;
    let targetUrlUsed = webhookProdUrl;
    let lastError: unknown = null;

    // 1. Prioritaskan Production Webhook URL
    try {
      webhookResponse = await fetch(webhookProdUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify(payload),
      });

      // 2. Jika 404 (misal n8n sedang dalam sesi editor test mode), fallback ke /webhook-test/
      if (webhookResponse.status === 404 && webhookTestUrl !== webhookProdUrl) {
        targetUrlUsed = webhookTestUrl;
        webhookResponse = await fetch(webhookTestUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          cache: 'no-store',
          body: JSON.stringify(payload),
        });
      }
    } catch (prodErr) {
      lastError = prodErr;
      // 3. Jika fetch production gagal, coba test URL jika berbeda
      if (webhookTestUrl !== webhookProdUrl) {
        try {
          targetUrlUsed = webhookTestUrl;
          webhookResponse = await fetch(webhookTestUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            cache: 'no-store',
            body: JSON.stringify(payload),
          });
        } catch (testErr) {
          lastError = testErr;
        }
      }
    }

    if (!webhookResponse) {
      return NextResponse.json(
        {
          success: false,
          confirmed: false,
          status: 'failed',
          endpoint: targetUrlUsed,
          message:
            lastError instanceof Error && lastError.message
              ? `Tidak dapat menghubungi webhook n8n: ${lastError.message}`
              : 'Tidak dapat menghubungi webhook n8n.',
        },
        { status: 502 }
      );
    }

    const dataText = await webhookResponse.text();
    const classification = classifyN8nWebhookResponse(
      webhookResponse.status,
      dataText
    );

    if (classification.status === 'confirmed') {
      return NextResponse.json(
        {
          success: true,
          confirmed: true,
          status: 'confirmed',
          message: classification.message,
          confirmedStamps: classification.confirmedStamps,
          endpoint: targetUrlUsed,
          data: dataText,
        },
        { status: 200 }
      );
    }

    if (classification.status === 'pending') {
      return NextResponse.json(
        {
          success: false,
          confirmed: false,
          status: 'pending',
          message: classification.message,
          endpoint: targetUrlUsed,
          data: dataText,
        },
        { status: 202 }
      );
    }

    const errorHttpStatus =
      webhookResponse.status >= 400 ? webhookResponse.status : 502;

    return NextResponse.json(
      {
        success: false,
        confirmed: false,
        status: 'failed',
        endpoint: targetUrlUsed,
        httpStatus: webhookResponse.status,
        message: classification.message,
        data: dataText,
      },
      { status: errorHttpStatus }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        confirmed: false,
        status: 'failed',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Terjadi kesalahan internal saat mengirim pesanan.',
      },
      { status: 500 }
    );
  }
}
