const tgTrigger = trigger({ type: 'n8n-nodes-base.telegramTrigger', version: 1.5, config: { name: 'Telegram Updates', parameters: { updates: ['message'] }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const parseUpdate = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Parse Update', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $json.message?.chat?.id ?? '' }}"), type: 'string' },
  { id: 'cmd', name: 'cmd', value: expr("{{ (($json.message?.text ?? '').trim().split(/\\s+/)[0] ?? '').toLowerCase() }}"), type: 'string' },
  { id: 'arg', name: 'arg', value: expr("{{ (($json.message?.text ?? '').trim().split(/\\s+/)[1] ?? '') }}"), type: 'string' },
  { id: 'disputeArgsValid', name: 'disputeArgsValid', value: expr("{{ /^\\/dispute\\s+0x[0-9a-f]{64}$/i.test(($json.message?.text ?? '').trim()) }}"), type: 'boolean' },
  { id: 'apiUrl', name: 'apiUrl', value: placeholder('https://your-backend.example.com'), type: 'string' },
  { id: 'appUrl', name: 'appUrl', value: placeholder('https://your-frontend.example.com'), type: 'string' }
] } } } });

const route = switchCase({ version: 3.5, config: { name: 'Route Command', parameters: { mode: 'rules', rules: { values: [
  { outputKey: 'help', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'or', conditions: [
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/start' },
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/help' }
  ] } },
  { outputKey: 'status', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/status' }
  ] } },
  { outputKey: 'booking', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/booking' }
  ] } },
  { outputKey: 'terms', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/terms' }
  ] } },
  { outputKey: 'dispute', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
    { leftValue: expr("{{ $json.cmd }}"), operator: { type: 'string', operation: 'equals' }, rightValue: '/dispute' }
  ] } }
] }, options: { fallbackOutput: 'extra', renameFallbackOutput: 'Other' } } } });

const sendHelp = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Help', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ ['Lanna Concierge', '', '/status <orderId> - Quick Pay order status', '/booking <bookingId> - Protected Booking status', '/terms <bookingId> - Booking terms', '/dispute <bookingId> - open the app to enter evidence and review the fee', '', 'SIMULATED: no money was sent in this demo.'].join(String.fromCharCode(10)) }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchOrder = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Order', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/order/' + encodeURIComponent($json.arg) }}"), options: { response: { response: { neverError: true } } } } } });

const formatOrderReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Order Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Quick Pay order ' + $('Parse Update').item.json.arg, 'Status: ' + ($json.status ?? 'unknown'), $json.receipt ? 'Receipt: ' + $json.receipt.ref : '', $json.receipt ? 'Paid: ' + $json.receipt.usdc + ' USDC / ' + $json.receipt.thb + ' THB' : '', $json.receipt ? 'Rate: ' + $json.receipt.rate : '', $json.receipt ? 'tx: ' + $json.receipt.txHash : '', $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : '', '', 'SIMULATED: no money was sent.'].filter(Boolean).join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendOrderStatus = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Order Status', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchBooking = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Booking', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/booking/' + encodeURIComponent($json.arg) }}"), options: { response: { response: { neverError: true } } } } } });

const formatBookingReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Booking Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ (() => {\
    const ruled = $json.status === 'ruled';\
    const payout = ruled ? $json.rulingPayout : undefined;\
    const rulingTx = payout?.txHash;\
    const otherTxs = Array.isArray($json.txHashes) ? $json.txHashes.filter(hash => String(hash).toLowerCase() !== rulingTx?.toLowerCase()) : [];\
    return [\
    'Protected Booking ' + $('Parse Update').item.json.arg,\
    'Status: ' + ($json.status ?? 'unknown'),\
    $json.disputeId ? 'Dispute ID: ' + $json.disputeId : '',\
    ($json.ruling !== undefined && $json.ruling !== null) ? 'Ruling: ' + $json.ruling : '',\
    ruled ? (payout ? [\
      'Buyer payout: ' + payout.payerPaidUsdc + ' USDC',\
      'Seller payout: ' + payout.sellerPaidUsdc + ' USDC'\
    ].join(String.fromCharCode(10)) : 'Ruling payout amounts are unavailable.') : '',\
    rulingTx ? 'Ruling transaction: ' + rulingTx : '',\
    otherTxs.length ? 'tx: ' + otherTxs.join(', ') : '',\
    $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : '',\
    ruled ? '' : 'Money stays in the contract until release or ruling.'\
    ].filter(Boolean).join(String.fromCharCode(10));\
  })() }}"), type: 'string' }
] } } } });

const sendBookingStatus = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Booking Status', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchTerms = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Terms', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/booking/' + encodeURIComponent($json.arg) + '/terms' }}"), options: { response: { response: { neverError: true } } } } } });

const formatTermsReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Terms Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Booking terms ' + $('Parse Update').item.json.arg, '', $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : String(typeof $json === 'string' ? $json : ($json.terms ?? $json.text ?? $json.data ?? JSON.stringify($json))).slice(0, 3000)].join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendTerms = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Terms', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const hasDisputeArgs = ifElse({ version: 2.2, config: { name: 'Has Dispute Args', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
  { leftValue: expr("{{ $json.disputeArgsValid }}"), operator: { type: 'boolean', operation: 'true', singleValue: true } }
] } } } });

