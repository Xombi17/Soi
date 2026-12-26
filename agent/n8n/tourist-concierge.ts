const tgTrigger = trigger({ type: 'n8n-nodes-base.telegramTrigger', version: 1.5, config: { name: 'Telegram Updates', parameters: { updates: ['message'] }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const parseUpdate = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Parse Update', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $json.message?.chat?.id ?? '' }}"), type: 'string' },
  { id: 'text', name: 'text', value: expr("{{ ($json.message?.text ?? '').trim() }}"), type: 'string' },
  { id: 'cmd', name: 'cmd', value: expr("{{ (($json.message?.text ?? '').trim().split(' ')[0] ?? '').toLowerCase() }}"), type: 'string' },
  { id: 'arg', name: 'arg', value: expr("{{ (($json.message?.text ?? '').trim().split(' ')[1] ?? '') }}"), type: 'string' },
  { id: 'complaint', name: 'complaint', value: expr("{{ (($json.message?.text ?? '').trim().split(' ').slice(2).join(' ')) }}"), type: 'string' },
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

const sendHelp = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Help', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ ['Lanna Concierge', '', '/status <orderId> - Quick Pay order status', '/booking <bookingId> - Protected Booking status', '/terms <bookingId> - Booking terms', '/dispute <bookingId> <what went wrong> - send evidence and see the arbitration fee', '', 'SIMULATED: no money was sent in this demo.'].join(String.fromCharCode(10)) }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchOrder = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Order', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/order/' + encodeURIComponent($json.arg) }}"), options: { response: { response: { neverError: true } } } } } });

const formatOrderReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Order Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Quick Pay order ' + $('Parse Update').item.json.arg, 'Status: ' + ($json.status ?? 'unknown'), $json.receipt ? 'Receipt: ' + $json.receipt.ref : '', $json.receipt ? 'Paid: ' + $json.receipt.usdc + ' USDC / ' + $json.receipt.thb + ' THB' : '', $json.receipt ? 'Rate: ' + $json.receipt.rate : '', $json.receipt ? 'tx: ' + $json.receipt.txHash : '', $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : '', '', 'SIMULATED: no money was sent.'].filter(Boolean).join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendOrderStatus = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Order Status', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchBooking = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Booking', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/booking/' + encodeURIComponent($json.arg) }}"), options: { response: { response: { neverError: true } } } } } });

const formatBookingReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Booking Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Protected Booking ' + $('Parse Update').item.json.arg, 'Status: ' + ($json.status ?? 'unknown'), $json.disputeId ? 'Dispute ID: ' + $json.disputeId : '', ($json.ruling !== undefined && $json.ruling !== null) ? 'Ruling: ' + $json.ruling : '', (Array.isArray($json.txHashes) && $json.txHashes.length) ? 'tx: ' + $json.txHashes.join(', ') : '', $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : '', '', 'Money stays in the contract until release or ruling.'].filter(Boolean).join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendBookingStatus = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Booking Status', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const fetchTerms = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Fetch Terms', parameters: { method: 'GET', url: expr("{{ $json.apiUrl + '/api/booking/' + encodeURIComponent($json.arg) + '/terms' }}"), options: { response: { response: { neverError: true } } } } } });

const formatTermsReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Terms Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Booking terms ' + $('Parse Update').item.json.arg, '', $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : String(typeof $json === 'string' ? $json : ($json.terms ?? $json.text ?? $json.data ?? JSON.stringify($json))).slice(0, 3000)].join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendTerms = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Terms', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const hasDisputeArgs = ifElse({ version: 2.2, config: { name: 'Has Dispute Args', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, combinator: 'and', conditions: [
  { leftValue: expr("{{ $json.arg.trim() }}"), operator: { type: 'string', operation: 'notEmpty', singleValue: true } },
  { leftValue: expr("{{ $json.complaint.trim() }}"), operator: { type: 'string', operation: 'notEmpty', singleValue: true } }
] } } } });

const submitEvidence = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Submit Evidence', parameters: { method: 'POST', url: expr("{{ $json.apiUrl + '/api/booking/' + encodeURIComponent($json.arg) + '/evidence' }}"), sendBody: true, contentType: 'json', specifyBody: 'keypair', bodyParameters: { parameters: [ { name: 'text', value: expr("{{ $json.complaint }}") } ] }, options: { response: { response: { neverError: true } } } } } });

