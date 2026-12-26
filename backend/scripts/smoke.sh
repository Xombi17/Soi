#!/usr/bin/env bash
# Phase 2 "done means" check (spec 4.2): every route of the API on the mock chain.
#
#   smoke.sh            starts the built server, checks it, stops it
#   smoke.sh BASE_URL   only sends requests; the target must allow DEMO_PROXY and DEMO_SELLER and
#                       leave AUTH_REQUIRED and APP_CHECK off
set -euo pipefail

# Fake on purpose. The frontend uses the same ones: see backend/README.md.
DEMO_PROXY=0066000000000
DEMO_SELLER=0x000000000000000000000000000000000000dEaD
DEMO_QR=00020101021129370016A000000677010111011300660000000005802TH530376463048956

# Valid QR for a proxy id that is not allowed, and the demo QR with its CRC broken.
OTHER_QR=00020101021129370016A000000677010111011300660000000015802TH530376463047967
BAD_CRC_QR=${DEMO_QR%????}0000
OTHER_SELLER=0x000000000000000000000000000000000000bEEF
PAYER=0x000000000000000000000000000000000000bEEF
ZERO_HASH=0x0000000000000000000000000000000000000000000000000000000000000000

for tool in curl jq node; do
  command -v "$tool" >/dev/null || { echo "smoke.sh needs $tool" >&2; exit 1; }
done

BACKEND_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TMP=$(mktemp -d)
SERVER_PID=

cleanup() {
  if [[ -n $SERVER_PID ]]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

BASE=${1:-}
BASE=${BASE%/}
if [[ -z $BASE ]]; then
  [[ -f $BACKEND_DIR/.next/BUILD_ID ]] || {
    echo "no build found, run first: pnpm --filter @ethcm/backend build" >&2
    exit 1
  }
  port=$(node -e 'const s = require("net").createServer().listen(0, "127.0.0.1", () => {
    console.log(s.address().port); s.close();
  })')
  BASE=http://127.0.0.1:$port
  (
    cd "$BACKEND_DIR"
    next_bin=$(node -p 'require.resolve("next/dist/bin/next")')
    # Set but empty, so Next does not fill them from .env.local and write to the real database.
    BANK_MODE=simulated CHAIN_MODE=mock BOOKING_MODE=mock ALLOWED_QR_OR_WALLETS="$DEMO_PROXY,$DEMO_SELLER" PUBLIC_API_URL="$BASE" \
      UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= SELLER_AGENT_KEY= \
      AUTH_REQUIRED=off FIREBASE_PROJECT_ID= AGENT_API_KEY= \
      APP_CHECK=off FIREBASE_PROJECT_NUMBER= FIREBASE_APP_IDS= \
      exec node "$next_bin" start -H 127.0.0.1 -p "$port"
  ) >"$TMP/server.log" 2>&1 &
  SERVER_PID=$!

  deadline=$((SECONDS + 15))
  until curl -sf --max-time 1 "$BASE/api/health" >/dev/null 2>&1; do
    if ! kill -0 "$SERVER_PID" 2>/dev/null || ((SECONDS >= deadline)); then
      echo "server did not become healthy within 15 s:" >&2
      cat "$TMP/server.log" >&2
      exit 1
    fi
    sleep 0.2
  done
fi
echo "smoke: $BASE"

CHECKS=0
FAILED=0
ok() {
  CHECKS=$((CHECKS + 1))
  echo "ok    $1"
}
fail() {
  CHECKS=$((CHECKS + 1))
  FAILED=$((FAILED + 1))
  echo "FAIL  $1"
  echo "      ${2:0:300}"
}