const sendDisputeReply = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: {
  name: 'Send Dispute Reply',
  parameters: {
    resource: 'message',
    operation: 'sendMessage',
    chatId: expr("{{ $json.chatId }}"),
    text: 'Open Soi and connect the wallet that paid for this booking. Enter and sign your evidence in the app, then review the arbitration fee before signing the dispute transaction.',
    replyMarkup: 'inlineKeyboard',
    inlineKeyboard: { rows: [{ row: { buttons: [{
      text: 'Open dispute in Soi',
      additionalFields: { url: expr("{{ $json.appUrl.replace(/[/]+$/, '') + '/bookings/' + $json.arg.toLowerCase() + '/dispute' }}") }
    }] } }] },
    additionalFields: { appendAttribution: false }
  },
  credentials: { telegramApi: newCredential('Telegram Bot') }
} });

const sendDisputeUsage = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Dispute Usage', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: 'Send /dispute <bookingId> with the full booking ID (0x and 64 hex digits). Enter your evidence in the app.', additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const sendUnknown = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Unknown Command', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: 'Unknown command. Send /help to see what I can do.', additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const receiptWebhook = trigger({ type: 'n8n-nodes-base.webhook', version: 2.3, config: { name: 'Settlement Receipt Webhook', parameters: { httpMethod: 'POST', path: 'tourist-concierge/receipt', responseMode: 'onReceived' } } });

const receiptConfig = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Receipt Config', parameters: { mode: 'manual', includeOtherFields: true, assignments: { assignments: [
  { id: 'webhookSecret', name: 'webhookSecret', value: placeholder('change-me-shared-secret'), type: 'string' },
  { id: 'demoChatId', name: 'demoChatId', value: placeholder('your-telegram-chat-id'), type: 'string' }
] } } } });

const mapReceipt = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Map Receipt', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'secretOk', name: 'secretOk', value: expr("{{ (($json.headers?.['x-webhook-secret'] ?? '') === $json.webhookSecret) }}"), type: 'boolean' },
  { id: 'chatId', name: 'chatId', value: expr("{{ String($json.body?.chatId ?? $json.chatId ?? $json.demoChatId ?? '') }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Quick Pay receipt ' + ($json.body?.receipt?.ref ?? 'n/a'), 'Order: ' + ($json.body?.orderId ?? 'n/a'), 'Paid: ' + ($json.body?.receipt?.usdc ?? '?') + ' USDC / ' + ($json.body?.receipt?.thb ?? '?') + ' THB', 'Rate: ' + ($json.body?.receipt?.rate ?? '?'), 'tx: ' + ($json.body?.receipt?.txHash ?? '?'), 'transRefHash: ' + ($json.body?.receipt?.transRefHash ?? '?'), '', 'SIMULATED: no money was sent.'].join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const verifySecret = ifElse({ version: 2.2, config: { name: 'Verify Secret', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
  { leftValue: expr("{{ $json.secretOk }}"), operator: { type: 'boolean', operation: 'true', singleValue: true } }
] } } } });

const pushReceipt = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Push Receipt', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

export default workflow('tourist-concierge', 'Tourist Concierge (Telegram)', { settings: { timezone: 'Asia/Bangkok' } })
  .add(tgTrigger).to(parseUpdate).to(route
    .onCase(0, sendHelp)
    .onCase(1, fetchOrder.to(formatOrderReply).to(sendOrderStatus))
    .onCase(2, fetchBooking.to(formatBookingReply).to(sendBookingStatus))
    .onCase(3, fetchTerms.to(formatTermsReply).to(sendTerms))
    .onCase(4, hasDisputeArgs.onTrue(sendDisputeReply).onFalse(sendDisputeUsage))
    .onCase(5, sendUnknown))
  .add(receiptWebhook).to(receiptConfig).to(mapReceipt).to(verifySecret.onTrue(pushReceipt))
  .group('Command Router', [parseUpdate, route, sendHelp, sendUnknown], { description: 'Parses the Telegram update, routes the command, answers /help and unknown text.' })
  .group('Quick Pay lookup', [fetchOrder, formatOrderReply, sendOrderStatus], { description: 'Fetches GET /api/order/:id and replies with status and receipt.' })
  .group('Booking lookup', [fetchBooking, formatBookingReply, sendBookingStatus], { description: 'Fetches GET /api/booking/:id and replies with status, dispute, ruling and confirmed payouts.' })
  .group('Terms lookup', [fetchTerms, formatTermsReply, sendTerms], { description: 'Fetches the booking terms text and sends it to the tourist.' })
  .group('Dispute assist', [hasDisputeArgs, sendDisputeReply, sendDisputeUsage], { description: 'Validates the booking ID and links to the in-app dispute form.' })
  .group('Settlement receipt push', [receiptConfig, mapReceipt, verifySecret, pushReceipt], { description: 'Receives the settled order webhook and pushes the simulated receipt to Telegram.' });
