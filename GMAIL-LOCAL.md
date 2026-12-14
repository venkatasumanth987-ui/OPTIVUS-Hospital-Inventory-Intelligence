# OPTIVUS demo email on Windows

Use Node 24 and PowerShell from the project root. This Wrangler configuration uses a placeholder database ID for local development only. Do not deploy it. Apply migration 0003 before running the updated Worker on any existing database.

## Start locally

```powershell
if (!(Test-Path .dev.vars)) { Copy-Item .env.example .dev.vars }
notepad .dev.vars
```

Fill in GMAIL_SENDER_EMAIL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GMAIL_REFRESH_TOKEN privately. Wrangler prioritizes .dev.vars over .env. Keep credentials out of public/, screenshots and logs. Restart after edits.

Enable Gmail API in the OAuth client's Google Cloud project. For an external test app, add the sender as a test user. For OAuth Playground, register https://developers.google.com/oauthplayground on the web client, use your own client credentials, select offline access and authorize https://www.googleapis.com/auth/gmail.send with the sender account. Exchange the code and use the refresh token from that same client.

```powershell
node tests/gmail.mjs
node scripts/build.mjs
npx wrangler@4.173.1 d1 migrations apply optivus-local --local
npx wrangler@4.173.1 dev --local --port 8787
```

Rebuild after Worker or public file changes. Tests simulate Google and intentionally print error cases. Look for "Gmail Worker tests passed".

## Verify

- Open http://localhost:8787/ and check that the home page loads.
- In a second terminal run `curl.exe -i http://localhost:8787/api/demo-requests`. Expect 405 and Allow POST.
- The form sends real mail to the configured team recipients. Only when ready, submit one synthetic enquiry. Expect POST 201, Sent, and a message in the sender's Sent folder. A repeat of the same confirmed ID returns 200.
- Missing configuration logs key names. Check the client pair for invalid_client and renew consent for invalid_grant. For Gmail 403 check API enablement and scope.
- Check local state without exposing form data.

```powershell
npx wrangler@4.173.1 d1 execute optivus-local --local --command "SELECT id,smtp_state,sending_at FROM demo_enquiries WHERE provider_id IS NULL"
```

## Delivery review

A rejected send can retry with the same form ID. A timeout, ambiguous response or missing confirmation triggers manual review. On a repeat request, claims older than five minutes or legacy claims without timestamps become uncertain. No automatic resend occurs. Check Gmail Sent with `rfc822msgid:optivus-REQUEST_UUID@gmail.com` using the enquiry ID. If delivery is confirmed, reconcile with the actual Gmail API message ID. Only reset an uncertain row to ready after independently confirming non-delivery. A missing search result alone is insufficient. Do not submit a new form while delivery remains unresolved.