const prepareDispute = node({ type: 'n8n-nodes-base.httpRequest', version: 4.5, config: { name: 'Prepare Dispute', parameters: { method: 'POST', url: expr("{{ $('Parse Update').item.json.apiUrl + '/api/booking/' + encodeURIComponent($('Parse Update').item.json.arg) + '/dispute' }}"), sendBody: true, contentType: 'json', specifyBody: 'keypair', bodyParameters: { parameters: [ { name: 'evidenceUri', value: expr("{{ $('Submit Evidence').item.json.evidenceUri ?? '' }}") } ] }, options: { response: { response: { neverError: true } } } } } });

const formatDisputeReply = node({ type: 'n8n-nodes-base.set', version: 3.5, config: { name: 'Format Dispute Reply', parameters: { mode: 'manual', includeOtherFields: false, assignments: { assignments: [
  { id: 'chatId', name: 'chatId', value: expr("{{ $('Parse Update').item.json.chatId }}"), type: 'string' },
  { id: 'bookingId', name: 'bookingId', value: expr("{{ $('Parse Update').item.json.arg }}"), type: 'string' },
  { id: 'appUrl', name: 'appUrl', value: expr("{{ $('Parse Update').item.json.appUrl }}"), type: 'string' },
  { id: 'message', name: 'message', value: expr("{{ ['Dispute prepared for booking ' + $('Parse Update').item.json.arg, 'Evidence saved: ' + ($('Submit Evidence').item.json.evidenceUri ?? 'not saved'), $json.error ? 'Error: ' + $json.error.code + ' - ' + $json.error.message : 'Arbitration fee: ' + ($json.arbitrationCost ? Number($json.arbitrationCost) / 1e18 : '?') + ' ETH', 'You pay this fee, and it is not returned whatever the ruling.', '', 'Open the app to sign and file the dispute.'].filter(Boolean).join(String.fromCharCode(10)) }}"), type: 'string' }
] } } } });

const sendDisputeReply = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Dispute Reply', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $json.chatId }}"), text: expr("{{ $json.message }}"), replyMarkup: 'inlineKeyboard', inlineKeyboard: { rows: [ { row: { buttons: [ { text: 'Open app to sign', additionalFields: { url: expr("{{ $json.appUrl + '/bookings/' + $json.bookingId }}") } } ] } } ] }, additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

const sendDisputeUsage = node({ type: 'n8n-nodes-base.telegram', version: 1.3, config: { name: 'Send Dispute Usage', parameters: { resource: 'message', operation: 'sendMessage', chatId: expr("{{ $('Parse Update').item.json.chatId }}"), text: 'Usage: /dispute <bookingId> <what went wrong>', additionalFields: { appendAttribution: false } }, credentials: { telegramApi: newCredential('Telegram Bot') } } });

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
    .onCase(4, hasDisputeArgs.onTrue(submitEvidence.to(prepareDispute).to(formatDisputeReply).to(sendDisputeReply)).onFalse(sendDisputeUsage))
    .onCase(5, sendUnknown))
  .add(receiptWebhook).to(receiptConfig).to(mapReceipt).to(verifySecret.onTrue(pushReceipt))
  .group('Command Router', [parseUpdate, route, sendHelp, sendUnknown], { description: 'Parses the Telegram update, routes the command, answers /help and unknown text.' })
  .group('Quick Pay lookup', [fetchOrder, formatOrderReply, sendOrderStatus], { description: 'Fetches GET /api/order/:id and replies with status and receipt.' })
  .group('Booking lookup', [fetchBooking, formatBookingReply, sendBookingStatus], { description: 'Fetches GET /api/booking/:id and replies with status, dispute and ruling.' })
  .group('Terms lookup', [fetchTerms, formatTermsReply, sendTerms], { description: 'Fetches the booking terms text and sends it to the tourist.' })
  .group('Dispute assist', [submitEvidence, prepareDispute, formatDisputeReply, sendDisputeReply], { description: 'Posts evidence, prepares the dispute tx and shows the fee before signing.' })
  .group('Settlement receipt push', [receiptConfig, mapReceipt, verifySecret, pushReceipt], { description: 'Receives the settled order webhook and pushes the simulated receipt to Telegram.' });