# request METHOD URL [JSON]: sets STATUS and BODY, and leaves the exact bytes in $TMP/body.
request() {
  local data=()
  if (($# > 2)); then data=(-H 'content-type: application/json' --data-raw "$3"); fi
  : >"$TMP/body"
  if [[ -z $2 ]]; then
    STATUS=000 BODY="no URL: an earlier response lacked it"
    return
  fi
  # The + form: bash before 4.4 (macOS) calls an empty array unbound under set -u.
  STATUS=$(curl -s --max-time 10 -X "$1" ${data[@]+"${data[@]}"} -o "$TMP/body" -w '%{http_code}' "$2") || true
  BODY=$(<"$TMP/body")
}

# expect NAME STATUS JQ_FILTER [JQ_ARGS...]: checks the last request.
expect() {
  local name=$1 status=$2 filter=$3
  shift 3
  if [[ $STATUS == "$status" ]] && jq -e "$@" "$filter" <<<"$BODY" >/dev/null 2>&1; then
    ok "$name"
  else
    fail "$name" "HTTP $STATUS $BODY"
  fi
}

# field JQ_PATH: a value from the last response, or nothing.
field() {
  jq -r "$1 // empty" <<<"$BODY" 2>/dev/null || true
}

random_hex32() {
  node -e 'console.log("0x" + require("crypto").randomBytes(32).toString("hex"))'
}

quote_body() {
  jq -nc --arg qr "$1" --arg thb "$2" --arg payer "$PAYER" \
    '{qrPayload: $qr, thbAmount: $thb, payer: $payer}'
}

booking_body() {
  jq -nc --arg seller "$1" --argjson serviceTime "$(($(date +%s) + 86400))" \
    '{itemRef: "Smoke test booking", seller: $seller, amountUsdc: "2.50", serviceTime: $serviceTime}'
}

request GET "$BASE/api/health"
expect "health: mode is mock" 200 '.ok == true and .mode == "mock"'
if ((FAILED)); then
  echo "smoke: not a healthy mock server, stopping" >&2
  exit 1
fi

headers=$(curl -s --max-time 10 -D - -o /dev/null -X OPTIONS \
  -H 'Origin: http://localhost:3000' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type, x-evidence-expires-at, x-evidence-signature' \
  "$BASE/api/booking/$(random_hex32)/evidence" | tr -d '\r') || true
if grep -q '^HTTP/[0-9.]* 20[04]' <<<"$headers" &&
  grep -qi '^access-control-allow-origin: .' <<<"$headers" &&
  grep -qi '^access-control-allow-methods: .*POST' <<<"$headers" &&
  grep -qi '^access-control-allow-headers: .*content-type.*x-evidence-expires-at.*x-evidence-signature.*x-firebase-appcheck' <<<"$headers"; then
  ok "CORS preflight"
else
  fail "CORS preflight" "$headers"
fi

headers=$(curl -s --max-time 10 -D - -o /dev/null "$BASE/api/health" | tr -d '\r') || true
# Exact lines: a header set twice would arrive as one with a list.
if grep -qix 'x-content-type-options: nosniff' <<<"$headers" &&
  grep -qix "content-security-policy: default-src 'none'; frame-ancestors 'none'" <<<"$headers" &&
  grep -qix 'referrer-policy: no-referrer' <<<"$headers" &&
  ! grep -qi '^x-powered-by:' <<<"$headers"; then
  ok "security headers"
else
  fail "security headers" "$headers"
fi

# Accounts
account_preflight() {
  curl -s --max-time 10 -D - -o /dev/null -X OPTIONS \
    -H "Origin: $1" \
    -H "Access-Control-Request-Method: $2" \
    -H 'Access-Control-Request-Headers: authorization, content-type, x-firebase-appcheck' \
    "$BASE$3" | tr -d '\r'
}

for method in PATCH DELETE PUT; do
  path=/api/me
  if [[ $method == PUT ]]; then path=/api/me/traveller-check; fi
  headers=$(account_preflight 'http://localhost:3000' "$method" "$path") || true
  if grep -q '^HTTP/[0-9.]* 20[04]' <<<"$headers" &&
    grep -qix 'access-control-allow-origin: http://localhost:3000' <<<"$headers" &&
    grep -qi "^access-control-allow-methods: .*$method" <<<"$headers" &&
    grep -qi '^access-control-allow-headers: .*authorization.*content-type.*x-firebase-appcheck' <<<"$headers" &&
    grep -qi '^vary: .*origin' <<<"$headers"; then
    ok "account CORS preflight allows $method"
  else
    fail "account CORS preflight allows $method" "$headers"
  fi
done

headers=$(account_preflight 'http://localhost:30001' DELETE /api/me) || true
if grep -q '^HTTP/[0-9.]* 20[04]' <<<"$headers" &&
  ! grep -qi '^access-control-allow-origin:' <<<"$headers"; then
  ok "account CORS excludes a lookalike origin"
else
  fail "account CORS excludes a lookalike origin" "$headers"
fi

request GET "$BASE/api/me"
expect "profile without a token is 401" 401 '.error.code == "UNAUTHENTICATED"'

# Quick Pay
request POST "$BASE/api/quote" "$(quote_body "$DEMO_QR" 100)"
expect "quote for the demo QR" 200 \
  '(.quote.orderId | length) == 66 and (.signature | length) == 132 and .merchant.maskedId == "****0000"'
ORDER=$(field .quote.orderId)

request POST "$BASE/api/quote" "$(quote_body "$BAD_CRC_QR" 100)"
expect "quote with a bad CRC is BAD_QR" 400 '.error.code == "BAD_QR"'
request POST "$BASE/api/quote/preview" "$(jq -nc --arg qr "$OTHER_QR" '{qrPayload:$qr,thbAmount:"100"}')"
expect "external PromptPay QR gets an unsigned preview" 200 \
  '.eligible == false and .thbSatang == "10000" and (.feeMicro | tonumber) > 0 and .signature == null and .quote == null and .orderId == null'

request POST "$BASE/api/quote" "$(quote_body "$OTHER_QR" 100)"
expect "quote for another QR is NOT_ALLOWED" 403 '.error.code == "NOT_ALLOWED"'
request POST "$BASE/api/quote" "$(quote_body "$DEMO_QR" 1000)"
expect "quote over 5 USDC is OVER_CAP" 400 '.error.code == "OVER_CAP"'

request GET "$BASE/api/order/$ORDER"
expect "order is quoted" 200 '.status == "quoted"'

request POST "$BASE/api/settle" \
  "$(jq -nc --arg o "$ORDER" --arg t "$ZERO_HASH" '{orderId: $o, txHash: $t}')"
expect "settle with a zero tx hash is TX_NOT_FOUND" 404 '.error.code == "TX_NOT_FOUND"'

# A fresh tx hash each run: the mock refuses one that already paid another order.
settle=$(jq -nc --arg o "$ORDER" --arg t "$(random_hex32)" '{orderId: $o, txHash: $t}')
pids=()
for i in 1 2 3 4 5; do
  curl -s --max-time 10 -X POST -H 'content-type: application/json' --data-raw "$settle" \
    -o "$TMP/settle$i" -w '%{http_code}' "$BASE/api/settle" >"$TMP/status$i" &
  pids+=($!)
done
wait "${pids[@]}" || true
statuses=$(for i in 1 2 3 4 5; do echo "$(<"$TMP/status$i")"; done | sort -u)
request POST "$BASE/api/settle" "$settle"
refs=$({ cat "$TMP"/settle[1-5] && echo "$BODY"; } | jq -r '.receipt.ref // empty' | sort -u) || true
if [[ $statuses == 200 && $refs =~ ^DEMO-[0-9]{4,}$ ]]; then
  ok "5 parallel settles and one more give one ref: $refs"
else
  fail "5 parallel settles and one more give one ref" "HTTP ${statuses//$'\n'/,} refs ${refs//$'\n'/,}"
fi
expect "order is settled" 200 '.status == "settled" and .receipt.ref == $ref' --arg ref "$refs"
receipt=$(jq -cS '.receipt' <<<"$BODY" 2>/dev/null) || receipt=null

request GET "$BASE/api/order/$ORDER"
expect "order returns the same receipt" 200 '.receipt != null and .receipt == $receipt' \
  --argjson receipt "${receipt:-null}"

# Bank rail: the payout stays simulated; the sandbox adapter is exercised by its own demo script.
request GET "$BASE/api/order/$ORDER/payout"
expect "payout record names the rail" 200 \
  '.ref == $ref and .provider == "simulated" and .mode == "simulated" and .simulated == true and .message == "SIMULATED: no money was sent"' \
  --arg ref "$refs"
request GET "$BASE/api/bank/health"
expect "bank health on the simulator" 200 '.ok == true and .provider == "simulated" and .mode == "simulated"'
request POST "$BASE/api/bank/slip/verify" '{"transRef":"REF12345","sendingBank":"014","expectedThb":"1.00"}'
expect "bank slip verify on the simulator" 200 \
  '.verified == true and .amountThb == "1.00" and .amountMatches == true and .sandbox == true'
request POST "$BASE/api/bank/slip/verify" '{"transRef":"REF12345","sendingBank":"014","expectedThb":"2.00"}'
expect "bank slip verify flags a different amount" 200 '.verified == true and .amountMatches == false'

request GET "$BASE/api/order/$(random_hex32)"
expect "unknown order is 404" 404 '.error.code == "TX_NOT_FOUND"'

# Protected Booking
request POST "$BASE/api/booking" "$(booking_body "$DEMO_SELLER")"
expect "booking created" 200 '(.bookingId | length) == 66 and (.termsHash | length) == 66'
BOOKING=$(field .bookingId)
terms_uri=$(field .termsUri)
terms_hash=$(field .termsHash)

request POST "$BASE/api/booking" "$(booking_body "$OTHER_SELLER")"
expect "booking for another seller is NOT_ALLOWED" 403 '.error.code == "NOT_ALLOWED"'

request GET "$terms_uri"
# Hashed from the file: a shell variable would drop the final newline.
hash=$(cd "$BACKEND_DIR" && node -e '
  const { keccak256 } = require("viem");
  console.log(keccak256(new Uint8Array(require("fs").readFileSync(process.argv[1]))));
' "$TMP/body") || hash=
if [[ $STATUS == 200 && -n $terms_hash && $hash == "$terms_hash" ]]; then
  ok "terms hash matches termsHash"
else
  fail "terms hash matches termsHash" "HTTP $STATUS termsHash $terms_hash, got $hash"
fi

request POST "$BASE/api/booking/$BOOKING/evidence" '{"text":"Smoke test evidence"}'
expect "unsigned evidence is rejected" 403 '.error.code == "NOT_ALLOWED"'

evidence_uri="$BASE/api/booking/$BOOKING/evidence?e=$ZERO_HASH"
request GET "$evidence_uri"
expect "unknown evidence returns 404" 404 '.error.code == "TX_NOT_FOUND"'

request POST "$BASE/api/booking/$BOOKING/dispute" \
  "$(jq -nc --arg u "$evidence_uri" '{evidenceUri: $u}')"
expect "dispute requires stored evidence" 400 '.error.code == "NOT_ALLOWED"'

request GET "$BASE/api/booking/$BOOKING"
expect "booking status is none" 200 '.status == "none"'

request POST "$BASE/api/booking/$BOOKING/seller"
expect "seller agent is off on mock" 403 \
  '.error.code == "NOT_ALLOWED" and .error.message == "the seller agent is off"'
request GET "$BASE/api/booking/$BOOKING/seller"
expect "seller answer is off on mock" 403 '.error.code == "NOT_ALLOWED"'

echo "smoke: $CHECKS checks, $FAILED failed"
((FAILED == 0))
